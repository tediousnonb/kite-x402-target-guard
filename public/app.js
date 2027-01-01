const PIEUSD = "0x0fF5393387ad2f9f691FD6Fd28e07E3969e27e63";
const TARGET = "https://merchant.example/v1/weather?city=shanghai";
const sample = {
  x402Version: 2,
  accepts: [{
    scheme: "exact",
    network: "eip155:2368",
    amount: "10000",
    resource: TARGET,
    asset: PIEUSD,
    payTo: "0x1111111111111111111111111111111111111111",
    maxTimeoutSeconds: 60,
  }],
};

const byId = (id) => document.getElementById(id);
const elements = {
  url: byId("target-url"),
  challenge: byId("challenge"),
  submit: byId("evaluate-button"),
  message: byId("form-message"),
  badge: byId("decision-badge"),
  empty: byId("empty-result"),
  content: byId("result-content"),
  score: byId("risk-score"),
  host: byId("result-host"),
  network: byId("result-network"),
  amount: byId("result-amount"),
  addresses: byId("result-addresses"),
  findings: byId("finding-list"),
  history: byId("history-list"),
};

function setSample() {
  elements.url.value = TARGET;
  elements.challenge.value = JSON.stringify(sample, null, 2);
  elements.message.textContent = "Sample loaded. Change any field to test a blocked decision.";
}

function isRenderableResult(result) {
  return (
    result !== null &&
    typeof result === "object" &&
    typeof result.allowed === "boolean" &&
    typeof result.score === "number" &&
    Number.isFinite(result.score) &&
    Array.isArray(result.findings) &&
    Array.isArray(result.resolvedAddresses) &&
    result.resolvedAddresses.every((address) => typeof address === "string") &&
    (result.target === undefined ||
      result.target === null ||
      (typeof result.target === "object" &&
        (result.target.hostname === undefined || typeof result.target.hostname === "string"))) &&
    (result.selectedOffer === undefined ||
      result.selectedOffer === null ||
      (typeof result.selectedOffer === "object" &&
        (result.selectedOffer.network === undefined || typeof result.selectedOffer.network === "string") &&
        (result.selectedOffer.amount === undefined || typeof result.selectedOffer.amount === "string")))
  );
}

function assertRenderableResultGuard() {
  const cases = [
    [null, false],
    [{}, false],
    [{ allowed: true, score: Number.NaN, findings: [], resolvedAddresses: [] }, false],
    [{ allowed: false, score: 0, findings: "nope", resolvedAddresses: [] }, false],
    [{ allowed: true, score: 0, findings: [], resolvedAddresses: [123] }, false],
    [{ allowed: true, score: 0, findings: [], resolvedAddresses: [], target: { hostname: 42 } }, false],
    [{ allowed: true, score: 0, findings: [], resolvedAddresses: [], selectedOffer: { amount: 100 } }, false],
    [{ allowed: true, score: 0, findings: [], resolvedAddresses: [] }, true],
  ];
  for (const [payload, expected] of cases) {
    if (isRenderableResult(payload) !== expected) {
      console.warn("isRenderableResult guard mismatch", payload);
      return false;
    }
  }
  return true;
}

function isRenderableFinding(finding) {
  return (
    finding !== null &&
    typeof finding === "object" &&
    typeof finding.code === "string" &&
    typeof finding.message === "string"
  );
}

function renderResult(result) {
  elements.empty.hidden = true;
  elements.content.hidden = false;
  elements.score.textContent = result.score;
  elements.host.textContent = result.target?.hostname ?? "Invalid target";
  elements.network.textContent = result.selectedOffer?.network ?? "—";
  elements.amount.textContent = result.selectedOffer?.amount ?? "—";
  elements.addresses.textContent = result.resolvedAddresses.join(", ") || "None";
  elements.badge.textContent = result.allowed ? "Payment target allowed" : "Payment blocked";
  elements.badge.className = `badge ${result.allowed ? "allowed" : "blocked"}`;
  elements.findings.replaceChildren();
  const validFindings = result.findings.filter(isRenderableFinding);
  const findings = validFindings.length
    ? validFindings
    : [{ code: "POLICY_PASS", message: "All configured checks passed." }];
  for (const finding of findings) {
    const item = document.createElement("li");
    const code = document.createElement("code");
    code.textContent = finding.code;
    item.append(code, document.createTextNode(finding.message));
    elements.findings.append(item);
  }
}

async function evaluate() {
  elements.message.textContent = "";
  elements.submit.disabled = true;
  try {
    const challengeText = elements.challenge.value.trim();
    let challenge = challengeText;
    if (challengeText.startsWith("{")) challenge = JSON.parse(challengeText);
    const response = await fetch("/v1/evaluate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ url: elements.url.value.trim(), challenge }),
    });
    let body;
    try {
      body = await response.json();
    } catch {
      throw new Error(`Unexpected response (${response.status})`);
    }
    if (response.status === 402) {
      throw new Error("This deployment requires x402 payment. Use an x402 client with the returned challenge.");
    }
    if (!response.ok) throw new Error(body?.error ?? `Request failed (${response.status})`);
    if (!isRenderableResult(body?.result)) {
      throw new Error("Evaluation returned an unexpected result payload.");
    }
    renderResult(body.result);
    await loadHistory();
  } catch (error) {
    elements.message.textContent = error instanceof Error ? error.message : "Evaluation failed";
  } finally {
    elements.submit.disabled = false;
  }
}

function isRenderableHistoryEntry(entry) {
  return (
    entry !== null &&
    typeof entry === "object" &&
    typeof entry.allowed === "boolean" &&
    typeof entry.score === "number" &&
    Number.isFinite(entry.score) &&
    (entry.hostname === undefined || entry.hostname === null || typeof entry.hostname === "string") &&
    (entry.createdAt === undefined || entry.createdAt === null || typeof entry.createdAt === "string")
  );
}

async function loadHistory() {
  try {
    const response = await fetch("/v1/audits?limit=10");
    if (!response.ok) {
      throw new Error(`History request failed (${response.status})`);
    }
    let body;
    try {
      body = await response.json();
    } catch {
      throw new Error("Unexpected history response");
    }
    const entries = body?.entries;
    if (!Array.isArray(entries)) {
      throw new Error("History payload was malformed");
    }
    elements.history.replaceChildren();
    const renderableEntries = entries.filter(isRenderableHistoryEntry);
    if (!renderableEntries.length) {
      const empty = document.createElement("p");
      empty.textContent = entries.length
        ? "No valid decisions recorded in this process yet."
        : "No decisions recorded in this process yet.";
      elements.history.append(empty);
      return;
    }
    for (const entry of renderableEntries) {
      const row = document.createElement("div");
      row.className = "history-row";
      const time = document.createElement("time");
      const createdAt = entry?.createdAt ? new Date(entry.createdAt) : null;
      time.textContent = createdAt && !Number.isNaN(createdAt.getTime())
        ? createdAt.toLocaleTimeString()
        : "—";
      const host = document.createElement("span");
      host.textContent = typeof entry?.hostname === "string" && entry.hostname
        ? entry.hostname
        : "—";
      row.append(time, host);
      elements.history.append(row);
    }
  } catch (error) {
    elements.history.replaceChildren();
    const message = document.createElement("p");
    message.textContent = error instanceof Error ? error.message : "Failed to load history";
    elements.history.append(message);
  }
}

if (typeof document !== "undefined") {
  assertRenderableResultGuard();
  elements.submit.addEventListener("click", evaluate);
  setSample();
  loadHistory();
}
