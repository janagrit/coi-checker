// Offline deterministic extractor for ACORD 25-style TEXT certificates (synthetic format used in this demo).
// Each fact is { value, quote }, where quote is the exact source line. Real PDFs are out of scope.
const money = (s) => { const m = /\$\s?([\d,]+)/.exec(s); return m ? Number(m[1].replace(/,/g, "")) : null; };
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
      put(sec + ".exp", val(line, "EXP"), line);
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
