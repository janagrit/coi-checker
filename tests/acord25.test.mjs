// Run with: node tests/acord25.test.mjs   (Node 18+; exits 1 on any failure)
// The PDF reader (js/acord25.js) on a synthetic ACORD 25 page laid out like the real 2016/03 form:
// positions, split amounts ("1" ",000,000") and split dates ("03/", "01", "/2027") are as real PDFs give them.
// The public sample PDFs it was tuned on aren't in the repo (they belong to their publishers).
import { parseAcord25 } from "../js/acord25.js";
import { handle } from "../js/api.js";

let failures = 0;
const ok = (cond, msg) => { if (cond) console.log("  ✓ " + msg); else { failures++; console.log("  ✗ " + msg); } };

const t = (str, x, y) => ({ str, x, y });
const page = [
  t("CERTIFICATE OF LIABILITY INSURANCE", 200, 40),
  t("INSURED", 22, 188), t("INSURER A :", 310, 188), t("Example Insurance Co", 360, 188),
  t("Bayline Mechanical Inc.", 38, 200), t("12 Dock Street", 38, 210),
  t("COVERAGES", 22, 285),
  t("INSR", 20, 301), t("ADDL", 177, 301), t("SUBR", 195, 301), t("POLICY EFF", 337, 301), t("POLICY EXP", 384, 301),
  t("LTR", 21, 305), t("TYPE OF INSURANCE", 75, 305), t("INSD", 178, 305), t("WVD", 197, 305), t("LIMITS", 500, 305),
  // general liability: amounts a few units above their labels, date split in three
  t("A", 24, 315), t("X", 40, 315), t("COMMERCIAL GENERAL LIABILITY", 54, 315), t("EACH OCCURRENCE", 428, 318), t("$", 518, 318), t("1", 556, 314.8), t(",000,000", 561, 314.8),
  t("X", 183, 329), t("X", 199, 329), t("GL-1001", 213, 329), t("03/01/2026", 335, 329), t("03/", 381, 329), t("01", 393, 329), t("/2027", 401, 329),
  t("DAMAGE TO RENTED", 428, 325), t("PREMISES (Ea occurrence)", 428, 329), t("$", 518, 329),
  t("GENERAL AGGREGATE", 428, 363), t("$", 518, 363), t("2,000,000", 555, 362), t("2,000,000", 555, 374), t("PRODUCTS - COMP/OP AGG", 428, 378),
  // auto
  t("B", 24, 405), t("AUTOMOBILE LIABILITY", 40, 405), t("COMBINED SINGLE LIMIT", 428, 397), t("(Ea accident)", 428, 404), t("1", 556, 397), t(",000,000", 561, 397),
  t("AU-2002", 213, 410), t("03/01/2026", 335, 410), t("03/01/2027", 381, 410), t("BODILY INJURY (Per person)", 428, 412), t("$", 518, 412),
  // umbrella
  t("C", 24, 459), t("UMBRELLA LIAB", 54, 459), t("EACH OCCURRENCE", 428, 462), t("$", 518, 462), t("5,000,000", 555, 459),
  t("UM-3003", 213, 470), t("03/01/2026", 335, 470), t("03/01/2027", 381, 470), t("AGGREGATE", 428, 475),
  // workers' comp
  t("WORKERS COMPENSATION", 40, 494), t("PER", 444, 494), t("STATUTE", 442, 499), t("X", 432, 499),
  t("D", 24, 504), t("X", 199, 504), t("WC-4004", 213, 504), t("03/01/2026", 335, 504), t("03/01/2027", 381, 504),
  t("ANY PROPRIETOR/PARTNER/EXECUTIVE", 38, 509), t("E.L. EACH ACCIDENT", 428, 509), t("$", 518, 509), t("1,000,000", 555, 509),
  t("DESCRIPTION OF OPERATIONS below", 38, 534), t("E.L. DISEASE - POLICY LIMIT", 428, 534), t("$", 518, 534), t("1,000,000", 555, 534),
  // a row below workers' comp that isn't workers' comp
  t("E", 24, 566), t("LIQUOR LIABILITY", 54, 566), t("06/01/2025", 381, 566),
  t("DESCRIPTION OF OPERATIONS / LOCATIONS / VEHICLES (ACORD 101, Additional Remarks Schedule, may be attached if more space is required)", 22, 608),
  t("Re: Harbor Point Office Renovation. Harbor Point Developers LLC is included as Additional Insured on the CGL per form CG 20 10 and CG 20 37,", 22, 620),
  t("on a primary and non-contributory basis per form CG 20 01. Waiver of subrogation applies per form CG 24 04 and WC 00 03 13.", 22, 630),
  t("CERTIFICATE HOLDER", 22, 666), t("CANCELLATION", 310, 666),
  t("Harbor Point Developers LLC", 38, 680), t("1 Harbor Way", 38, 690),
  t("ACORD 25 (2016/03)", 22, 761),
];

console.log("Reading a synthetic ACORD 25 page");
const r = parseAcord25(page);
ok(r.ok, "recognised as an ACORD 25");
const has = (s) => r.text.includes(s);
ok(has("INSURED: Bayline Mechanical Inc."), "named insured");
ok(has("CERTIFICATE HOLDER: Harbor Point Developers LLC"), "certificate holder");
ok(has("COMMERCIAL GENERAL LIABILITY | ADDL INSD: Y | SUBR WVD: Y | EXP: 03/01/2027"), "GL boxes and a split expiry date");
ok(has("EACH OCCURRENCE: $1,000,000\n    GENERAL AGGREGATE: $2,000,000\n"), "GL amounts, each given to its nearest label");
ok(has("COMBINED SINGLE LIMIT: $1,000,000"), "auto limit split in two pieces");
ok(has("UMBRELLA LIAB | EXP: 03/01/2027\n    EACH OCCURRENCE: $5,000,000"), "umbrella");
ok(has("STATUTORY: Y | SUBR WVD: Y | EXP: 03/01/2027"), "workers' comp boxes, not the liquor row's date");
ok(!has("ACORD 101"), "form instructions left out of the description");
ok(r.edition === "ACORD 25 (2016/03)", "edition");

console.log("Checking what was read against the demo contract");
const c = await handle("/api/check", { body: JSON.stringify({ text: r.text }) });
const bad = c.results.filter((x) => x.status === "FAIL" || x.status === "CANNOT_CONFIRM").map((x) => `${x.id}:${x.status}`);
ok(bad.length === 0, `a compliant certificate passes every check${bad.length ? " (got " + bad.join(", ") + ")" : ""}`);

console.log("Layout tolerance");
const scaled = parseAcord25(page.map((i) => ({ ...i, x: i.x * 1.6 + 100, y: i.y * 1.6 + 80 })));
ok(scaled.ok && scaled.text === r.text, "a page drawn at another scale and offset reads the same");
const lower = parseAcord25(page.filter((i) => i.str !== "5,000,000").concat(t("2,000,000", 555, 459)));
ok(lower.text.includes("UMBRELLA LIAB | EXP: 03/01/2027\n    EACH OCCURRENCE: $2,000,000"), "a changed amount is read as changed");
ok(!parseAcord25([t("INVOICE", 20, 40), t("Total $1,000", 400, 300)]).ok, "a document that isn't an ACORD 25 is refused");

console.log(failures ? `\n${failures} failed` : "\nAll passed");
process.exit(failures ? 1 : 0);
