require("dotenv").config();
const path = require("path");
const express = require("express");
const cors = require("cors");
const multer = require("multer");
const csv = require("csv-parser");
const { Readable } = require("stream");
const fetch = require("cross-fetch");

const app = express();
const PORT = process.env.PORT || 3000;

// Middlewares
app.use(cors());
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: false, limit: "1mb" }));
app.use(express.static(path.join(__dirname, "public")));

// Multer configuration: keep files in memory, cap size, allow CSV only.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const isCsv =
      file.mimetype === "text/csv" ||
      file.originalname.toLowerCase().endsWith(".csv");
    if (isCsv) return cb(null, true);
    cb(new Error("Only CSV files are allowed."));
  },
});

const ACCEPTED_COLUMNS = ["feedback", "responses"];
const SYSTEM_PROMPT = [
  "You are an expert Event Experience Analyst and Data Scientist.",
  "You will receive raw, unstructured feedback responses (text or CSV).",
  "Goal: distill feedback into structured, actionable insights.",
  "Return ONLY a valid JSON object with this exact structure (no markdown fences, no extra text):",
  "{",
  '"main_themes": ["theme 1", "theme 2"],',
  '"common_complaints": ["complaint 1", "complaint 2"],',
  '"actionable_improvements": ["improvement 1", "improvement 2", "improvement 3"]',
  "}",
  "Rules:",
  "- main_themes: concise overall sentiment and primary topics (positive or neutral).",
  "- common_complaints: aggregate recurring negative feedback; ignore isolated nonsense unless it flags critical safety/logistics failures.",
  "- actionable_improvements: provide exactly 3 to 5 specific, realistic, implementable next steps informed by the complaints.",
  "- If the provided text is pure gibberish (e.g., 'hi bjbmvn kfdxd'), return empty arrays for all fields.",
].join("\n");

// --- Helpers ---
const bannedLiterals = new Set([
  "n/a",
  "na",
  "none",
  "null",
  "empty",
  "no",
  "-",
  "--",
  "/",
  "tbd",
]);

function normalizeFeedback(value) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();
  if (bannedLiterals.has(lower)) return null;
  if (trimmed.length < 3) return null; // heuristically drop junk like "ok"
  return trimmed;
}

function extractTextFromBody(bodyText) {
  if (!bodyText || typeof bodyText !== "string") return [];
  return bodyText
    .split(/\r?\n/) // allow multi-line paste
    .map(normalizeFeedback)
    .filter(Boolean);
}

function pickFeedbackColumn(headers) {
  return (
    headers.find((h) => ACCEPTED_COLUMNS.includes(String(h).toLowerCase())) ||
    null
  );
}

function parseCsvBuffer(buffer) {
  return new Promise((resolve, reject) => {
    const rows = [];
    Readable.from(buffer)
      .pipe(csv())
      .on("data", (row) => rows.push(row))
      .on("end", () => resolve(rows))
      .on("error", reject);
  });
}

async function callLlm(feedbackList) {
  const apiUrl = process.env.LLM_API_URL;
  const apiKey = process.env.LLM_API_KEY;
  const model = process.env.LLM_MODEL || "llama3-8b-8192";
  if (!apiUrl || !apiKey) {
    throw new Error(
      "Missing LLM_API_URL or LLM_API_KEY environment variables.",
    );
  }

  const feedbackData = feedbackList.join("\n");
  const prompt = `
${SYSTEM_PROMPT}

Raw Feedback Data:
${feedbackData}
`.trim();

  const resp = await fetch(apiUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      messages: [{ role: "user", content: prompt }],
      response_format: { type: "json_object" },
    }),
  });

  if (!resp.ok) {
    const text = await resp.text();
    throw new Error(
      `LLM API error: ${resp.status} ${resp.statusText} - ${text}`,
    );
  }

  const data = await resp.json();
  const content = extractModelText(data, "");
  return parseModelJson(content);
}

function extractModelText(parsed, fallback) {
  // Handle OpenAI-style, Anthropic-style, or plain JSON text.
  if (typeof parsed === "string") return parsed;
  if (parsed && parsed.choices && parsed.choices[0]?.message?.content) {
    return parsed.choices[0].message.content;
  }
  if (parsed && Array.isArray(parsed.content) && parsed.content[0]?.text) {
    return parsed.content[0].text;
  }
  if (parsed && typeof parsed.content === "string") {
    return parsed.content;
  }
  if (parsed && typeof parsed.text === "string") {
    return parsed.text;
  }
  return fallback; // Last resort: raw text
}

function parseModelJson(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch (err) {
    throw new Error("Model response was not valid JSON.");
  }

  const { main_themes, common_complaints, actionable_improvements } = data;
  if (
    !Array.isArray(main_themes) ||
    !Array.isArray(common_complaints) ||
    !Array.isArray(actionable_improvements)
  ) {
    throw new Error("Model JSON missing required array fields.");
  }
  if (
    actionable_improvements.length < 3 ||
    actionable_improvements.length > 5
  ) {
    throw new Error("Model must return 3-5 actionable improvements.");
  }
  return data;
}

// --- Routes ---
app.post("/api/analyze", upload.single("file"), async (req, res) => {
  try {
    const feedbackEntries = [];

    // From text body
    const textEntries = extractTextFromBody(req.body?.text);
    feedbackEntries.push(...textEntries);

    // From CSV file
    if (req.file) {
      const rows = await parseCsvBuffer(req.file.buffer);
      if (!rows.length) {
        return res.status(400).json({ error: "Uploaded CSV is empty." });
      }
      const column = pickFeedbackColumn(Object.keys(rows[0] || {}));
      if (!column) {
        return res.status(400).json({
          error: "CSV must contain a 'Feedback' or 'Responses' column.",
        });
      }
      for (const row of rows) {
        const normalized = normalizeFeedback(row[column]);
        if (normalized) feedbackEntries.push(normalized);
      }
    }

    if (!feedbackEntries.length) {
      return res.status(400).json({
        error: "No usable feedback provided. Paste text or upload a CSV.",
      });
    }

    const insights = await callLlm(feedbackEntries);
    return res.json(insights);
  } catch (err) {
    console.error("Analyze error:", err.message);
    return res.status(502).json({ error: err.message });
  }
});

// Basic health check
app.get("/health", (req, res) => res.json({ status: "ok" }));

// Multer/file errors surface here
app.use((err, req, res, next) => {
  if (err instanceof multer.MulterError || err.message?.includes("CSV")) {
    return res.status(400).json({ error: err.message });
  }
  return res.status(500).json({ error: "Unexpected server error." });
});

app.listen(PORT, () => {
  console.log(`InsightIQ server running on http://localhost:${PORT}`);
});
