# COI Checker: static demo

**Live demo: https://janagrit.github.io/coi-checker/**

Checks a certificate of insurance (ACORD 25 style text) against a contract's insurance requirements and lists each deficiency with a citation and a next action.

## How it checks

1. **Read the certificate.** A text parser (`js/facts.js`) pulls out the named insured, the certificate holder, coverage limits, expiry dates, the additional insured and waiver boxes, and the description of operations. Each value keeps the exact line it came from.
2. **Verify the quotes.** Any value whose quoted line isn't found word for word in the certificate is dropped.
3. **Apply the rules.** Fixed rules (`js/rules.js`, v2) check 16 requirements and mark each Pass, Fail, Can't confirm or Not required. A "Y" box alone is never accepted as proof: without the matching endorsement form, the item is marked Can't confirm.
4. **Draft the request.** Every item that fails or can't be confirmed goes into a request to the vendor's broker.

## Does it use an LLM?

**This demo does not.** It runs entirely in your browser: the text parser plus the fixed rules above. No server, no LLM, and no data leaves the page.

The full version of COI Checker runs on a server and can use an LLM to read the certificate. Even then, the LLM only extracts the facts. Every Pass, Fail or Can't confirm result is decided by the same fixed rules, so the same certificate always gets the same result.

## Check your own certificate

**Upload PDF** reads an ACORD 25 certificate in your browser with [pdf.js](https://mozilla.github.io/pdf.js/) (bundled in `js/vendor/pdfjs`, Apache-2.0): the file is never sent anywhere. `js/acord25.js` finds the form's own headings, reads the coverage table by position (boxes, expiry dates, limits) and also reads values typed into fillable PDFs. The page then shows the text it read, so you can compare it with your PDF, and checks it as of today against the demo contract.

Limits: page 1 only, so an ACORD 101 remarks page isn't read. Scanned image PDFs have no text to read. Other forms (ACORD 24, 27, 28) aren't supported. The named insured and certificate holder only match if the certificate is for the demo project.

Tests: `node tests/check.test.mjs` and `node tests/acord25.test.mjs`.

All data is synthetic. Not legal or insurance advice.
