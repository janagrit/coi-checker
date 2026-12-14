# COI Checker: static demo

Checks a certificate of insurance (ACORD 25 style text) against a contract's insurance requirements and lists each deficiency with a citation and a next action.

This copy runs entirely in your browser: offline extractor plus deterministic rules (v2). No server, no LLM, no data leaves the page. All data is synthetic. Not legal or insurance advice.

## Check your own certificate

**Upload PDF** reads an ACORD 25 certificate in your browser with [pdf.js](https://mozilla.github.io/pdf.js/) (bundled in `js/vendor/pdfjs`, Apache-2.0): the file is never sent anywhere. `js/acord25.js` finds the form's own headings, reads the coverage table by position (boxes, expiry dates, limits) and also reads values typed into fillable PDFs. The page then shows the text it read, so you can compare it with your PDF, and checks it as of today against the demo contract.

Limits: page 1 only, so an ACORD 101 remarks page isn't read. Scanned image PDFs have no text to read. Other forms (ACORD 24, 27, 28) aren't supported. The named insured and certificate holder only match if the certificate is for the demo project.

Tests: `node tests/check.test.mjs` and `node tests/acord25.test.mjs`.
