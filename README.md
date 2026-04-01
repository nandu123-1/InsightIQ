# InsightIQ Dashboard

InsightIQ is an AI-powered event feedback analyzer with a premium, Clean Tech dashboard (vanilla HTML/CSS/JS) and an Express API for CSV or pasted text ingestion.

## Highlights

- Drag-and-drop CSV or paste feedback; accepts `Feedback`/`Responses` columns.
- Sentiment dashboard with gauge, KPIs, problem cards, and AI task cards.
- Copy-to-clipboard for summary and raw JSON; Midnight Obsidian dark mode toggle.
- Skeleton loading, progress indicator, upload validation, and empty states.

## Architecture

- Frontend: vanilla HTML/CSS/JS (no build tooling required).
- Backend: Node.js + Express; Multer for uploads; csv-parser for CSV ingestion.

## Quick Start

1. Node.js 18+ installed.
2. Install dependencies: `npm install`.
3. Create `.env` in the project root:
   ```
   LLM_API_URL=<your_model_endpoint>
   LLM_API_KEY=<your_key>
   LLM_MODEL=llama3-8b-8192   # optional
   PORT=3000                  # optional
   ```
4. Run the server: `npm start` (or `npm run dev` for nodemon).
5. Open `http://localhost:3000` and upload a CSV or paste feedback lines.

## API

- `POST /api/analyze`
  - Body: multipart (`file` = CSV) and/or JSON `{ "text": "line1\nline2" }`.
  - CSV must include a `Feedback` or `Responses` column.
  - Returns model JSON, e.g.:
    ```json
    {
      "main_themes": ["..."],
      "common_complaints": ["..."],
      "actionable_improvements": ["..."]
    }
    ```
- `GET /health` → `{ "status": "ok" }`.

## Operational Notes

- Upload limit: 5 MB; non-CSV files are rejected.
- Empty or gibberish input yields validation errors or empty model output.
- The client will also render richer payloads (metrics, problem/task cards) if your model returns them, but only `main_themes`, `common_complaints`, and `actionable_improvements` are required by the API contract.

## Scripts

- `npm start` — run server
- `npm run dev` — run with nodemon

## Deploy

- Serve `public/` as static assets; keep the API under the same origin or enable CORS.
- Configure environment variables on the host: `LLM_API_URL`, `LLM_API_KEY`, `LLM_MODEL`, `PORT`.
