// Run with: node tests/check.test.mjs   (Node 18+; exits 1 on any failure)
// 1. Every sample certificate must get exactly the statuses in its answer key (js/data.js ANSWERS):
//    planted flaws get their expected status, every other item must PASS (or be N/A).
// 2. Format variations of the clean certificate must not change its result, and real changes must.
import { handle } from "../js/api.js";
import { SAMPLES, ANSWERS } from "../js/data.js";

let failures = 0;
const fail = (msg) => { failures++; console.log("  ✗ " + msg); };
const check = async (text) => handle("/api/check", { body: JSON.stringify({ text }) });
const flagged = (r) => Object.fromEntries(r.results.filter((x) => x.status === "FAIL" || x.status === "CANNOT_CONFIRM").map((x) => [x.id, x.status]));

console.log("Sample certificates against their answer keys");
for (const s of SAMPLES) {
  const want = ANSWERS[s.id].flaws, got = flagged(await check(s.text));
  const ids = new Set([...Object.keys(want), ...Object.keys(got)]);
  const wrong = [...ids].filter((id) => want[id] !== got[id]).map((id) => `${id}: expected ${want[id] || "PASS"}, got ${got[id] || "PASS"}`);
  if (wrong.length) fail(`${s.id} ${s.title}: ${wrong.join("; ")}`); else console.log(`  ✓ ${s.id} ${s.title}`);
}

console.log("Format variations of the clean certificate");
const clean = SAMPLES.find((s) => s.id === "coi-01").text;
const cases = [
  ["lower-case labels", (t) => t.replace(/EACH OCCURRENCE/g, "Each Occurrence").replace(/GENERAL AGGREGATE/g, "General Aggregate"), {}],
  ["limit as $1M", (t) => t.replace("EACH OCCURRENCE: $1,000,000", "EACH OCCURRENCE: $1M"), {}],
  ["limit as $1.0 million", (t) => t.replace("EACH OCCURRENCE: $1,000,000", "EACH OCCURRENCE: $1.0 million"), {}],
  ["limit without commas", (t) => t.replace("EACH OCCURRENCE: $1,000,000", "EACH OCCURRENCE: $1000000"), {}],
  ["dates as 03/01/2027", (t) => t.replace(/EXP: 2027-03-01/g, "EXP: 03/01/2027"), {}],
  ["dates as 3/1/27", (t) => t.replace(/EXP: 2027-03-01/g, "EXP: 3/1/27"), {}],
  ["tabs instead of spaces", (t) => t.replace(/\n    /g, "\n\t"), {}],
  ["holder as 'Developers, LLC'", (t) => t.replace("CERTIFICATE HOLDER: Harbor Point Developers LLC", "CERTIFICATE HOLDER: Harbor Point Developers, LLC"), {}],
  ["GL limit $900K is too low", (t) => t.replace("EACH OCCURRENCE: $1,000,000", "EACH OCCURRENCE: $900K"), { gl_each: "FAIL" }],
  ["GL limit $0.5M is too low", (t) => t.replace("EACH OCCURRENCE: $1,000,000", "EACH OCCURRENCE: $0.5M"), { gl_each: "FAIL" }],
  ["impossible date 02/30/2027 is unreadable", (t) => t.replace(/(GL-1001 \| EFF: 2026-03-01 \| EXP: )2027-03-01/, "$102/30/2027"), { inforce_gl: "FAIL" }],
  ["auto expired 11/30/2026", (t) => t.replace(/(AU-2002 \| EFF: 2026-03-01 \| EXP: )2027-03-01/, "$111/30/2026"), { inforce_auto: "FAIL" }],
];
for (const [name, edit, want] of cases) {
  const text = edit(clean);
  if (text === clean) { fail(`${name}: the edit changed nothing`); continue; }
  const got = flagged(await check(text));
  const same = JSON.stringify(Object.entries(got).sort()) === JSON.stringify(Object.entries(want).sort());
  if (same) console.log(`  ✓ ${name}`); else fail(`${name}: expected ${JSON.stringify(want)}, got ${JSON.stringify(got)}`);
}

console.log(failures ? `\n${failures} failed` : "\nAll passed");
process.exit(failures ? 1 : 0);
