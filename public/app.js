const dropzone = document.getElementById("dropzone");
const fileInput = document.getElementById("file-input");
const fileName = document.getElementById("file-name");
const textInput = document.getElementById("text-input");
const analyzeBtn = document.getElementById("analyze-btn");
const statusEl = document.getElementById("status");
const errorEl = document.getElementById("error");
const progressFill = document.getElementById("progress-fill");
const gaugeFill = document.getElementById("gauge-fill");
const gaugePointer = document.getElementById("gauge-pointer");
const scoreValue = document.getElementById("score-value");
const scoreTrend = document.getElementById("score-trend");
const responseCount = document.getElementById("response-count");
const kpiNps = document.getElementById("kpi-nps");
const kpiCsat = document.getElementById("kpi-csat");
const kpiPositive = document.getElementById("kpi-positive");
const kpiTopcat = document.getElementById("kpi-topcat");
const problemsEl = document.getElementById("problems");
const tasksEl = document.getElementById("tasks");
const rawJsonEl = document.getElementById("raw-json");
const reportTextEl = document.getElementById("report-text");
const copyBtn = document.getElementById("copy-btn");
const copyJsonBtn = document.getElementById("copy-json-btn");
const themeToggle = document.getElementById("theme-toggle");
const emptyIllo = document.getElementById("empty-illo");

let selectedFile = null;
let isLoading = false;

function setStatus(msg) {
  statusEl.textContent = msg;
}

function setError(msg) {
  errorEl.textContent = msg || "";
}

function setProgress(value) {
  progressFill.style.width = `${Math.min(100, Math.max(0, value))}%`;
}

function setEmptyIllo(show) {
  if (!emptyIllo) return;
  emptyIllo.classList.toggle("hidden", !show);
}

function showTooltip(btn, text) {
  if (!btn) return;
  let tip = btn.querySelector(".tooltip");
  if (!tip) {
    tip = document.createElement("span");
    tip.className = "tooltip";
    btn.appendChild(tip);
  }
  tip.textContent = text;
  requestAnimationFrame(() => tip.classList.add("show"));
  setTimeout(() => tip.classList.remove("show"), 1200);
}

function clampScore(val) {
  const num = Number(val);
  if (Number.isNaN(num)) return 0;
  return Math.min(100, Math.max(0, Math.round(num)));
}

function normalizeComplaints(items = []) {
  if (!Array.isArray(items)) return [];
  return items.map((item) => {
    if (typeof item === "string") {
      return { category: item, severity: "medium", frequency: null, quotes: [] };
    }
    if (item && item.issue) {
      return {
        category: item.issue || "Unlabeled",
        severity: item.severity ? String(item.severity).toLowerCase() : "medium",
        frequency: item.frequency ?? null,
        quotes: item.quotes || [],
      };
    }
    return {
      category: item.category || "Unlabeled",
      severity: item.severity || "medium",
      frequency: item.frequency ?? null,
      quotes: item.quotes || [],
    };
  });
}

function normalizeTasks(items = []) {
  if (!Array.isArray(items)) return [];
  return items.map((item) => {
    if (typeof item === "string") {
      return { title: item, impact: "Medium", effort: "Medium", detail: "" };
    }
    if (item && item.task) {
      return {
        title: item.task || "Task",
        impact: item.impact || "Medium",
        effort: item.effort || "Medium",
        priority: item.priority || item.impact || "Medium",
        detail: item.detail || item.reason || "",
      };
    }
    return {
      title: item.title || item.action || "Task",
      impact: item.impact || "Medium",
      effort: item.effort || "Medium",
      detail: item.detail || item.reason || "",
    };
  });
}

function renderProblems(list) {
  problemsEl.innerHTML = "";
  if (!list.length) {
    problemsEl.innerHTML = '<div class="empty-state">No issues detected yet. Upload data to populate insights.</div>';
    return;
  }
  list.forEach((item) => {
    const card = document.createElement("div");
    card.className = "problem-card";

    const header = document.createElement("div");
    header.className = "problem-header";

    const title = document.createElement("div");
    title.textContent = item.category;
    title.style.fontWeight = "700";

    const sev = document.createElement("span");
    sev.className = `severity ${item.severity || "medium"}`;
    sev.textContent = (item.severity || "medium").toUpperCase();

    header.appendChild(title);
    header.appendChild(sev);

    const meta = document.createElement("div");
    meta.className = "pill warn";
    meta.textContent = item.frequency ? `${item.frequency}% mention rate` : "Observed in feedback";

    const quotes = document.createElement("div");
    quotes.className = "quotes";
    (item.quotes || []).slice(0, 2).forEach((quote) => {
      const q = document.createElement("div");
      q.textContent = `“${quote}”`;
      quotes.appendChild(q);
    });

    card.appendChild(header);
    card.appendChild(meta);
    if (quotes.childElementCount) card.appendChild(quotes);
    problemsEl.appendChild(card);
  });
}

function renderTasks(list) {
  tasksEl.innerHTML = "";
  if (!list.length) {
    tasksEl.innerHTML = '<div class="empty-state">Tasks will appear once analysis is ready.</div>';
    return;
  }
  list.forEach((item) => {
    const card = document.createElement("div");
    card.className = "task-card";

    const top = document.createElement("div");
    top.className = "task-top";

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.addEventListener("change", () => {
      card.style.background = checkbox.checked ? "#ecfdf3" : "var(--panel)";
    });

    const title = document.createElement("div");
    title.style.fontWeight = "700";
    title.textContent = item.title;

    top.appendChild(checkbox);
    top.appendChild(title);

    const chips = document.createElement("div");
    chips.className = "chips";

    const impact = document.createElement("span");
    impact.className = "chip";
    impact.textContent = `Impact: ${item.impact}`;

    const effort = document.createElement("span");
    effort.className = "chip";
    effort.textContent = `Effort: ${item.effort}`;

    const priority = document.createElement("span");
    const level = (item.priority || item.impact || "Medium").toLowerCase();
    priority.className = `priority ${level}`;
    priority.textContent = `Priority: ${(item.priority || item.impact || "Medium")}`;

    chips.appendChild(impact);
    chips.appendChild(effort);
    chips.appendChild(priority);

    const detail = document.createElement("div");
    detail.style.color = "var(--muted)";
    detail.textContent = item.detail || "";

    card.appendChild(top);
    card.appendChild(chips);
    if (detail.textContent) card.appendChild(detail);
    tasksEl.appendChild(card);
  });
}

function buildSummary(data) {
  const metrics = data.metrics || {};
  const score = clampScore(
    data.overall_health ?? data.overall_score ?? data.health_score ?? data.sentiment_score ?? metrics.health_score ?? 0,
  );
  const topIssue = normalizeComplaints(data.common_complaints || data.problem_cards)[0]?.category || "No dominant issue";
  const tasks = normalizeTasks(data.actionable_improvements || data.ai_task_cards).slice(0, 2).map((t) => t.title);
  return [
    `Overall health: ${score}/100 (${data.trend ? `${data.trend} vs last event` : metrics.trend ? `${metrics.trend} vs last event` : "no trend data"})`,
    `Top issue: ${topIssue}`,
    tasks.length ? `Priority fixes: ${tasks.join("; ")}` : "Priority fixes: n/a",
  ].join("\n");
}

function renderData(data) {
  const metrics = data.metrics || {};
  const score = clampScore(
    data.overall_health ?? data.overall_score ?? data.health_score ?? data.sentiment_score ?? metrics.health_score ?? 0,
  );
  const trendVal = Number(data.trend ?? data.delta ?? metrics.trend ?? 0);
  const trendLabel = `${trendVal >= 0 ? "+" : ""}${trendVal} vs last event`;
  scoreValue.textContent = score;
  scoreTrend.textContent = trendLabel;
  scoreTrend.classList.toggle("negative", trendVal < 0);

  gaugeFill.style.width = `${score}%`;
  gaugePointer.style.left = `${score}%`;

  const responses = data.response_count ?? data.responses ?? metrics.total_responses ?? 0;
  responseCount.textContent = `Responses: ${responses}`;

  const nps = data.nps ?? metrics.nps;
  kpiNps.textContent = nps === 0 || nps ? nps : "—";

  const csat = data.csat ?? metrics.csat ?? null;
  kpiCsat.textContent = csat === 0 || csat
    ? `${csat.toFixed ? csat.toFixed(1) : csat}`
    : "—";

  let positive = data.positive_ratio ?? data.positive_rate ?? metrics.positive_ratio;
  if (positive > 1) {
    // Assume already percent; convert to 0-100 if it looks like 0-1; otherwise keep.
    positive = positive > 100 ? positive : positive;
  }
  if (positive && positive <= 1) positive = positive * 100;
  kpiPositive.textContent = (positive === 0 || positive)
    ? `${Math.round(positive)}%`
    : "—";

  const complaints = normalizeComplaints(data.common_complaints || data.problem_cards);
  kpiTopcat.textContent = data.top_category || metrics.top_category || complaints[0]?.category || "—";

  renderProblems(complaints);
  renderTasks(normalizeTasks(data.actionable_improvements || data.ai_task_cards));

  const summary = data.summary || buildSummary(data);
  reportTextEl.textContent = summary;
  rawJsonEl.textContent = JSON.stringify(data, null, 2);

  setEmptyIllo(false);
}

function clearUI() {
  setStatus("Idle");
  setError("");
  setProgress(0);
  renderProblems([]);
  renderTasks([]);
  responseCount.textContent = "Responses: 0";
  rawJsonEl.textContent = "{ }";
  reportTextEl.textContent = "Run an analysis to see the executive summary.";
  scoreValue.textContent = "0";
  scoreTrend.textContent = "+0 vs last event";
  gaugeFill.style.width = "0%";
  gaugePointer.style.left = "0%";
  kpiNps.textContent = "—";
  kpiCsat.textContent = "—";
  kpiPositive.textContent = "—";
  kpiTopcat.textContent = "—";
  setEmptyIllo(true);
}

function handleFile(file) {
  if (!file) return;
  const name = file.name.toLowerCase();
  const isAllowed = name.endsWith(".csv") || name.endsWith(".xlsx") || file.type === "text/csv";
  if (!isAllowed) {
    setError("Only CSV or XLSX files are allowed.");
    selectedFile = null;
    fileName.textContent = "No file selected";
    setEmptyIllo(true);
    return;
  }
  selectedFile = file;
  fileName.textContent = file.name;
  setError("");
  setEmptyIllo(false);
}

// Drag and drop interactions
["dragenter", "dragover"].forEach((eventName) => {
  dropzone.addEventListener(eventName, (e) => {
    e.preventDefault();
    e.stopPropagation();
    dropzone.classList.add("dragover");
  });
});

["dragleave", "drop"].forEach((eventName) => {
  dropzone.addEventListener(eventName, (e) => {
    e.preventDefault();
    e.stopPropagation();
    dropzone.classList.remove("dragover");
  });
});

dropzone.addEventListener("click", () => fileInput.click());
dropzone.addEventListener("drop", (e) => {
  const file = e.dataTransfer?.files?.[0];
  handleFile(file);
});

fileInput.addEventListener("change", (e) => {
  const file = e.target.files?.[0];
  handleFile(file);
});

function setLoading(state) {
  isLoading = state;
  [gaugeFill, gaugePointer, scoreValue, scoreTrend, kpiNps, kpiCsat, kpiPositive, kpiTopcat, reportTextEl].forEach((el) => {
    el.classList.toggle("skeleton", state);
  });
  if (state) {
    problemsEl.innerHTML = "";
    tasksEl.innerHTML = "";
    for (let i = 0; i < 3; i += 1) {
      const sk = document.createElement("div");
      sk.className = "skeleton";
      sk.style.height = "60px";
      sk.style.marginBottom = "10px";
      problemsEl.appendChild(sk.cloneNode(true));
      tasksEl.appendChild(sk.cloneNode(true));
    }
  } else {
    problemsEl.querySelectorAll(".skeleton").forEach((node) => node.remove());
    tasksEl.querySelectorAll(".skeleton").forEach((node) => node.remove());
  }
}

async function runAnalysis() {
  setError("");
  setProgress(12);
  setStatus("Processing...");
  setLoading(true);

  const text = textInput.value.trim();

  if (!selectedFile && !text) {
    setError("Upload a file or paste feedback to analyze.");
    setStatus("Idle");
    setProgress(0);
    setLoading(false);
    return;
  }

  analyzeBtn.disabled = true;
  try {
    let resp;
    if (selectedFile) {
      const formData = new FormData();
      formData.append("file", selectedFile);
      if (text) formData.append("text", text);
      resp = await fetch("/api/analyze", { method: "POST", body: formData });
    } else {
      resp = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });
    }

    setProgress(50);
    const data = await resp.json();
    if (!resp.ok) {
      throw new Error(data.error || "Request failed");
    }
    setProgress(80);
    renderData(data);
    setStatus("Done");
    setProgress(100);
  } catch (err) {
    setError(err.message || "Something went wrong.");
    setStatus("Error");
    setProgress(0);
  } finally {
    analyzeBtn.disabled = false;
    setLoading(false);
  }
}

analyzeBtn.addEventListener("click", () => runAnalysis());

copyBtn.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(reportTextEl.textContent || "");
    setStatus("Copied summary");
    showTooltip(copyBtn, "Copied");
  } catch (err) {
    setStatus("Copy failed");
  }
});

copyJsonBtn.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(rawJsonEl.textContent || "");
    setStatus("Copied JSON");
    showTooltip(copyJsonBtn, "Copied");
  } catch (err) {
    setStatus("Copy failed");
  }
});

function applyTheme(dark) {
  const root = document.documentElement;
  if (dark) {
    root.classList.add("dark");
    themeToggle.textContent = "Light Mode";
  } else {
    root.classList.remove("dark");
    themeToggle.textContent = "Dark Mode";
  }
  localStorage.setItem("insightiq-theme", dark ? "dark" : "light");
}

themeToggle.addEventListener("click", () => {
  const isDark = !document.documentElement.classList.contains("dark");
  applyTheme(isDark);
});

const savedTheme = localStorage.getItem("insightiq-theme");
applyTheme(savedTheme ? savedTheme === "dark" : true);

clearUI();
