// Deterministic comparison of extracted COI facts against contract requirements.
// The LLM (when used) only extracts facts. Every status below is decided here.

export const ITEMS = [
  ["insured", "Named insured matches the subcontractor"],
  ["holder", "Certificate holder matches the contract"],
  ["gl_each", "General liability, each occurrence"],
  ["gl_agg", "General liability, general aggregate"],
  ["auto_csl", "Automobile liability, combined single limit"],
  ["umb_each", "Umbrella / excess liability, each occurrence"],
  ["wc_present", "Workers' compensation shown (statutory)"],
  ["el_each", "Employers' liability, each accident"],
  ["ai", "Additional insured (CGL)"],
  ["pnc", "Primary and non-contributory wording"],
  ["waiver_gl", "Waiver of subrogation (CGL)"],
  ["waiver_wc", "Waiver of subrogation (workers' comp)"],
  ["inforce_gl", "CGL in force on the review date"],
  ["inforce_auto", "Auto in force on the review date"],
  ["inforce_umb", "Umbrella in force on the review date"],
  ["inforce_wc", "Workers' comp in force on the review date"],
];
export const ITEM_IDS = ITEMS.map((i) => i[0]);
const LABEL = Object.fromEntries(ITEMS);

const AI_FORMS = /CG\s?20\s?(10|37|33|26)/i;
const WOS_FORMS = /(CG\s?24\s?04|WC\s?00\s?03\s?13)/i;
const PNC = /primary\s+(and|&)\s+non-?contributory/i;
const norm = (s) => String(s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const usd = (n) => "$" + Number(n).toLocaleString("en-US");

/**
 * facts: { [id]: { value, quote } } from the COI. req: contract requirements. reviewDate: YYYY-MM-DD.
 * Returns one result per ITEMS entry: { id, label, status: PASS|FAIL|CANNOT_CONFIRM|N/A, finding, citation, nextAction }.
 */
export function compare(facts, req, reviewDate, opts = {}) {
  // opts.trustBoxY is the v1 weakness: a Y box alone is accepted as proof. Never on in v2.
  const who = req.holder || "the certificate holder";
  const f = (id) => facts[id];
  const out = [];
  const add = (id, status, finding, cite, next = "") => out.push({ id, label: LABEL[id], status, finding, citation: cite ?? "", nextAction: status === "PASS" || status === "N/A" ? "" : next });

  const eq = (id, have, want, what) => {
    const x = f(id);
    if (!want) return add(id, "N/A", "No requirement found in the contract excerpt.", "");
    if (!x) return add(id, "FAIL", `${what} not shown on the certificate.`, "", `Ask the vendor's broker for a corrected certificate showing ${what}.`);
    if (norm(x.value) === norm(want)) return add(id, "PASS", `${what}: ${x.value}`, x.quote);
    return add(id, "FAIL", `${what} reads "${x.value}", the contract requires "${want}".`, x.quote, `Ask for a corrected certificate with ${what} "${want}".`);
  };
  eq("insured", null, req.subcontractor, "Named insured");
  eq("holder", null, req.holder, "Certificate holder");

  const limit = (id, key, want, what) => {
    const x = f(key);
    if (want == null) return add(id, "N/A", "No requirement found in the contract excerpt.", "");
    if (!x || typeof x.value !== "number") return add(id, "FAIL", `${what} not shown on the certificate (contract requires ${usd(want)}).`, "", `Request a certificate or policy declarations showing ${what} of at least ${usd(want)}.`);
    if (x.value >= want) return add(id, "PASS", `${what} ${usd(x.value)} meets ${usd(want)}.`, x.quote);
    return add(id, "FAIL", `${what} is ${usd(x.value)}, the contract requires ${usd(want)}.`, x.quote, `Ask the vendor to raise ${what} to at least ${usd(want)} and send a new certificate.`);
  };
  limit("gl_each", "gl.each_occurrence", req.gl_each, "General liability each occurrence");
  limit("gl_agg", "gl.aggregate", req.gl_agg, "General liability aggregate");
  limit("auto_csl", "auto.csl", req.auto_csl, "Auto combined single limit");
  limit("umb_each", "umb.each_occurrence", req.umb_each, "Umbrella each occurrence");

  const wc = f("wc.statutory");
  if (!wc || String(wc.value).toUpperCase() !== "Y") add("wc_present", "FAIL", "No statutory workers' compensation coverage shown.", wc?.quote ?? "", "Request evidence of statutory workers' compensation coverage.");
  else add("wc_present", "PASS", "Statutory workers' compensation shown.", wc.quote);
  limit("el_each", "wc.el_each_accident", req.el_each, "Employers' liability each accident");

  const desc = f("description")?.value ?? "";
  const descQ = f("description")?.quote ?? "";
  const ai = f("gl.addl_insd");
  if (!req.ai_required) add("ai", "N/A", "Not required by the contract.", "");
  else if (!ai || String(ai.value).toUpperCase() !== "Y") add("ai", "FAIL", `Additional insured box is ${ai ? `"${ai.value}"` : "not shown"} on the CGL line. The contract requires ${who} as additional insured.`, ai?.quote ?? "", `Request an additional insured endorsement (CG 20 10 and CG 20 37 or equivalent) naming ${who}.`);
  else if (!AI_FORMS.test(desc) && opts.trustBoxY) add("ai", "PASS", "Additional insured box is Y.", ai.quote);
  else if (!AI_FORMS.test(desc)) add("ai", "CANNOT_CONFIRM", "The additional insured box says Y, but no endorsement form is listed. A certificate alone does not confirm the endorsement.", ai.quote, "Request a copy of the additional insured endorsement (CG 20 10 and CG 20 37 or equivalent).");
  else add("ai", "PASS", "Additional insured box is Y and endorsement forms are listed.", descQ || ai.quote);

  if (!req.pnc_required) add("pnc", "N/A", "Not required by the contract.", "");
  else if (PNC.test(desc)) add("pnc", "PASS", "Primary and non-contributory wording is shown.", descQ);
  else add("pnc", "CANNOT_CONFIRM", "Primary and non-contributory wording is not shown, so it cannot be confirmed from the certificate.", descQ, "Request the primary and non-contributory endorsement (CG 20 01 or equivalent).");

  const wos = (id, key, need, what) => {
    if (!need) return add(id, "N/A", "Not required by the contract.", "");
    const x = f(key);
    if (!x || String(x.value).toUpperCase() !== "Y") return add(id, "FAIL", `Subrogation waived box is ${x ? `"${x.value}"` : "not shown"} for ${what}; the contract requires a waiver in favor of ${who}.`, x?.quote ?? "", `Request a waiver of subrogation endorsement for ${what} in favor of ${who}.`);
    if (!WOS_FORMS.test(desc) && opts.trustBoxY) return add(id, "PASS", `Subrogation waived box is Y for ${what}.`, x.quote);
    if (!WOS_FORMS.test(desc)) return add(id, "CANNOT_CONFIRM", `Subrogation waived box is Y for ${what}, but no waiver endorsement is referenced.`, x.quote, `Request a copy of the waiver of subrogation endorsement for ${what}.`);
    return add(id, "PASS", `Waiver of subrogation shown for ${what}.`, x.quote);
  };
  wos("waiver_gl", "gl.subr_wvd", req.waiver_gl, "the CGL policy");
  wos("waiver_wc", "wc.subr_wvd", req.waiver_wc, "workers' compensation");

  const inforce = (id, key, present, what) => {
    const x = f(key);
    if (!present) return add(id, "N/A", `${what} not shown, so there is no expiry to check.`, "");
    if (!x || !/^\d{4}-\d{2}-\d{2}$/.test(String(x.value))) return add(id, "FAIL", `${what} expiry date not readable.`, x?.quote ?? "", `Ask for a certificate with a readable ${what} expiry date.`);
    if (x.value < reviewDate) return add(id, "FAIL", `${what} expired on ${x.value}, before the review date ${reviewDate}.`, x.quote, `Request a renewal certificate for ${what}.`);
    const days = Math.round((Date.parse(x.value) - Date.parse(reviewDate)) / 86400000);
    if (days <= 30) return add(id, "PASS", `${what} in force until ${x.value}, but expires in ${days} days. Diary a renewal request.`, x.quote);
    return add(id, "PASS", `${what} in force until ${x.value}.`, x.quote);
  };
  inforce("inforce_gl", "gl.exp", !!f("gl.exp") || !!f("gl.each_occurrence"), "CGL");
  inforce("inforce_auto", "auto.exp", !!f("auto.exp") || !!f("auto.csl"), "Auto");
  inforce("inforce_umb", "umb.exp", !!f("umb.exp") || !!f("umb.each_occurrence"), "Umbrella");
  inforce("inforce_wc", "wc.exp", !!f("wc.exp") || !!f("wc.statutory"), "Workers' comp");
  return out;
}

export function verdictOf(results) {
  if (results.some((r) => r.status === "FAIL")) return "DEFICIENT";
  if (results.some((r) => r.status === "CANNOT_CONFIRM")) return "NEEDS_INFO";
  return "COMPLIANT";
}

/** Plain-text request note listing every non-passing item. Built from the checklist, no LLM. */
export function requestNote(results, req) {
  const bad = results.filter((r) => r.status === "FAIL" || r.status === "CANNOT_CONFIRM");
  if (bad.length === 0) return "No items missing. The certificate meets the contract's insurance requirements as shown.";
  const lines = bad.map((r, i) => `${i + 1}. ${r.label}: ${r.nextAction}`);
  return `Hello,\n\nWe reviewed your certificate of insurance against the insurance requirements for ${req.project || "the project"}. Please send the following:\n\n${lines.join("\n")}\n\nThank you.`;
}
