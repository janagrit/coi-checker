// Reads an ACORD 25 Certificate of Liability Insurance from the positioned text of its first page
// and writes it out in the plain-text format that js/facts.js reads, so the same rules check it.
//
// Input: items [{ str, x, y }] in page units, y growing DOWN the page (text and filled form fields alike).
// Output: { ok, text, edition, notes } or { ok: false, reason }.
//
// The form's own headings fix the geometry: "INSR" (left edge of the coverage table) and the first
// "EACH OCCURRENCE" label (start of the LIMITS column). Every position below is in "form units",
// measured on the 2009-2016 editions where INSR sits at x=20 and EACH OCCURRENCE at x=428.
// Columns, in form units:
const COL = {
  addl: [170, 192],   // ADDL INSD
  subr: [192, 214],   // SUBR WVD
  exp: [378, 426],    // POLICY EXP (MM/DD/YYYY)
  limitLabel: [426, 516],
  value: [516, 640],  // the "$" column and the amount after it
  left: [0, 300],     // INSURED and CERTIFICATE HOLDER boxes
};
const DATE = /^\d{1,2}[/-]\d{1,2}[/-](\d{4}|\d{2})$|^\d{4}-\d{2}-\d{2}$/;
const squash = (s) => String(s).replace(/\s+/g, " ").trim();

export function parseAcord25(rawItems) {
  const items = rawItems.map((i) => ({ ...i, str: squash(i.str) })).filter((i) => i.str);
  const find = (re, from = -Infinity) => items.filter((i) => re.test(i.str) && i.y > from).sort((a, b) => a.y - b.y || a.x - b.x);
  const insr = find(/^INSR\b/)[0];
  const occ = find(/^EACH OCCURRENCE$/);
  if (!insr || !occ.length) return { ok: false, reason: "This doesn't look like an ACORD 25 certificate: its coverage table headings weren't found." };

  // Map page units to form units.
  const s = (occ[0].x - insr.x) / 408;
  if (!(s > 0.3 && s < 5)) return { ok: false, reason: "The coverage table's layout couldn't be measured." };
  const F = items.map((i) => ({ str: i.str, x: (i.x - insr.x) / s + 20, y: (i.y - insr.y) / s + 305 }));
  const inCol = (i, [a, b]) => i.x >= a && i.x < b;
  const fy = (it) => (it.y - insr.y) / s + 305;
  const label = (re, from = 0) => F.filter((i) => inCol(i, COL.limitLabel) && re.test(i.str) && i.y > from).sort((a, b) => a.y - b.y)[0];

  // Section bands, from the limit labels that open each one.
  // The description box's own heading, not the "describe under DESCRIPTION OF OPERATIONS below" note.
  const descLabel = F.find((i) => /^DESCRIPTION OF OPERATIONS\s*\/\s*LOCATIONS/.test(i.str)) || F.filter((i) => /^DESCRIPTION OF OPERATIONS(?! below)/.test(i.str)).pop();
  const holderLabel = F.find((i) => /^CERTIFICATE HOLDER$/.test(i.str) && i.y > 305);
  const glOcc = { y: fy(occ[0]) };
  const csl = label(/^COMBINED SINGLE LIMIT/, glOcc.y);
  const umbOcc = label(/^EACH OCCURRENCE$/, (csl || glOcc).y + 4);
  const wcStart = label(/^(WC STATU|PER STATUTE|PER$)/, (umbOcc || csl || glOcc).y) || label(/^E\.L\. EACH ACCIDENT/, (umbOcc || csl || glOcc).y);
  // Workers' comp ends at its last limit label; rows below it (e.g. liquor liability) are not workers' comp.
  const elPolicy = label(/^E\.L\. DISEASE\s*-\s*POLICY LIMIT/, glOcc.y);
  const end = elPolicy ? elPolicy.y + 10 : descLabel ? descLabel.y : 640;
  const starts = [["gl", glOcc], ["auto", csl], ["umb", umbOcc], ["wc", wcStart]].filter(([, l]) => l);
  const band = {};
  starts.forEach(([k, l], n) => { band[k] = [l.y - 8, n + 1 < starts.length ? starts[n + 1][1].y - 8 : end]; });
  const inBand = (k) => (i) => band[k] && i.y >= band[k][0] && i.y < band[k][1];

  // A limit's amount: value-column text is given to the nearest limit label (amounts are printed a few
  // units above or below their label's baseline). "(Ea accident)" and the like continue the label above.
  const limitLabels = F.filter((i) => inCol(i, COL.limitLabel) && !/^\(/.test(i.str));
  const amount = (k, re) => {
    const l = F.filter(inBand(k)).find((i) => inCol(i, COL.limitLabel) && re.test(i.str));
    if (!l) return null;
    const mine = (v) => {
      let best = null;
      for (const c of limitLabels) if (!best || Math.abs(c.y - v.y) < Math.abs(best.y - v.y)) best = c;
      return best === l && Math.abs(l.y - v.y) <= 14;
    };
    const parts = F.filter((i) => inCol(i, COL.value) && i.str !== "$" && mine(i)).sort((a, b) => a.y - b.y || a.x - b.x);
    const v = parts.map((i) => i.str).join("").replace(/^\$/, "").replace(/\s/g, "");
    return /\d/.test(v) ? v : null;
  };
  const mark = (k, col) => {
    const hit = F.filter(inBand(k)).filter((i) => inCol(i, col)).map((i) => i.str.toUpperCase());
    return hit.some((t) => t === "X" || t === "Y") ? "Y" : hit.some((t) => t === "N") ? "N" : null;
  };
  const expiry = (k) => {
    // A date is often split into pieces ("06/", "30", "/2019"): rejoin each row without spaces.
    const rows = [];
    for (const i of F.filter(inBand(k)).filter((i) => inCol(i, COL.exp)).sort((a, b) => a.y - b.y || a.x - b.x)) {
      const r = rows.find((r) => Math.abs(r.y - i.y) <= 3);
      if (r) r.parts.push(i.str); else rows.push({ y: i.y, parts: [i.str] });
    }
    const joined = rows.map((r) => r.parts.join("").replace(/\s+/g, ""));
    return joined.find((t) => DATE.test(t)) || (rows.length ? squash(rows.map((r) => r.parts.join(" ")).join(" ")) : null);
  };
  const statutory = () => F.filter(inBand("wc")).some((i) => i.x >= 422 && i.x < 446 && /^[xX]$/.test(i.str)) ? "Y" : null;

  // Boxes of free text: lines between two headings, in the left half or across the page.
  const linesBetween = (top, bottom, col) => {
    const rows = [];
    for (const i of F.filter((i) => i.y > top + 2 && i.y < bottom - 2 && (!col || inCol(i, col))).sort((a, b) => a.y - b.y || a.x - b.x)) {
      const r = rows.find((r) => Math.abs(r.y - i.y) <= 3);
      if (r) r.parts.push(i.str); else rows.push({ y: i.y, parts: [i.str] });
    }
    return rows.map((r) => squash(r.parts.join(" "))).filter(Boolean);
  };
  const insuredLabel = F.find((i) => /^INSURED$/.test(i.str) && i.x < 60);
  const coverages = F.find((i) => /^COVERAGES$/.test(i.str));
  const insured = insuredLabel ? linesBetween(insuredLabel.y - 3, coverages ? coverages.y : 300, COL.left).filter((l) => !/^INSURED$/.test(l)) : [];
  const footer = F.find((i) => /^ACORD 25 \(/.test(i.str));
  const holder = holderLabel ? linesBetween(holderLabel.y, footer ? footer.y : holderLabel.y + 110, [0, 290]) : [];
  const desc = descLabel ? linesBetween(descLabel.y + 4, holderLabel ? holderLabel.y : descLabel.y + 60).filter((l) => !/ACORD 101|Additional Remarks Schedule/.test(l)) : [];

  const field = (name, v) => (v ? ` | ${name}: ${v}` : "");
  const lim = (name, v) => (v ? `\n    ${name}: $${v}` : "");
  const has = (k, ...amts) => band[k] && (amts.some(Boolean) || expiry(k));
  const out = ["CERTIFICATE OF LIABILITY INSURANCE (read from a PDF)"];
  if (insured[0]) out.push(`INSURED: ${insured[0]}`);
  if (holder[0]) out.push(`CERTIFICATE HOLDER: ${holder[0]}`);
  out.push("COVERAGES");
  const glE = amount("gl", /^EACH OCCURRENCE$/), glA = amount("gl", /^GENERAL AGGREGATE$/);
  if (has("gl", glE, glA)) out.push(`A | COMMERCIAL GENERAL LIABILITY${field("ADDL INSD", mark("gl", COL.addl))}${field("SUBR WVD", mark("gl", COL.subr))}${field("EXP", expiry("gl"))}${lim("EACH OCCURRENCE", glE)}${lim("GENERAL AGGREGATE", glA)}`);
  const cslV = amount("auto", /^COMBINED SINGLE LIMIT/);
  if (has("auto", cslV)) out.push(`B | AUTOMOBILE LIABILITY${field("EXP", expiry("auto"))}${lim("COMBINED SINGLE LIMIT", cslV)}`);
  const umbE = amount("umb", /^EACH OCCURRENCE$/);
  if (has("umb", umbE)) out.push(`C | UMBRELLA LIAB${field("EXP", expiry("umb"))}${lim("EACH OCCURRENCE", umbE)}`);
  const elE = amount("wc", /^E\.L\. EACH ACCIDENT/);
  if (has("wc", elE) || statutory()) out.push(`D | WORKERS COMPENSATION AND EMPLOYERS' LIABILITY${field("STATUTORY", statutory())}${field("SUBR WVD", mark("wc", COL.subr))}${field("EXP", expiry("wc"))}${lim("E.L. EACH ACCIDENT", elE)}`);
  if (desc.length) out.push(`DESCRIPTION OF OPERATIONS: ${desc.join(" ")}`);

  const notes = [];
  if (!insured[0]) notes.push("No named insured was found.");
  if (!holder[0]) notes.push("No certificate holder was found.");
  if (out.length <= 4) notes.push("No coverage lines with limits or dates were found.");
  return { ok: true, text: out.join("\n"), edition: footer ? footer.str : "ACORD 25", notes };
}
