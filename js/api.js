// Browser-side stand-in for the server's /api/* routes (GitHub Pages build). Mirrors src/check.js, src/baseline.js, src/eval.js
// in offline mode with the v2 rules (trustBoxY off). Copied to site/js/api.js by scripts/build-pages.js.
import { compare, verdictOf, requestNote, ITEM_IDS } from "./rules.js";
import { extractOffline } from "./facts.js";
import { CONTRACT, REQ, ANSWERS, SAMPLES, RECORDED, REVIEW_DATE } from "./data.js";

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
const sha12 = async (s) => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s))).slice(0, 12);
const runIdNew = () => "run-" + hex(crypto.getRandomValues(new Uint8Array(4)));

function verifyCitations(facts, text) {
  const kept = {}, dropped = [];
  const squash = (s) => String(s).replace(/\s+/g, " ").trim();
  const hay = squash(text);
  for (const [id, f] of Object.entries(facts || {})) {
    if (f && f.quote && hay.includes(squash(f.quote)) && f.value !== undefined) kept[id] = f; else dropped.push(id);
  }
  return { kept, dropped };
}

async function checkCoi(text, reviewDate = REVIEW_DATE) {
  const warnings = [];
  const { kept, dropped } = verifyCitations(extractOffline(text), text);
  if (dropped.length) warnings.push("Dropped facts with no verbatim citation: " + dropped.join(", "));
  const results = compare(kept, REQ, reviewDate, { trustBoxY: false });
  for (const r of results) r.contractRef = REQ.cites?.[r.id] || "";
  const resultHash = await sha12(JSON.stringify(results.map((r) => [r.id, r.status, r.finding])));
  return { runId: runIdNew(), resultHash, reviewDate, extraction: "offline (in your browser)", verdict: verdictOf(results), results,
    note: requestNote(results, REQ), warnings, trace: [],
    prism: { enabled: false, perRunGrouping: "Static GitHub Pages demo: no model call and no PRISM trace. The live server version traces every run." } };
}

function standIn(coi) {
  const has = (re) => re.test(coi);
  const o = {
    insured: has(new RegExp(REQ.subcontractor.replace(/[.]/g, "\\."), "i")),
    holder: has(/Harbor Point Developers/i),
    gl_each: has(/EACH OCCURRENCE/), gl_agg: has(/GENERAL AGGREGATE/), auto_csl: has(/COMBINED SINGLE/), umb_each: has(/UMBRELLA/),
    wc_present: has(/WORKERS COMP/i), el_each: has(/E\.L\./), ai: has(/additional insured/i), pnc: has(/primary/i),
    waiver_gl: has(/subrogation/i), waiver_wc: has(/subrogation/i),
    inforce_gl: has(/EXP:/), inforce_auto: has(/EXP:/), inforce_umb: has(/EXP:/), inforce_wc: has(/EXP:/),
  };
  return Object.fromEntries(ITEM_IDS.map((i) => [i, o[i] ? "PASS" : "FAIL"]));
}

async function runEval() {
  const norm = (s) => (s === "N/A" || s === "PASS" ? "PASS" : s);
  const rows = [], tot = { before: { caught: 0, false: 0, badPassed: 0 }, after: { caught: 0, false: 0, badPassed: 0 } };
  let flawedItems = 0, flawedCois = 0;
  for (const s of SAMPLES) {
    const key = ANSWERS[s.id].flaws, bad = Object.keys(key).length > 0;
    const after = await checkCoi(s.text);
    const afterItems = Object.fromEntries(after.results.map((r) => [r.id, norm(r.status)]));
    const sc = (items) => {
      let caught = 0, wrong = 0;
      for (const i of ITEM_IDS) {
        const exp = key[i] || "PASS", got = items[i] === undefined ? "FAIL" : items[i];
        if (exp !== "PASS" && got !== "PASS") caught++;
        if (exp === "PASS" && got !== "PASS") wrong++;
      }
      return { caught, wrong, badPassed: bad && ITEM_IDS.every((i) => (items[i] ?? "FAIL") === "PASS") ? 1 : 0 };
    };
    const sb = sc(standIn(s.text)), sa = sc(afterItems);
    if (bad) { flawedCois++; flawedItems += Object.keys(key).length; }
    tot.before.caught += sb.caught; tot.before.false += sb.wrong; tot.before.badPassed += sb.badPassed;
    tot.after.caught += sa.caught; tot.after.false += sa.wrong; tot.after.badPassed += sa.badPassed;
    rows.push({ id: s.id, title: s.title, flawed: bad, before: sb, after: sa, afterVerdict: after.verdict });
  }
  return { mode: "offline", beforeKind: "scripted stand-in (not an LLM)", afterExtraction: "offline", flawedCois, flawedItems,
    cleanCois: SAMPLES.length - flawedCois, rows, totals: tot,
    caveats: ["Synthetic certificates made by the same author as the offline parser, so offline 'after' accuracy is optimistic.",
      "Offline 'before' is a scripted stand-in, not an LLM. The live server version can run the LLM comparison."] };
}

const fail = (msg, status) => Object.assign(new Error(msg), { status });
export async function handle(path, opts = {}) {
  if (path === "/api/info") return { contract: CONTRACT, requirements: REQ, llm: false, agent_id: "coi-checker-v2" };
  if (path === "/api/samples") return SAMPLES;
  if (path === "/api/recorded") { if (!RECORDED) throw fail("no recording", 404); return RECORDED; }
  if (path === "/api/eval") return runEval();
  if (path === "/api/check") {
    const { text, reviewDate } = JSON.parse(opts.body || "{}");
    if (typeof text !== "string" || text.trim().length < 20) throw fail("Paste or choose a certificate (text).", 400);
    // Samples are checked as of the demo's fixed review date; an uploaded certificate may pass today's date.
    const date = typeof reviewDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(reviewDate) ? reviewDate : REVIEW_DATE;
    return checkCoi(text, date);
  }
  throw fail("Not available in the static demo: " + path, 404);
}
