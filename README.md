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

All data is synthetic. Not legal or insurance advice.
