// Offline deterministic extractor for ACORD 25-style TEXT certificates (synthetic format used in this demo).
// Each fact is { value, quote }, where quote is the exact source line. Real PDFs are out of scope.
// Dollar amounts: "$1,000,000", "$1000000", "$1M", "$1.5M", "$500K", "$1 million".
const SCALE = { k: 1e3, thousand: 1e3, m: 1e6, mm: 1e6, million: 1e6 };
const money = (s) => {
  const m = /\$\s?(\d[\d,]*(?:\.\d+)?)\s*(mm|m|k|million|thousand)?(?![a-z])/i.exec(s);
  if (!m) return null;
  const n = Number(m[1].replace(/,/g, "")) * (m[2] ? SCALE[m[2].toLowerCase()] : 1);
  return Number.isFinite(n) ? Math.round(n) : null;
};
// Dates to YYYY-MM-DD. Accepts ISO and US month-first (MM/DD/YYYY, M/D/YY, MM-DD-YYYY), as on ACORD 25.
// Anything else is returned as written, so the rules report it as unreadable instead of guessing.
const isoDate = (s) => {
  if (s == null) return s;
  const t = s.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return t;
  const m = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4}|\d{2})$/.exec(t);
  if (!m) return t;
  const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]), mo = Number(m[1]), d = Number(m[2]);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return t;
  return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
};
const val = (line, label) => { const m = new RegExp(label + "\\s*:\\s*([^|]*)", "i").exec(line); return m ? m[1].trim() : null; };

export function extractOffline(text) {
  const facts = {};
  const put = (id, value, quote) => { if (value !== null && value !== undefined && value !== "") facts[id] = { value, quote: quote.trim() }; };
  let sec = null;
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    let m;
    if ((m = /^INSURED:\s*(.+)$/i.exec(line))) put("insured", m[1].trim(), line);
    else if ((m = /^CERTIFICATE HOLDER:\s*(.+)$/i.exec(line))) put("holder", m[1].trim(), line);
    else if ((m = /^DESCRIPTION OF OPERATIONS:\s*(.*)$/i.exec(line))) {
      // description may continue on following indented lines
      let d = m[1], q = line;
      while (i + 1 < lines.length && /^\s+\S/.test(lines[i + 1])) { i++; d += " " + lines[i].trim(); q += "\n" + lines[i]; }
      put("description", d.trim(), q);
    } else if (/^[A-D]\s*\|/.test(line)) {
      const name = line.split("|")[1].trim().toUpperCase();
      sec = /GENERAL LIABILITY/.test(name) ? "gl" : /AUTOMOBILE/.test(name) ? "auto" : /UMBRELLA|EXCESS/.test(name) ? "umb" : /WORKERS/.test(name) ? "wc" : null;
      if (!sec) continue;
      put(sec + ".exp", isoDate(val(line, "EXP")), line);
      if (sec === "gl") { put("gl.addl_insd", val(line, "ADDL INSD"), line); put("gl.subr_wvd", val(line, "SUBR WVD"), line); }
      if (sec === "wc") { put("wc.statutory", val(line, "STATUTORY"), line); put("wc.subr_wvd", val(line, "SUBR WVD"), line); }
    } else if (sec && (m = /^\s+(EACH OCCURRENCE|GENERAL AGGREGATE|COMBINED SINGLE LIMIT|E\.L\. EACH ACCIDENT)\s*:\s*(.+)$/i.exec(line))) {
      const k = m[1].toUpperCase(), n = money(m[2]);
      const id = k === "EACH OCCURRENCE" ? (sec === "umb" ? "umb.each_occurrence" : "gl.each_occurrence")
        : k === "GENERAL AGGREGATE" ? "gl.aggregate" : k === "COMBINED SINGLE LIMIT" ? "auto.csl" : "wc.el_each_accident";
      put(id, n, line);
    }
  }
  return facts;
}
