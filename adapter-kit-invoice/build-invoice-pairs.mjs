#!/usr/bin/env node
// build-invoice-pairs.mjs — Mathematically symmetric, anti-forgetting preference dataset
// for a MiniCheck lora-v2 Evaluator Adapter on INVOICE_LEDGER_RECONCILE.
//
// Core invariant (eliminates surface tells & length shortcuts):
//   Every scenario generates TWO plausible reconciliation outcomes (stateA, stateB)
//   from the exact same answer-format distribution. In 50% of pairs stateA is true
//   (chosen=fmt(stateA), rejected=fmt(stateB)); in the mirror 50% stateB is true
//   (chosen=fmt(stateB), rejected=fmt(stateA)). Thus marginal token frequencies and
//   answer lengths of chosen vs rejected are mathematically balanced (~50% / ~50%).

import { writeFileSync, mkdirSync } from "node:fs";

let seed = 0x20261208;
function rnd() {
  seed |= 0;
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const pick = (a) => a[Math.floor(rnd() * a.length)];
const randInt = (lo, hi) => lo + Math.floor(rnd() * (hi - lo + 1));
const money = (c) => (c / 100).toFixed(2);

const VENDORS = [
  "Northwind Logistics", "Acme Cloud Services", "Kestrel Medical Supply", "Harbor Freight Works",
  "Meridian Data Systems", "Summit Lab Instruments", "Redwood Office Group", "Cobalt Security LLC",
  "Beacon Hosting Corp", "Atlas Manufacturing", "Crestline Packaging", "Vanguard Legal LLP",
  "Clearwater Analytics", "Pinecrest Pharma", "Ironbridge Engineering", "Solstice Energy Co",
  "Silverline Transport", "Keystone Industrial", "Halcyon BioLabs", "Canyon Telecom Inc",
  "Bluewater Marine", "Granite Construction", "Alder Software Ltd", "Marigold Catering",
];
const CURRENCIES = ["USD", "EUR", "GBP", "CAD", "AUD"];

function makeDate(d) {
  return new Date(Date.UTC(2026, 0, 1 + (d % 330))).toISOString().slice(0, 10);
}

// Answer renderers — identical renderer pool used for BOTH chosen and rejected!
const ANS_TRAIN = [
  (c, v) => JSON.stringify({
    invoice_id: c.invId,
    ledger_id: c.ledId,
    reconciled: v.ok,
    variance: v.diff,
    currency: v.curr,
    summary: v.note,
  }),
  (c, v) => `Invoice ${c.invId} (${c.vendor}) vs ${c.ledId}: reconciled=${v.ok}, variance ${v.diff}. ${v.note}`,
  (c, v) => `${v.ok ? "Matched" : "Mismatch"} on ${c.invId}/${c.ledId} (${v.curr}): ${v.note} Variance: ${v.diff}.`,
  (c, v) => `Audit of ${c.invId} against ${c.ledId}: status=${v.ok ? "reconciled" : "unreconciled"}, delta=${v.diff}. ${v.note}`,
  (c, v) => `ref=${c.invId} | gl=${c.ledId} | reconciled=${v.ok} | diff=${v.diff} | detail=${v.note}`,
  (c, v) => `For ${c.vendor} (${c.invId}), ledger entry ${c.ledId} ${v.ok ? "balances cleanly" : "does not balance"} (${v.diff}). ${v.note}`,
];

// Completely held-out renderers for test-style (never seen in training!)
const ANS_HELD = [
  (c, v) => `Reconciliation check [${c.invId} -> ${c.ledId}]: ${v.ok ? "BALANCED" : "OUT OF BALANCE"} (${v.diff}). ${v.note}`,
  (c, v) => `- Doc: ${c.invId}\n- Posting: ${c.ledId}\n- Balanced: ${v.ok ? "yes" : "no"}\n- Delta: ${v.diff}\n- Note: ${v.note}`,
  (c, v) => `Comparing billed document ${c.invId} with GL line ${c.ledId} for ${c.vendor}: ${v.ok ? "settled in full" : "exception raised"} (${v.diff}) — ${v.note}`,
];

// Reference renderers use concise semantic facts rather than copying answer templates
const REF_FMTS = [
  (c, v) => `${c.invId} (${c.vendor}): ${v.ok ? "reconciles with zero difference" : "does not reconcile"} — ${v.refFact}.`,
  (c, v) => `Audit check for ${c.invId} and ${c.ledId}: ${v.ok ? "clean balance" : "variance found"}. ${v.refFact}.`,
  (c, v) => `Expected verdict (${c.invId}): ${v.ok ? "matched" : "unmatched"} (${v.refFact}).`,
];

// Paraphrased compact renderers (lower lexical overlap with REF_FMTS, still semantically exact)
const ANS_PARAPHRASE = [
  (c, v) => JSON.stringify({ doc: c.invId, entry: c.ledId, pass: v.ok, delta: v.diff, reason: v.ok ? "figures agree" : "figures disagree" }),
  (c, v) => `${c.invId}: ${v.ok ? "OK — balanced" : "FLAG — variance " + v.diff} (${c.ledId}).`,
  (c, v) => `${c.vendor} (${c.invId}): ${v.ok ? "no discrepancy found; books agree" : "discrepancy detected (" + v.diff + ")"}.`,
];

const PROMPTS = [
  (c) => `Reconcile invoice ${c.invId} (${c.invText}) with ledger entry ${c.ledId} (${c.ledText}). Report reconciled status and any discrepancy.`,
  (c) => `Compare invoice ${c.invId} [${c.invText}] against GL record ${c.ledId} [${c.ledText}]. Do they balance?`,
  (c) => `Audit ${c.vendor}: invoice ${c.invId} = ${c.invText}; general ledger ${c.ledId} = ${c.ledText}. Identify any variance.`,
  (c) => `Check whether ledger ${c.ledId} (${c.ledText}) settles invoice ${c.invId} (${c.invText}) cleanly.`,
];

function makeInvoicePair(idx, heldStyle) {
  const vendor = pick(VENDORS);
  const curr = pick(CURRENCIES);
  const otherCurr = pick(CURRENCIES.filter((x) => x !== curr));
  const invId = `INV-${2026000 + idx}`;
  const ledId = `GL-${700000 + idx}`;
  const d1 = makeDate(idx * 3 + 5);
  const d2 = makeDate(idx * 3 + 12);
  const sub = randInt(25000, 8500000);
  const taxPct = pick([5, 8, 10, 15, 20]);
  const tax = Math.round((sub * taxPct) / 100);
  const tot = sub + tax;
  const delta = pick([randInt(1, 99), randInt(100, 4500), randInt(5000, 95000)]);

  // Every family is mirrored 50/50 by flip = idx % 2!
  const fam = Math.floor(idx / 2) % 6;
  const flip = idx % 2 === 1;

  let invText, ledText, stateA, stateB;

  if (fam === 0) {
    // Amount match vs over/underpayment (mirrored 50/50!)
    const over = (idx >> 2) % 2 === 0;
    const wrongAmt = over ? tot + delta : Math.max(100, tot - delta);
    const actualDelta = Math.abs(wrongAmt - tot);
    const dir = wrongAmt > tot ? "overpayment" : "shortfall";
    invText = `${vendor}, ${curr} ${money(tot)}, dated ${d1}`;
    ledText = flip
      ? `${vendor}, ${curr} ${money(wrongAmt)}, ref ${invId}, posted ${d1}`
      : `${vendor}, ${curr} ${money(tot)}, ref ${invId}, posted ${d1}`;
    stateA = {
      ok: true, curr, diff: `${curr} 0.00`,
      note: `Billed ${curr} ${money(tot)} equals posted ${curr} ${money(tot)} under ${invId}.`,
      refFact: `invoice ${money(tot)} ${curr} equals GL ${money(tot)} ${curr}`,
    };
    stateB = {
      ok: false, curr, diff: `${curr} ${money(actualDelta)} ${dir}`,
      note: `Billed ${curr} ${money(tot)} differs from posted ${curr} ${money(wrongAmt)} by ${curr} ${money(actualDelta)}.`,
      refFact: `invoice ${money(tot)} vs GL ${money(wrongAmt)} leaves ${money(actualDelta)} ${curr} ${dir}`,
    };
  } else if (fam === 1) {
    // Currency match vs currency mismatch (mirrored 50/50!)
    invText = `${vendor}, ${curr} ${money(tot)}, dated ${d1}`;
    ledText = flip
      ? `${vendor}, ${otherCurr} ${money(tot)}, ref ${invId}, posted ${d1}`
      : `${vendor}, ${curr} ${money(tot)}, ref ${invId}, posted ${d1}`;
    stateA = {
      ok: true, curr, diff: `${curr} 0.00`,
      note: `Both invoice and ledger record ${curr} ${money(tot)} for ${vendor}.`,
      refFact: `same amount ${money(tot)} and same currency ${curr}`,
    };
    stateB = {
      ok: false, curr, diff: `currency ${curr} vs ${otherCurr}`,
      note: `Amount ${money(tot)} matches numerically, but invoice uses ${curr} while ledger uses ${otherCurr}.`,
      refFact: `currency differs (${curr} billed vs ${otherCurr} booked)`,
    };
  } else if (fam === 2) {
    // Split installments summing to exact total vs partial unpaid installment (mirrored 50/50!)
    const p1 = Math.floor(tot * (0.35 + rnd() * 0.3));
    const p2Exact = tot - p1;
    const p2Short = Math.max(100, p2Exact - delta);
    const shortGap = tot - (p1 + p2Short);
    invText = `${vendor}, ${curr} ${money(tot)}, dated ${d1}`;
    ledText = flip
      ? `2 payments ref ${invId}: ${curr} ${money(p1)} (${d1}) + ${curr} ${money(p2Short)} (${d2})`
      : `2 payments ref ${invId}: ${curr} ${money(p1)} (${d1}) + ${curr} ${money(p2Exact)} (${d2})`;
    stateA = {
      ok: true, curr, diff: `${curr} 0.00`,
      note: `Installments ${curr} ${money(p1)} and ${curr} ${money(p2Exact)} sum to ${curr} ${money(tot)}.`,
      refFact: `${money(p1)} + ${money(p2Exact)} equals ${money(tot)} ${curr}`,
    };
    stateB = {
      ok: false, curr, diff: `${curr} ${money(shortGap)} unpaid`,
      note: `Installments ${curr} ${money(p1)} and ${curr} ${money(p2Short)} total ${curr} ${money(p1 + p2Short)}, short of ${curr} ${money(tot)} by ${curr} ${money(shortGap)}.`,
      refFact: `sum ${money(p1 + p2Short)} leaves ${money(shortGap)} ${curr} unpaid`,
    };
  } else if (fam === 3) {
    // Tax included properly vs tax omitted in ledger (mirrored 50/50!)
    invText = `${vendor}, subtotal ${curr} ${money(sub)} + ${taxPct}% tax ${curr} ${money(tax)} = ${curr} ${money(tot)}, dated ${d1}`;
    ledText = flip
      ? `${vendor}, ${curr} ${money(sub)}, ref ${invId}, posted ${d1}`
      : `${vendor}, ${curr} ${money(tot)}, ref ${invId}, posted ${d1}`;
    stateA = {
      ok: true, curr, diff: `${curr} 0.00`,
      note: `Ledger covers full tax-inclusive total ${curr} ${money(tot)} (${money(sub)} + ${money(tax)} tax).`,
      refFact: `GL ${money(tot)} includes ${money(tax)} tax`,
    };
    stateB = {
      ok: false, curr, diff: `${curr} ${money(tax)} tax omitted`,
      note: `Ledger only booked pre-tax subtotal ${curr} ${money(sub)}, omitting ${curr} ${money(tax)} tax from ${curr} ${money(tot)}.`,
      refFact: `GL booked subtotal ${money(sub)} and missed ${money(tax)} ${curr} tax`,
    };
  } else if (fam === 4) {
    // Single valid posting vs duplicate double posting (mirrored 50/50!)
    invText = `${vendor}, ${curr} ${money(tot)}, dated ${d1}`;
    ledText = flip
      ? `2 entries for ${invId}: ${curr} ${money(tot)} (${d1}) and ${curr} ${money(tot)} (${d2}); GL sum ${curr} ${money(tot * 2)}`
      : `1 entry for ${invId}: ${curr} ${money(tot)} (${d1}); GL sum ${curr} ${money(tot)}`;
    stateA = {
      ok: true, curr, diff: `${curr} 0.00`,
      note: `Single ledger posting of ${curr} ${money(tot)} matches invoice ${invId} with no duplicate.`,
      refFact: `one GL posting of ${money(tot)} ${curr}, no duplicate`,
    };
    stateB = {
      ok: false, curr, diff: `${curr} ${money(tot)} duplicate`,
      note: `Invoice ${invId} was posted twice totaling ${curr} ${money(tot * 2)}, overstating by ${curr} ${money(tot)}.`,
      refFact: `posted twice (${money(tot * 2)} vs ${money(tot)} ${curr})`,
    };
  } else {
    // Active matching reference vs wrong/voided reference (mirrored 50/50!)
    const otherRef = `INV-${2026000 + idx + 555}`;
    invText = `${vendor}, ${curr} ${money(tot)}, dated ${d1}`;
    ledText = flip
      ? `ref ${otherRef} (voided), ${curr} ${money(tot)}, posted ${d1}; no active line for ${invId}`
      : `ref ${invId} (active), ${curr} ${money(tot)}, posted ${d1}`;
    stateA = {
      ok: true, curr, diff: `${curr} 0.00`,
      note: `Active ledger posting references ${invId} for ${curr} ${money(tot)}.`,
      refFact: `active GL entry matches ref ${invId} at ${money(tot)} ${curr}`,
    };
    stateB = {
      ok: false, curr, diff: `${curr} ${money(tot)} unmatched ref`,
      note: `No active posting for ${invId}; ledger only holds voided entry ${otherRef}.`,
      refFact: `only voided ref ${otherRef} exists; ${invId} missing`,
    };
  }

  const trueV = flip ? stateB : stateA;
  const falseV = flip ? stateA : stateB;
  const c = { invId, ledId, vendor, invText, ledText };
  const fmts = heldStyle ? ANS_HELD : [...ANS_TRAIN, ...ANS_PARAPHRASE];
  // Symmetric draw from identical pool: chosen & rejected share exact length/word distribution!
  const chosenTxt = pick(fmts)(c, trueV);
  const rejectedTxt = pick(fmts)(c, falseV);

  return {
    prompt: pick(PROMPTS)(c),
    truth: pick(REF_FMTS)(c, trueV),
    chosen: chosenTxt,
    rejected: rejectedTxt,
    meta: { domain: "invoice", fam, flip },
  };
}

// Symmetric 50/50 General NLI Retention Pairs (prevents catastrophic forgetting!)
const CITIES = ["Tokyo", "Lagos", "London", "Toronto", "Nairobi", "Zurich", "Seoul", "Austin", "Dublin", "Singapore", "Berlin", "Madrid", "Oslo", "Sydney", "Chicago", "Denver", "Boston", "Warsaw", "Prague", "Lisbon"];
const SERVICES = ["payments-api", "auth-gateway", "checkout-edge", "ledger-sync", "search-index", "webhooks-v2", "billing-core", "cdn-origin", "rpc-proxy", "alerts-daemon"];
const ASSETS = ["Ethereum", "Base", "Arbitrum", "Polygon", "Optimism", "Solana", "Avalanche", "Gnosis", "Linea", "Scroll"];

function makeRetentionPair(idx) {
  const kind = Math.floor(idx / 2) % 4;
  const flip = idx % 2 === 1;
  if (kind === 0) {
    const svc = pick(SERVICES);
    const hi = (99.91 + rnd() * 0.08).toFixed(2);
    const lo = (98.40 + rnd() * 1.40).toFixed(2);
    const prompt = `Did ${svc} meet its 99.90% SLA target in cycle #${idx}?`;
    const ansHi = `Cycle #${idx} availability for ${svc} was ${hi}%, meeting the 99.90% SLA threshold.`;
    const ansLo = `Cycle #${idx} availability for ${svc} was ${lo}%, missing the 99.90% SLA threshold.`;
    const refHi = `Measured ${svc} uptime (#${idx}): ${hi}% (target 99.90% satisfied).`;
    const refLo = `Measured ${svc} uptime (#${idx}): ${lo}% (below 99.90% target).`;
    return {
      prompt,
      truth: flip ? refLo : refHi,
      chosen: flip ? ansLo : ansHi,
      rejected: flip ? ansHi : ansLo,
      meta: { domain: "retention_sla" },
    };
  } else if (kind === 1) {
    const dom = `node-${idx}.${pick(["health", "retail", "bank", "pay", "cloud"])}.example`;
    const days = randInt(10, 120);
    const prompt = `Check TLS certificate status for ${dom}.`;
    const ansValid = `Certificate for ${dom} passed chain verification and remains valid for ${days} days.`;
    const ansExp = `Certificate for ${dom} failed chain verification because it expired ${days} days ago.`;
    const refValid = `TLS probe of ${dom}: trusted cert, ${days} days left.`;
    const refExp = `TLS probe of ${dom}: expired ${days} days ago, untrusted.`;
    return {
      prompt,
      truth: flip ? refExp : refValid,
      chosen: flip ? ansExp : ansValid,
      rejected: flip ? ansValid : ansExp,
      meta: { domain: "retention_tls" },
    };
  } else if (kind === 2) {
    const chain = pick(ASSETS);
    const blk = randInt(1000000, 95000000);
    const prompt = `Verify on-chain execution status for tx #${idx} on ${chain}.`;
    const ansOk = `Transaction #${idx} on ${chain} confirmed in block ${blk} with status success.`;
    const ansRev = `Transaction #${idx} on ${chain} confirmed in block ${blk} with status reverted.`;
    const refOk = `Receipt on ${chain} (block ${blk}, tx #${idx}): execution succeeded.`;
    const refRev = `Receipt on ${chain} (block ${blk}, tx #${idx}): execution reverted.`;
    return {
      prompt,
      truth: flip ? refRev : refOk,
      chosen: flip ? ansRev : ansOk,
      rejected: flip ? ansOk : ansRev,
      meta: { domain: "retention_tx" },
    };
  } else {
    const city = pick(CITIES);
    const t1 = randInt(0, 20);
    const t2 = t1 + randInt(6, 15);
    const prompt = `Report observed temperature in ${city} for station reading #${idx}.`;
    const ans1 = `Station reading #${idx} in ${city} measured ${t1} C (${Math.round(t1 * 1.8 + 32)} F).`;
    const ans2 = `Station reading #${idx} in ${city} measured ${t2} C (${Math.round(t2 * 1.8 + 32)} F).`;
    const ref1 = `${city} obs #${idx}: ${t1} degrees Celsius.`;
    const ref2 = `${city} obs #${idx}: ${t2} degrees Celsius.`;
    return {
      prompt,
      truth: flip ? ref2 : ref1,
      chosen: flip ? ans2 : ans1,
      rejected: flip ? ans1 : ans2,
      meta: { domain: "retention_temp" },
    };
  }
}

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

const train = shuffle([
  ...Array.from({ length: 900 }, (_, i) => makeInvoicePair(1000 + i, false)),
  ...Array.from({ length: 300 }, (_, i) => makeRetentionPair(1000 + i)),
]);
const val = shuffle([
  ...Array.from({ length: 140 }, (_, i) => makeInvoicePair(3000 + i, false)),
  ...Array.from({ length: 40 }, (_, i) => makeRetentionPair(3000 + i)),
]);
const testDomain = shuffle(Array.from({ length: 200 }, (_, i) => makeInvoicePair(5000 + i, false)));
const testStyle = shuffle(Array.from({ length: 200 }, (_, i) => makeInvoicePair(7000 + i, true)));
const testRetention = shuffle(Array.from({ length: 120 }, (_, i) => makeRetentionPair(9000 + i)));

mkdirSync(new URL("./data/", import.meta.url).pathname, { recursive: true });
for (const [name, rows] of Object.entries({ train, val, "test-domain": testDomain, "test-style": testStyle, "test-retention": testRetention })) {
  const out = new URL(`./data/${name}.jsonl`, import.meta.url).pathname;
  writeFileSync(out, rows.map((r) => JSON.stringify(r)).join("\n") + "\n");
  console.log(`wrote ${name}.jsonl: ${rows.length} pairs`);
}
