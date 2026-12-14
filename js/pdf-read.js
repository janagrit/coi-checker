// Reads an uploaded ACORD 25 PDF in the browser (the file never leaves the page) and turns it into
// certificate text for the checker. pdf.js is loaded only when a PDF is actually opened.
import { parseAcord25 } from "./acord25.js";

let pdfjs;
async function loadPdfjs() {
  if (!pdfjs) {
    pdfjs = await import("./vendor/pdfjs/pdf.min.mjs");
    pdfjs.GlobalWorkerOptions.workerSrc = new URL("./vendor/pdfjs/pdf.worker.min.mjs", import.meta.url).href;
  }
  return pdfjs;
}

/** file: a File or Blob. Returns { ok, text, edition, notes } or { ok: false, reason }. */
export async function readCoiPdf(file) {
  if (file.size > 20 * 1024 * 1024) return { ok: false, reason: "That file is over 20 MB, too large for a certificate." };
  const { getDocument } = await loadPdfjs();
  let doc;
  try {
    doc = await getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise;
  } catch (e) {
    return { ok: false, reason: /password/i.test(e?.message || "") ? "This PDF is password-protected." : "This file couldn't be opened as a PDF." };
  }
  const page = await doc.getPage(1);
  const vp = page.getViewport({ scale: 1 });
  // Positioned text, y measured down from the top of the page.
  const items = (await page.getTextContent()).items.filter((i) => i.str && i.str.trim())
    .map((i) => ({ str: i.str, x: i.transform[4], y: vp.height - i.transform[5] }));
  // Values typed into a fillable PDF live in form fields, not in the page text.
  for (const a of await page.getAnnotations()) {
    if (a.fieldType && a.fieldValue != null && String(a.fieldValue).trim()) items.push({ str: String(a.fieldValue), x: a.rect[0] + 2, y: vp.height - a.rect[1] - 2 });
  }
  const chars = items.reduce((n, i) => n + i.str.trim().length, 0);
  if (chars < 80) return { ok: false, reason: "This PDF has no readable text: it's probably a scanned image. Ask the broker for the original PDF, or paste the certificate's text instead." };
  const r = parseAcord25(items);
  if (r.ok && doc.numPages > 1) r.notes.push(`Only page 1 was read; this PDF has ${doc.numPages} pages (later pages, such as an ACORD 101 remarks schedule, aren't checked).`);
  return r;
}
