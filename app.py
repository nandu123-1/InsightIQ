import os
import json
from typing import List, Dict, Any

import pandas as pd
import streamlit as st

try:
    import anthropic
except ImportError:  # pragma: no cover - handled by UI warning
    anthropic = None


SYSTEM_PROMPT = (
    "You are an expert event analyst. You will receive raw, open-ended feedback responses from a recent event. "
    "Disregard empty, nonsensical, or 'N/A' answers. Analyze the text and output a strict JSON object with three keys:\n\n"
    "'Highlights': An array of 3 strings summarizing the main positive themes.\n\n"
    "'PainPoints': An array of 3 strings summarizing the most common complaints and their frequency.\n\n"
    "'ActionPlan': An array of 3 to 5 highly specific, actionable steps the organizer must take for the next event to fix the pain points.\n"
    "Do not output any markdown or text outside of the JSON structure."
)


def load_api_key() -> str:
    """Fetch the Anthropic API key from environment. Surface a friendly error if missing."""
    api_key = os.getenv("ANTHROPIC_API_KEY", "").strip()
    if not api_key:
        raise RuntimeError("Missing ANTHROPIC_API_KEY environment variable.")
    return api_key


def call_llm(feedback_rows: List[str], model: str = "claude-3-5-sonnet-latest") -> str:
    """Send feedback to the LLM and return its raw text response.

    The function is structured so you can swap providers later: only this section
    needs changes if you decide to call OpenAI or Gemini instead of Anthropic.
    """
    if anthropic is None:
        raise RuntimeError("anthropic package is not installed. Add it to requirements and reinstall.")

    client = anthropic.Anthropic(api_key=load_api_key())
    joined_feedback = "\n- ".join([row.strip() for row in feedback_rows if row.strip()])

    # System prompt is enforced; user message carries the aggregated responses.
    response = client.messages.create(
        model=model,
        max_tokens=800,
        system=SYSTEM_PROMPT,
        messages=[{
            "role": "user",
            "content": f"Here are the attendee responses. Analyze them and return JSON only.\n- {joined_feedback}"
        }],
        temperature=0.2,
    )

    # Anthropic returns a list of content blocks; we only expect text here.
    content_blocks = response.content or []
    if not content_blocks:
        raise RuntimeError("Model response was empty.")
    return content_blocks[0].text


def parse_llm_json(raw_text: str) -> Dict[str, Any]:
    """Parse the model's JSON output and enforce expected keys."""
    try:
        data = json.loads(raw_text)
    except json.JSONDecodeError as exc:
        raise ValueError(f"Model response was not valid JSON: {exc}") from exc

    for key in ("Highlights", "PainPoints", "ActionPlan"):
        if key not in data:
            raise ValueError(f"Missing key in model response: {key}")
    return data


def render_insights(insights: Dict[str, Any]) -> None:
    """Render the three sections using Streamlit layout components."""
    highlights_col, pains_col, action_col = st.columns(3)

    with highlights_col:
        st.subheader("Highlights")
        for item in insights.get("Highlights", []):
            st.success(item)

    with pains_col:
        st.subheader("Pain Points")
        for item in insights.get("PainPoints", []):
            st.warning(item)

    with action_col:
        st.subheader("Action Plan")
        for item in insights.get("ActionPlan", []):
            st.info(item)


st.set_page_config(page_title="InsightIQ - Event Feedback Analyzer", page_icon="📊", layout="wide")
st.title("InsightIQ: Event Feedback Analyzer")
st.caption("Upload event feedback, generate instant insights with AI.")

uploaded_file = st.file_uploader("Upload a CSV with a 'Feedback' or 'Responses' column", type=["csv"], accept_multiple_files=False)

if uploaded_file:
    try:
        df = pd.read_csv(uploaded_file)
    except Exception as exc:  # pragma: no cover - depends on user data
        st.error(f"Could not read the CSV file: {exc}")
        st.stop()

    candidate_cols = [col for col in df.columns if col.lower() in {"feedback", "responses"}]
    if not candidate_cols:
        st.error("CSV must contain a 'Feedback' or 'Responses' column.")
        st.stop()

    text_series = df[candidate_cols[0]].dropna().astype(str)
    feedback_rows = [row for row in text_series if row.strip()]

    if not feedback_rows:
        st.error("No usable feedback rows found after removing empty entries.")
        st.stop()

    if st.button("Generate Insights", type="primary"):
        with st.spinner("Analyzing feedback with InsightIQ..."):
            try:
                raw_response = call_llm(feedback_rows)
                insights = parse_llm_json(raw_response)
            except Exception as exc:  # pragma: no cover - shown to user
                st.error(f"Could not generate insights: {exc}")
            else:
                render_insights(insights)
                st.divider()
                st.caption("Raw model JSON (for debugging)")
                st.code(json.dumps(insights, indent=2))
else:
    st.info("Upload a CSV to begin. Expecting a column named 'Feedback' or 'Responses'.")
