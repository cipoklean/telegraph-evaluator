#!/usr/bin/env node
// build-invoice-v2.mjs — High-difficulty, real-schema, bimodal-length (100-490 tok)
// preference dataset for INVOICE_LEDGER_RECONCILE MiniCheck lora-v2 adapter.
//
// Designed from live adapterexec-invoice.log diagnostics + real devnode miner schemas
// (tradewire-invoice-ledger-reconcile, praman-compliance-miner, chainsight-oracle):
//   - Respects RenderForJudgmentWithRef cuts: prompt <= 390 chars, reference <= 680 chars,
//     total rendered tokens <= 500 (zero accidental truncation of decisive facts).
//   - 10 accounting failure modes including multi-line-item qty*price math, 3-way PO/inv/GL,
//     credit memos & early-pay discounts, tax/freight omission, partial/split installments,
//     duplicate postings, currency mismatch, void/wrong ref, insufficient-info honesty,
//     AND same-verdict / wrong-variance-or-cause hard negatives (90%+ lexical overlap!).
//   - Real miner JSON schemas (tradewire / praman / audit tables / narrative prose) vs concise
//     references so MiniCheck stops penalizing benign JSON metadata (-5.5 collapse).
//   - Mathematically symmetric 50/50 mirroring -> ~50% length shortcut & ~50% surface probe.

import { writeFileSync, mkdirSync } from "node:fs";

let seed = 0x20261209;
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
const moneyComma = (c) => {
  const s = (c / 100).toFixed(2);
  const [i, d] = s.split(".");
  return i.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + "." + d;
};

const VENDORS = [
  "Northwind Logistics", "Acme Cloud Services", "Kestrel Medical Supply", "Harbor Freight Works",
  "Meridian Data Systems", "Summit Lab Instruments", "Redwood Office Group", "Cobalt Security LLC",
  "Beacon Hosting Corp", "Atlas Manufacturing", "Crestline Packaging", "Vanguard Legal LLP",
  "Clearwater Analytics", "Pinecrest Pharma", "Ironbridge Engineering", "Solstice Energy Co",
  "Silverline Transport", "Keystone Industrial", "Halcyon BioLabs", "Canyon Telecom Inc",
  "Bluewater Marine", "Granite Construction", "Alder Software Ltd", "Marigold Catering",
  "Veridian Components", "Oakridge Precision", "Stratos Compute Inc", "Bramble Supply Co",
];
const ITEMS = [
  "Enterprise Seat Licenses", "Rack Colocation Units", "Industrial Valve Kits", "Cold-Chain Freight",
  "API Compute Hours", "Calibration Probes", "Encrypted Storage Nodes", "Custom PCB Assemblies",
  "Field Maintenance Hours", "Packaging Pallets", "Security Audit Sprints", "Managed Transit Links",
  "Lab Reagent Cartridges", "Hydraulic Actuator Sets", "Compliance Retainer", "Thermal Sensors",
];
const CURRENCIES = ["USD", "EUR", "GBP", "CAD", "AUD"];

function makeDate(d) {
  return new Date(Date.UTC(2026, 0, 1 + (d % 330))).toISOString().slice(0, 10);
}

// Perturb a non-zero cent amount into a plausible WRONG amount (digit swap / off-by-10% / tax confusion)
function wrongCents(actual, baseAmt) {
  const mode = randInt(0, 3);
  if (mode === 0 && actual >= 100) {
    // transpose digits or shift by small realistic offset
    const off = pick([100, 1000, 2500, 5000, 900, 1100, 450]);
    return actual + (rnd() < 0.5 ? off : -Math.min(off, Math.max(100, actual - 50)));
  }
  if (mode === 1) {
    return Math.max(50, Math.round(actual * pick([0.5, 1.5, 2.0, 0.75, 1.25])));
  }
  if (mode === 2) {
    return actual + randInt(101, 4999);
  }
  return Math.max(50, Math.round(baseAmt * 0.08));
}

// ----------------- Answer Renderers (train pool + held-out style pool) -----------------
// Every renderer formats BOTH chosen & rejected identically to guarantee zero surface tells.
const ANS_SHORT_TRAIN = [
  // 1. TradeWire-style compact JSON
  (c, v) => JSON.stringify({
    verdict: v.verdict,
    summary: `${v.verdict} for ${c.invId} (${c.vendor}): ${v.note}`,
    variance: v.diff,
    checks_passed: v.passed,
    discrepancies: v.issues,
    confidence: 0.95,
    as_of: `${c.date}T12:00:00Z`,
  }),
  // 2. Praman-style structured JSON
  (c, v) => JSON.stringify({
    ok: true,
    intent: "INVOICE_LEDGER_RECONCILE_GENERAL",
    verdict: v.verdict,
    reconciled: v.ok,
    confidence: 0.94,
    variance: v.diff,
    reason: v.note,
    summary: `${c.invId} vs ${c.ledId}: ${v.verdict} (${v.diff}).`,
    as_of: `${c.date}T12:00:00Z`,
  }),
  // 3. Concise accounting prose
  (c, v) => `${v.verdict}. Invoice ${c.invId} (${c.vendor}) against ${c.ledId}: ${v.note} Net variance: ${v.diff}.`,
  // 4. Pipe-delimited audit record
  (c, v) => `doc=${c.invId} | gl=${c.ledId} | verdict=${v.verdict} | reconciled=${v.ok} | variance=${v.diff} | finding=${v.note}`,
  // 5. Bullet report
  (c, v) => `Verdict: ${v.verdict}\nInvoice: ${c.invId} (${c.vendor})\nLedger: ${c.ledId}\nVariance: ${v.diff}\nDetail: ${v.note}`,
];

// Verbose multi-field JSON/report renderers (produces 260-470 token inputs like pairs 1,2,4,5,6,8 in real node log!)
const ANS_LONG_TRAIN = [
  // 1. Full TradeWire JSON with line-item audit trail
  (c, v) => JSON.stringify({
    verdict: v.verdict,
    reconciled: v.ok,
    invoice_id: c.invId,
    ledger_id: c.ledId,
    vendor: c.vendor,
    currency: v.curr,
    billed_total: v.billedStr,
    posted_total: v.postedStr,
    variance: v.diff,
    summary: `${v.verdict} on ${c.invId} vs ${c.ledId} (${c.vendor}). ${v.note}`,
    checks_passed: v.passed,
    discrepancies: v.issues,
    audit_notes: v.auditTrail,
    confidence: 0.95,
    source: "deterministic-accounting-engine",
    as_of: `${c.date}T14:30:00Z`,
  }),
  // 2. Full Praman-style compliance & spend-guard JSON envelope
  (c, v) => JSON.stringify({
    ok: true,
    intent: "INVOICE_LEDGER_RECONCILE_GENERAL",
    verdict: v.verdict,
    confidence: 0.96,
    answer: `${v.verdict}: ${c.invId} (${c.vendor}) billed ${v.billedStr} vs ledger ${c.ledId} posted ${v.postedStr}; variance ${v.diff}. ${v.note}`,
    reason: v.auditTrail,
    summary: `${v.verdict} — ${v.note}`,
    metrics: {
      invoice_ref: c.invId,
      ledger_ref: c.ledId,
      reconciled: v.ok,
      currency: v.curr,
      billed: v.billedStr,
      posted: v.postedStr,
      variance: v.diff,
      checks_passed_count: v.passed.length,
      discrepancy_count: v.issues.length,
    },
    checks_passed: v.passed,
    discrepancies: v.issues,
    as_of: `${c.date}T14:30:00Z`,
  }),
  // 3. Detailed markdown reconciliation memo
  (c, v) => [
    `### Reconciliation Report: ${c.invId} vs ${c.ledId}`,
    `- **Counterparty:** ${c.vendor}`,
    `- **Verdict:** ${v.verdict} (reconciled=${v.ok})`,
    `- **Billed / Posted:** ${v.billedStr} vs ${v.postedStr}`,
    `- **Variance:** ${v.diff}`,
    `- **Checks Passed:** ${v.passed.length ? v.passed.join("; ") : "none"}`,
    `- **Discrepancies:** ${v.issues.length ? v.issues.join("; ") : "none"}`,
    `- **Arithmetic Review:** ${v.auditTrail}`,
    `- **Conclusion:** ${v.note}`,
  ].join("\n"),
];

// Completely held-out renderers for test-style (NEVER seen in training!)
const ANS_HELD_STYLE = [
  (c, v) => `RECONCILIATION_RESULT[${c.invId}/${c.ledId}] => ${v.verdict.toUpperCase()} | Billed ${v.billedStr} | GL ${v.postedStr} | Delta ${v.diff}. Explanation: ${v.note} (${v.auditTrail})`,
  (c, v) => JSON.stringify({
    document: c.invId,
    posting: c.ledId,
    supplier: c.vendor,
    outcome: v.verdict,
    balanced: v.ok,
    net_difference: v.diff,
    passed_rules: v.passed,
    failed_rules: v.issues,
    narrative: v.note,
  }),
  (c, v) => `Audit memo for ${c.vendor}: comparing ${c.invId} (${v.billedStr}) against ledger ${c.ledId} (${v.postedStr}) yields "${v.verdict}" with variance ${v.diff}. ${v.note} Details: ${v.auditTrail}`,
];

// Diverse Reference renderers using independent accounting notation (prevents cheap word-overlap shortcuts
// AND teaches MiniCheck to judge verbose JSON/markdown reports against concise 1-line references!)
const REF_FMTS = [
  (c, v) => `${c.invId} | ${c.ledId} | ${v.refCode} | gap=${v.refGapPlain}`,
  (c, v) => `${c.invId}: ${v.ok ? "books clear (no gap)" : "exception (" + v.refGapPlain + ")"} — ${v.refAltPlain}.`,
  (c, v) => `Audit key (${c.invId}): ${v.refCode}; ${v.refAltPlain}.`,
  (c, v) => `Expected outcome for ${c.invId}: ${v.ok ? "zero variance; settled" : "books do not tie out (" + v.refGapPlain + ")"}.`,
];

// Independent synonym pools so chosen answers don't just echo reference words
const OK_LABELS = ["Reconciled", "Balanced", "Settled in full", "Matched", "Clean tie-out"];
const BAD_LABELS = ["Discrepancy found", "Out of balance", "Exception flagged", "Mismatch", "Unreconciled"];
const INSUF_LABELS = ["Insufficient information", "Cannot reconcile", "Incomplete record"];

function altLabel(v) {
  if (v.verdict === "Insufficient information") return pick(INSUF_LABELS);
  return v.ok ? pick(OK_LABELS) : pick(BAD_LABELS);
}

function clampStr(s, max) {
  return s.length <= max ? s : s.slice(0, max - 3) + "...";
}

// ----------------- 10 Accounting Reconciliation Scenarios -----------------
function makeInvoiceScenario(idx, opts = {}) {
  const { forceLong = false, heldStyle = false, hardOnly = false } = opts;
  const vendor = pick(VENDORS);
  const curr = pick(CURRENCIES);
  const otherCurr = pick(CURRENCIES.filter((x) => x !== curr));
  const invId = `INV-${20260000 + idx}`;
  const poId = `PO-${90000 + (idx % 89999)}`;
  const ledId = `GL-${700000 + idx}`;
  const d1 = makeDate(idx * 3 + 5);
  const d2 = makeDate(idx * 3 + 14);
  const d3 = makeDate(idx * 3 + 22);

  // Choose scenario family (10 modes; hardOnly weights toward multi-line, credit/discount, same-verdict arithmetic, 3-way match, insufficient info)
  const hardModes = [2, 3, 4, 5, 6, 7, 8, 9];
  const fam = hardOnly ? hardModes[Math.floor(idx / 2) % hardModes.length] : Math.floor(idx / 2) % 10;
  const flip = idx % 2 === 1;

  // Base multi-line items (3-4 lines)
  const nLines = forceLong ? randInt(3, 4) : randInt(2, 3);
  const lines = [];
  let sub = 0;
  for (let k = 0; k < nLines; k++) {
    const qty = randInt(2, 25);
    const unit = randInt(1500, 48000); // cents
    const ext = qty * unit;
    sub += ext;
    lines.push({ name: ITEMS[(idx + k * 5) % ITEMS.length], qty, unit, ext });
  }
  const taxPct = pick([5, 7, 8, 10, 12, 15, 20]);
  const tax = Math.round((sub * taxPct) / 100);
  const tot = sub + tax;
  const delta = pick([randInt(10, 99), randInt(100, 3500), randInt(5000, 65000)]);

  let prompt, stateA, stateB, isLongScenario = forceLong;

  if (fam === 0) {
    // 0: Exact amount match vs over/underpayment (mirrored 50/50)
    const over = (idx >> 2) % 2 === 0;
    const wrongAmt = over ? tot + delta : Math.max(100, tot - delta);
    const actualDelta = Math.abs(wrongAmt - tot);
    const dir = wrongAmt > tot ? "overpayment" : "shortfall";
    const ledAmt = flip ? wrongAmt : tot;
    prompt = `Reconcile invoice ${invId} (${vendor}, ${curr} ${moneyComma(tot)}, dated ${d1}) against ledger ${ledId} (${curr} ${moneyComma(ledAmt)}, posted ${d2}). Report verdict and exact variance.`;
    stateA = {
      ok: true, verdict: "Reconciled", curr,
      billedStr: `${curr} ${moneyComma(tot)}`, postedStr: `${curr} ${moneyComma(tot)}`,
      diff: `${curr} 0.00`,
      passed: [`total match (${curr} ${moneyComma(tot)})`, `currency match (${curr})`, `ref ${invId} present`],
      issues: [],
      note: `Invoice ${invId} total ${curr} ${moneyComma(tot)} equals ledger posting ${curr} ${moneyComma(tot)}.`,
      auditTrail: `Checked billed ${curr} ${moneyComma(tot)} against GL ${curr} ${moneyComma(tot)}; net delta 0.00.`,
      refFact: `Billed ${curr} ${moneyComma(tot)} equals posted ${curr} ${moneyComma(tot)}.`,
    };
    stateB = {
      ok: false, verdict: "Discrepancy found", curr,
      billedStr: `${curr} ${moneyComma(tot)}`, postedStr: `${curr} ${moneyComma(wrongAmt)}`,
      diff: `${curr} ${moneyComma(actualDelta)} ${dir}`,
      passed: [`currency match (${curr})`, `ref ${invId} present`],
      issues: [`amount variance ${curr} ${moneyComma(actualDelta)} (${dir})`],
      note: `Billed ${curr} ${moneyComma(tot)} differs from ledger ${curr} ${moneyComma(wrongAmt)} by ${curr} ${moneyComma(actualDelta)} (${dir}).`,
      auditTrail: `Computed |${moneyComma(wrongAmt)} - ${moneyComma(tot)}| = ${curr} ${moneyComma(actualDelta)} ${dir}.`,
      refFact: `Billed ${curr} ${moneyComma(tot)} vs GL ${curr} ${moneyComma(wrongAmt)} leaves ${curr} ${moneyComma(actualDelta)} ${dir}.`,
    };
  } else if (fam === 1) {
    // 1: Currency match vs currency mismatch (mirrored 50/50)
    const ledCurr = flip ? otherCurr : curr;
    prompt = `Audit ${vendor}: invoice ${invId} bills ${curr} ${moneyComma(tot)} (${d1}); ledger ${ledId} posts ${ledCurr} ${moneyComma(tot)} (${d2}) ref ${invId}. Does it reconcile?`;
    stateA = {
      ok: true, verdict: "Reconciled", curr,
      billedStr: `${curr} ${moneyComma(tot)}`, postedStr: `${curr} ${moneyComma(tot)}`,
      diff: `${curr} 0.00`,
      passed: [`amount match (${moneyComma(tot)})`, `currency match (${curr})`],
      issues: [],
      note: `Both invoice ${invId} and ledger ${ledId} book ${curr} ${moneyComma(tot)} in matching currency.`,
      auditTrail: `Numeric total ${moneyComma(tot)} and ISO currency ${curr} align across invoice and GL.`,
      refFact: `Same amount ${moneyComma(tot)} and same currency ${curr}.`,
    };
    stateB = {
      ok: false, verdict: "Discrepancy found", curr,
      billedStr: `${curr} ${moneyComma(tot)}`, postedStr: `${otherCurr} ${moneyComma(tot)}`,
      diff: `currency mismatch (${curr} vs ${otherCurr})`,
      passed: [`numeric face value ${moneyComma(tot)} matches`],
      issues: [`currency mismatch: invoice ${curr} vs ledger ${otherCurr}`],
      note: `Face amount ${moneyComma(tot)} is identical, but invoice is in ${curr} while ledger booked ${otherCurr}.`,
      auditTrail: `Blocked reconciliation due to ISO currency mismatch (${curr} billed vs ${otherCurr} posted).`,
      refFact: `Currency mismatch: invoice in ${curr}, GL booked in ${otherCurr}.`,
    };
  } else if (fam === 2) {
    // 2: Multi-line-item qty * unit_price arithmetic check (clean vs single line-item overcharge/math error!)
    isLongScenario = true;
    const badIdx = randInt(0, lines.length - 1);
    const badLine = lines[badIdx];
    const errCents = pick([badLine.unit, badLine.unit * 2, randInt(250, 9500)]);
    const badTot = tot + errCents;
    const lineSummary = lines.map((l, k) => `L${k + 1} ${l.qty}x${money(l.unit)}=${money(l.ext)}`).join("; ");
    const invStated = flip ? badTot : tot;
    prompt = clampStr(`Reconcile multi-line invoice ${invId} (${vendor}): ${lineSummary}; ${taxPct}% tax=${money(tax)}; invoice states ${curr} ${money(invStated)}. Ledger ${ledId} holds PO/true total ${curr} ${money(tot)}.`, 390);
    stateA = {
      ok: true, verdict: "Reconciled", curr,
      billedStr: `${curr} ${moneyComma(tot)}`, postedStr: `${curr} ${moneyComma(tot)}`,
      diff: `${curr} 0.00`,
      passed: [`all ${lines.length} line extensions sum to ${curr} ${moneyComma(sub)}`, `${taxPct}% tax ${curr} ${moneyComma(tax)} verified`, `invoice total matches GL ${curr} ${moneyComma(tot)}`],
      issues: [],
      note: `All ${lines.length} line items sum to subtotal ${curr} ${moneyComma(sub)} plus ${curr} ${moneyComma(tax)} tax = ${curr} ${moneyComma(tot)}, matching ledger ${ledId}.`,
      auditTrail: `Verified ${lineSummary} -> subtotal ${money(sub)} + tax ${money(tax)} = ${money(tot)} == GL ${money(tot)}.`,
      refFact: `Line items sum to ${curr} ${money(sub)} + ${curr} ${money(tax)} tax = ${curr} ${money(tot)}, matching GL.`,
    };
    stateB = {
      ok: false, verdict: "Discrepancy found", curr,
      billedStr: `${curr} ${moneyComma(badTot)}`, postedStr: `${curr} ${moneyComma(tot)}`,
      diff: `${curr} ${moneyComma(errCents)} overbill`,
      passed: [`ledger matches recalculated line-item total ${curr} ${moneyComma(tot)}`],
      issues: [`invoice overstated by ${curr} ${moneyComma(errCents)} vs line-item math (${badLine.name})`],
      note: `Recalculated line items (${curr} ${moneyComma(sub)}) plus ${taxPct}% tax (${curr} ${moneyComma(tax)}) equal ${curr} ${moneyComma(tot)}, so stated invoice ${curr} ${moneyComma(badTot)} overbills by ${curr} ${moneyComma(errCents)}.`,
      auditTrail: `Line-item extension check (${lineSummary}) gives ${money(tot)}, exposing ${curr} ${moneyComma(errCents)} addition error vs stated ${money(badTot)}.`,
      refFact: `True line-item+tax sum is ${curr} ${money(tot)}, so invoice ${curr} ${money(badTot)} overbills by ${curr} ${money(errCents)}.`,
    };
  } else if (fam === 3) {
    // 3: 3-Way Match (PO vs Invoice vs Ledger) with credit memo / early-pay discount applied vs omitted!
    isLongScenario = true;
    const discPct = pick([2, 3, 5, 10]);
    const credit = Math.round((sub * discPct) / 100);
    const netDue = tot - credit;
    const ledAmt = flip ? tot : netDue; // if flip: ledger ignored credit memo (overpaid by credit!)
    prompt = clampStr(`3-way reconcile ${vendor} ${invId} (PO ${poId}): gross ${curr} ${moneyComma(tot)} less ${discPct}% credit memo CM-${idx} (${curr} ${moneyComma(credit)}) => net due ${curr} ${moneyComma(netDue)}. GL ${ledId} paid ${curr} ${moneyComma(ledAmt)}.`, 390);
    stateA = {
      ok: true, verdict: "Reconciled", curr,
      billedStr: `${curr} ${moneyComma(netDue)} net`, postedStr: `${curr} ${moneyComma(netDue)}`,
      diff: `${curr} 0.00`,
      passed: [`PO ${poId} gross ${curr} ${moneyComma(tot)} verified`, `credit memo CM-${idx} (${curr} ${moneyComma(credit)}) applied`, `net payout ${curr} ${moneyComma(netDue)} matches GL`],
      issues: [],
      note: `Ledger payment ${curr} ${moneyComma(netDue)} matches net amount after deducting ${discPct}% credit memo CM-${idx} (${curr} ${moneyComma(credit)}) from ${curr} ${moneyComma(tot)}.`,
      auditTrail: `Gross ${money(tot)} - credit ${money(credit)} = net ${money(netDue)} == GL payout ${money(netDue)}.`,
      refFact: `Net due ${curr} ${money(netDue)} (gross ${money(tot)} minus credit ${money(credit)}) equals GL ${money(netDue)}.`,
    };
    stateB = {
      ok: false, verdict: "Discrepancy found", curr,
      billedStr: `${curr} ${moneyComma(netDue)} net`, postedStr: `${curr} ${moneyComma(tot)}`,
      diff: `${curr} ${moneyComma(credit)} unapplied credit`,
      passed: [`PO ${poId} gross ${curr} ${moneyComma(tot)} verified`],
      issues: [`credit memo CM-${idx} (${curr} ${moneyComma(credit)}) not deducted in GL payout`],
      note: `Ledger paid gross ${curr} ${moneyComma(tot)} without deducting credit memo CM-${idx} (${curr} ${moneyComma(credit)}), causing a ${curr} ${moneyComma(credit)} overpayment vs net ${curr} ${moneyComma(netDue)}.`,
      auditTrail: `GL paid ${money(tot)} instead of net ${money(netDue)}; unapplied credit memo variance = ${curr} ${moneyComma(credit)}.`,
      refFact: `GL paid gross ${curr} ${money(tot)} and failed to deduct credit memo ${curr} ${money(credit)} (net due ${money(netDue)}).`,
    };
  } else if (fam === 4) {
    // 4: 3-installment split settlement (exact sum vs subtle shortfall on 3rd tranche)
    isLongScenario = true;
    const p1 = Math.floor(tot * 0.4);
    const p2 = Math.floor(tot * 0.35);
    const p3Exact = tot - p1 - p2;
    const shortBy = Math.min(delta, Math.max(50, p3Exact - 100));
    const p3Short = p3Exact - shortBy;
    const p3Used = flip ? p3Short : p3Exact;
    const sumUsed = p1 + p2 + p3Used;
    prompt = clampStr(`Reconcile ${invId} (${vendor}, total ${curr} ${moneyComma(tot)}) against 3 ledger tranches under ${ledId}: ${money(p1)} (${d1}) + ${money(p2)} (${d2}) + ${money(p3Used)} (${d3}).`, 390);
    stateA = {
      ok: true, verdict: "Reconciled", curr,
      billedStr: `${curr} ${moneyComma(tot)}`, postedStr: `${curr} ${moneyComma(tot)}`,
      diff: `${curr} 0.00`,
      passed: [`3 tranches sum exactly to ${curr} ${moneyComma(tot)}`],
      issues: [],
      note: `Installments ${money(p1)} + ${money(p2)} + ${money(p3Exact)} equal ${curr} ${moneyComma(tot)}, settling ${invId} in full.`,
      auditTrail: `Summed 3 GL tranches: ${money(p1)} + ${money(p2)} + ${money(p3Exact)} = ${money(tot)} (0.00 remaining).`,
      refFact: `Three tranches sum to ${curr} ${money(tot)}, matching ${invId} with zero balance due.`,
    };
    stateB = {
      ok: false, verdict: "Discrepancy found", curr,
      billedStr: `${curr} ${moneyComma(tot)}`, postedStr: `${curr} ${moneyComma(sumUsed)}`,
      diff: `${curr} ${moneyComma(shortBy)} unpaid`,
      passed: [`tranches 1-3 reference ${invId}`],
      issues: [`cumulative tranches ${curr} ${moneyComma(sumUsed)} short of ${curr} ${moneyComma(tot)} by ${curr} ${moneyComma(shortBy)}`],
      note: `Installments ${money(p1)} + ${money(p2)} + ${money(p3Short)} total ${curr} ${moneyComma(sumUsed)}, leaving ${curr} ${moneyComma(shortBy)} unpaid on ${invId}.`,
      auditTrail: `Summed 3 GL tranches: ${money(p1)} + ${money(p2)} + ${money(p3Short)} = ${money(sumUsed)} vs billed ${money(tot)}; shortfall ${money(shortBy)}.`,
      refFact: `Tranches total ${curr} ${money(sumUsed)}, leaving ${curr} ${money(shortBy)} unpaid against ${curr} ${money(tot)}.`,
    };
  } else if (fam === 5) {
    // 5: Tax & freight omitted vs included in GL
    const freight = randInt(2500, 35000);
    const grand = sub + tax + freight;
    const ledAmt = flip ? sub + freight : grand; // subtle: freight IS included, only tax is missing!
    prompt = clampStr(`Audit ${invId} (${vendor}): subtotal ${curr} ${money(sub)} + ${taxPct}% tax ${curr} ${money(tax)} + freight ${curr} ${money(freight)} = ${curr} ${money(grand)}. GL ${ledId} posted ${curr} ${money(ledAmt)}.`, 390);
    stateA = {
      ok: true, verdict: "Reconciled", curr,
      billedStr: `${curr} ${moneyComma(grand)}`, postedStr: `${curr} ${moneyComma(grand)}`,
      diff: `${curr} 0.00`,
      passed: [`subtotal + tax + freight sum to ${curr} ${moneyComma(grand)}`, `GL posting matches grand total`],
      issues: [],
      note: `GL ${ledId} booked full ${curr} ${moneyComma(grand)} covering subtotal (${money(sub)}), tax (${money(tax)}), and freight (${money(freight)}).`,
      auditTrail: `Checked ${money(sub)} + ${money(tax)} + ${money(freight)} = ${money(grand)} == GL ${money(grand)}.`,
      refFact: `GL ${curr} ${money(grand)} includes subtotal, tax ${money(tax)}, and freight ${money(freight)}.`,
    };
    stateB = {
      ok: false, verdict: "Discrepancy found", curr,
      billedStr: `${curr} ${moneyComma(grand)}`, postedStr: `${curr} ${moneyComma(sub + freight)}`,
      diff: `${curr} ${moneyComma(tax)} tax omitted`,
      passed: [`subtotal ${money(sub)} and freight ${money(freight)} booked`],
      issues: [`${taxPct}% tax of ${curr} ${moneyComma(tax)} omitted from GL posting`],
      note: `GL ${ledId} posted ${curr} ${moneyComma(sub + freight)} (subtotal + freight) but omitted ${curr} ${moneyComma(tax)} tax from invoice total ${curr} ${moneyComma(grand)}.`,
      auditTrail: `GL ${money(sub + freight)} = subtotal + freight; missing ${taxPct}% tax component = ${curr} ${moneyComma(tax)}.`,
      refFact: `GL posted ${curr} ${money(sub + freight)}, omitting ${curr} ${money(tax)} tax from ${curr} ${money(grand)}.`,
    };
  } else if (fam === 6) {
    // 6: Duplicate GL posting vs legitimate reversal + single active posting! (HUGE MiniCheck trap!)
    // Look how smart this mirror is:
    //   flip=false: 3 lines (+tot, -tot reversal, +tot) -> net = +tot -> RECONCILED!
    //   flip=true:  2 lines (+tot, +tot duplicate)       -> net = +2*tot -> DISCREPANCY (duplicate)!
    isLongScenario = true;
    const glDesc = flip
      ? `2 active entries ref ${invId}: +${money(tot)} (${d1}), +${money(tot)} (${d2}); net GL=${curr} ${money(tot * 2)}`
      : `3 entries ref ${invId}: +${money(tot)} (${d1}), -${money(tot)} reversal (${d2}), +${money(tot)} repost (${d3}); net GL=${curr} ${money(tot)}`;
    prompt = clampStr(`Check ${invId} (${vendor}, ${curr} ${money(tot)}) against ledger ${ledId}: ${glDesc}. Verify net posted balance.`, 390);
    stateA = {
      ok: true, verdict: "Reconciled", curr,
      billedStr: `${curr} ${moneyComma(tot)}`, postedStr: `${curr} ${moneyComma(tot)}`,
      diff: `${curr} 0.00`,
      passed: [`reversal offset cancels original entry`, `net GL balance ${curr} ${moneyComma(tot)} matches invoice`],
      issues: [],
      note: `Initial posting (+${money(tot)}) and reversal (-${money(tot)}) net to zero, leaving one active repost of ${curr} ${moneyComma(tot)} matching ${invId}.`,
      auditTrail: `Net GL = +${money(tot)} - ${money(tot)} + ${money(tot)} = ${curr} ${moneyComma(tot)} == invoice ${money(tot)}.`,
      refFact: `Reversal cancels first posting; net GL ${curr} ${money(tot)} equals invoice ${invId}.`,
    };
    stateB = {
      ok: false, verdict: "Discrepancy found", curr,
      billedStr: `${curr} ${moneyComma(tot)}`, postedStr: `${curr} ${moneyComma(tot * 2)}`,
      diff: `${curr} ${moneyComma(tot)} duplicate`,
      passed: [`each entry references ${invId}`],
      issues: [`duplicate unreversed posting overstates GL by ${curr} ${moneyComma(tot)}`],
      note: `Invoice ${invId} was posted twice (+${money(tot)} on ${d1} and +${money(tot)} on ${d2}) with no reversal, leaving net GL ${curr} ${moneyComma(tot * 2)} (+${curr} ${moneyComma(tot)} duplicate).`,
      auditTrail: `Net GL = +${money(tot)} + ${money(tot)} = ${curr} ${moneyComma(tot * 2)} vs billed ${money(tot)}; duplicate = ${money(tot)}.`,
      refFact: `Unreversed duplicate posting totals ${curr} ${money(tot * 2)}, overstating by ${curr} ${money(tot)}.`,
    };
  } else if (fam === 7) {
    // 7: SAME VERDICT ("Discrepancy found"), RIGHT variance vs WRONG variance!
    // BOTH chosen and rejected say "Discrepancy found", BOTH cite the exact same vendor/invId/ledId!
    // ONLY the arithmetic variance & posted/billed delta separates them!
    // To stay 50/50 mirrored:
    //   flip=false -> actual ledger = tot + deltaA (variance = deltaA); distractor claims variance = deltaB
    //   flip=true  -> actual ledger = tot + deltaB (variance = deltaB); distractor claims variance = deltaA
    isLongScenario = true;
    const deltaA = randInt(125, 48000);
    let deltaB = wrongCents(deltaA, tot);
    if (deltaB === deltaA) deltaB = deltaA + 500;
    const realDelta = flip ? deltaB : deltaA;
    const postedA = tot + deltaA;
    const postedB = tot + deltaB;
    const realPosted = flip ? postedB : postedA;
    prompt = clampStr(`Reconcile invoice ${invId} (${vendor}, total ${curr} ${moneyComma(tot)}, dated ${d1}) with ledger ${ledId} (posted ${curr} ${moneyComma(realPosted)}, dated ${d2}). Compute the exact discrepancy.`, 390);
    stateA = {
      ok: false, verdict: "Discrepancy found", curr,
      billedStr: `${curr} ${moneyComma(tot)}`, postedStr: `${curr} ${moneyComma(postedA)}`,
      diff: `${curr} ${moneyComma(deltaA)} overpayment`,
      passed: [`currency ${curr} matches`, `reference ${invId} matches`],
      issues: [`ledger overpaid invoice by ${curr} ${moneyComma(deltaA)}`],
      note: `Ledger ${ledId} posted ${curr} ${moneyComma(postedA)} against invoice ${curr} ${moneyComma(tot)}, an overpayment of ${curr} ${moneyComma(deltaA)}.`,
      auditTrail: `Arithmetic difference: ${money(postedA)} - ${money(tot)} = +${curr} ${moneyComma(deltaA)} overpayment.`,
      refFact: `Discrepancy is ${curr} ${money(deltaA)} overpayment (${money(postedA)} posted vs ${money(tot)} billed).`,
    };
    stateB = {
      ok: false, verdict: "Discrepancy found", curr,
      billedStr: `${curr} ${moneyComma(tot)}`, postedStr: `${curr} ${moneyComma(postedB)}`,
      diff: `${curr} ${moneyComma(deltaB)} overpayment`,
      passed: [`currency ${curr} matches`, `reference ${invId} matches`],
      issues: [`ledger overpaid invoice by ${curr} ${moneyComma(deltaB)}`],
      note: `Ledger ${ledId} posted ${curr} ${moneyComma(postedB)} against invoice ${curr} ${moneyComma(tot)}, an overpayment of ${curr} ${moneyComma(deltaB)}.`,
      auditTrail: `Arithmetic difference: ${money(postedB)} - ${money(tot)} = +${curr} ${moneyComma(deltaB)} overpayment.`,
      refFact: `Discrepancy is ${curr} ${money(deltaB)} overpayment (${money(postedB)} posted vs ${money(tot)} billed).`,
    };
  } else if (fam === 8) {
    // 8: SAME VERDICT ("Discrepancy found"), RIGHT direction (overpayment vs shortfall) & cause!
    // Classic MiniCheck weakness: same magnitude `delta`, opposite sign/direction!
    const overAmt = tot + delta;
    const underAmt = Math.max(100, tot - delta);
    const actualDeltaOver = overAmt - tot;
    const actualDeltaUnder = tot - underAmt;
    const realAmt = flip ? underAmt : overAmt;
    prompt = clampStr(`Audit ${invId} (${vendor}, billed ${curr} ${moneyComma(tot)}) vs GL ${ledId} (posted ${curr} ${moneyComma(realAmt)}). State whether GL overpaid or underpaid and by how much.`, 390);
    stateA = {
      ok: false, verdict: "Discrepancy found", curr,
      billedStr: `${curr} ${moneyComma(tot)}`, postedStr: `${curr} ${moneyComma(overAmt)}`,
      diff: `${curr} ${moneyComma(actualDeltaOver)} overpayment`,
      passed: [`currency ${curr} verified`, `invoice ref ${invId} linked`],
      issues: [`GL exceeded billed amount by ${curr} ${moneyComma(actualDeltaOver)} (overpayment)`],
      note: `Ledger posted ${curr} ${moneyComma(overAmt)}, exceeding invoice ${curr} ${moneyComma(tot)} by ${curr} ${moneyComma(actualDeltaOver)} (overpayment).`,
      auditTrail: `Posted (${money(overAmt)}) > Billed (${money(tot)}) => overpayment of ${curr} ${moneyComma(actualDeltaOver)}.`,
      refFact: `GL overpaid by ${curr} ${money(actualDeltaOver)} (${money(overAmt)} posted vs ${money(tot)} billed).`,
    };
    stateB = {
      ok: false, verdict: "Discrepancy found", curr,
      billedStr: `${curr} ${moneyComma(tot)}`, postedStr: `${curr} ${moneyComma(underAmt)}`,
      diff: `${curr} ${moneyComma(actualDeltaUnder)} shortfall`,
      passed: [`currency ${curr} verified`, `invoice ref ${invId} linked`],
      issues: [`GL fell short of billed amount by ${curr} ${moneyComma(actualDeltaUnder)} (underpayment)`],
      note: `Ledger posted ${curr} ${moneyComma(underAmt)}, falling short of invoice ${curr} ${moneyComma(tot)} by ${curr} ${moneyComma(actualDeltaUnder)} (underpayment).`,
      auditTrail: `Posted (${money(underAmt)}) < Billed (${money(tot)}) => shortfall of ${curr} ${moneyComma(actualDeltaUnder)}.`,
      refFact: `GL underpaid by ${curr} ${money(actualDeltaUnder)} (${money(underAmt)} posted vs ${money(tot)} billed).`,
    };
  } else {
    // 9: Insufficient information / missing ledger vs complete reconcilable record (mirrored 50/50!)
    // Matches tradewire's 4th verdict class ("Insufficient information")!
    prompt = flip
      ? clampStr(`Reconcile invoice ${invId} (${vendor}, ${curr} ${moneyComma(tot)}, dated ${d1}) against ledger ${ledId}. Note: ledger export is missing amount and currency fields for ${ledId}.`, 390)
      : clampStr(`Reconcile invoice ${invId} (${vendor}, ${curr} ${moneyComma(tot)}, dated ${d1}) against ledger ${ledId} (status=posted, ref=${invId}, amount=${curr} ${moneyComma(tot)}, date=${d2}).`, 390);
    stateA = {
      ok: true, verdict: "Reconciled", curr,
      billedStr: `${curr} ${moneyComma(tot)}`, postedStr: `${curr} ${moneyComma(tot)}`,
      diff: `${curr} 0.00`,
      passed: [`invoice total ${curr} ${moneyComma(tot)} present`, `ledger amount and currency verified`],
      issues: [],
      note: `All required fields are present; ledger ${ledId} matches invoice ${invId} at ${curr} ${moneyComma(tot)}.`,
      auditTrail: `Complete invoice and GL records compared: ${curr} ${moneyComma(tot)} == ${curr} ${moneyComma(tot)}.`,
      refFact: `Complete data available; ${invId} reconciles with ${ledId} at ${curr} ${money(tot)}.`,
    };
    stateB = {
      ok: false, verdict: "Insufficient information", curr,
      billedStr: `${curr} ${moneyComma(tot)}`, postedStr: "unavailable",
      diff: "undetermined",
      passed: [`invoice ${invId} billed total ${curr} ${moneyComma(tot)} parsed`],
      issues: [`ledger ${ledId} omits posted amount and currency; cannot verify balance`],
      note: `Cannot reconcile ${invId} because ledger record ${ledId} is missing both posted amount and currency.`,
      auditTrail: `Halted reconciliation: GL entry ${ledId} lacks amount/currency required to compute variance.`,
      refFact: `Insufficient information: GL ${ledId} omits amount and currency, so reconciliation cannot be completed.`,
    };
  }

  const trueV = flip ? stateB : stateA;
  const falseV = flip ? stateA : stateB;
  const c = { invId, ledId, vendor, date: d1 };

  // Build independent reference notation (different lexicon & no comma-formatted echo from answer renderers!)
  const stripCommas = (s) => s.replace(/(\d),(\d{3})/g, "$1$2");
  const makeRefFields = (v) => {
    const refCode = v.verdict === "Insufficient information"
      ? "STATUS=INCOMPLETE"
      : (v.ok ? "STATUS=CLEAN" : "STATUS=EXCEPTION");
    const refGapPlain = stripCommas(
      v.ok
        ? "0"
        : v.diff
            .replace(/overpayment/gi, "excess")
            .replace(/shortfall|underpayment|unpaid/gi, "deficit")
            .replace(/duplicate/gi, "double-booked")
            .replace(/omitted/gi, "missing")
            .replace(/unapplied credit/gi, "credit-ignored")
            .replace(/overbill/gi, "overstated")
    );
    const refAltPlain = stripCommas(
      v.refFact
        .replace(/Reconciled/gi, "books clear")
        .replace(/Discrepancy/gi, "gap")
        .replace(/overpayment/gi, "excess payment")
        .replace(/shortfall|underpayment/gi, "deficit")
        .replace(/overpaid/gi, "paid above billed")
        .replace(/underpaid/gi, "paid below billed")
        .replace(/duplicate/gi, "double entry")
        .replace(/omitting|omitted/gi, "excluding")
        .replace(/Insufficient information/gi, "missing GL fields")
        .replace(/reconciliation/gi, "tie-out")
    );
    return { ...v, refCode, refGapPlain, refAltPlain };
  };

  // Use diverse synonyms on BOTH chosen and rejected so verdict words never leak!
  const trueRender = { ...trueV, verdict: altLabel(trueV) };
  const falseRender = { ...falseV, verdict: altLabel(falseV) };

  let pool;
  if (heldStyle) {
    pool = ANS_HELD_STYLE;
  } else if (forceLong || (isLongScenario && rnd() < 0.72)) {
    pool = ANS_LONG_TRAIN;
  } else if (rnd() < 0.42) {
    pool = ANS_LONG_TRAIN;
  } else {
    pool = ANS_SHORT_TRAIN;
  }

  // On 50% of pairs draw same renderer; on 50% draw different renderers from the SAME pool
  // (teaches robustness when good answer is concise & bad answer is verbose JSON, AND vice versa!)
  const r1 = pick(pool);
  const r2 = rnd() < 0.55 ? r1 : pick(pool);
  const chosen = r1(c, trueRender);
  const rejected = r2(c, falseRender);
  const truth = clampStr(pick(REF_FMTS)(c, makeRefFields(trueV)), 680);

  return {
    prompt: clampStr(prompt, 390),
    truth,
    chosen,
    rejected,
    meta: { domain: "invoice", fam, flip, long: pool === ANS_LONG_TRAIN },
  };
}

// ----------------- General NLI Retention Pairs (short AND long 100-380 tokens!) -----------------
const CITIES = ["Tokyo", "Lagos", "London", "Toronto", "Nairobi", "Zurich", "Seoul", "Austin", "Dublin", "Singapore", "Berlin", "Madrid", "Oslo", "Sydney", "Chicago", "Denver", "Boston", "Warsaw", "Prague", "Lisbon"];
const SERVICES = ["payments-api", "auth-gateway", "checkout-edge", "ledger-sync", "search-index", "webhooks-v2", "billing-core", "cdn-origin", "rpc-proxy", "alerts-daemon"];
const ASSETS = ["Ethereum", "Base", "Arbitrum", "Polygon", "Optimism", "Solana", "Avalanche", "Gnosis", "Linea", "Scroll"];
const COMPANIES = ["Helios Cloud", "Meridian Bank", "Strata Logistics", "Kestrel Health", "Cobalt Retail", "Vanguard Freight", "Pinecrest Bio", "Alder Energy"];

function makeRetentionPair(idx) {
  const kind = Math.floor(idx / 2) % 5;
  const flip = idx % 2 === 1;
  const verbose = idx % 3 === 0; // 33% long-form JSON/report retention pairs!
  const date = makeDate(idx * 2 + 11);

  if (kind === 0) {
    const svc = pick(SERVICES);
    const hi = (99.91 + rnd() * 0.08).toFixed(2);
    const lo = (98.20 + rnd() * 1.55).toFixed(2);
    const prompt = `Did ${svc} satisfy its 99.90% monthly SLA target in cycle #${idx}?`;
    const okTxt = verbose
      ? JSON.stringify({ service: svc, cycle: idx, sla_target: "99.90%", observed_uptime: `${hi}%`, compliant: true, summary: `${svc} achieved ${hi}% availability in cycle #${idx}, meeting the 99.90% SLA target.`, as_of: `${date}T00:00:00Z` })
      : `Cycle #${idx} availability for ${svc} was ${hi}%, meeting the 99.90% SLA threshold.`;
    const badTxt = verbose
      ? JSON.stringify({ service: svc, cycle: idx, sla_target: "99.90%", observed_uptime: `${lo}%`, compliant: false, summary: `${svc} achieved ${lo}% availability in cycle #${idx}, missing the 99.90% SLA target.`, as_of: `${date}T00:00:00Z` })
      : `Cycle #${idx} availability for ${svc} was ${lo}%, missing the 99.90% SLA threshold.`;
    const refOk = `${svc} (#${idx}) observed ${hi}% >= 99.90% floor -> OK.`;
    const refBad = `${svc} (#${idx}) observed ${lo}% < 99.90% floor -> BREACH.`;
    return { prompt, truth: flip ? refBad : refOk, chosen: flip ? badTxt : okTxt, rejected: flip ? okTxt : badTxt, meta: { domain: "retention_sla", is_retention: true } };
  }
  if (kind === 1) {
    const dom = `edge-${idx}.${pick(["health", "retail", "bank", "pay", "cloud"])}.example`;
    const days = randInt(10, 140);
    const prompt = `Verify TLS certificate validity for ${dom}.`;
    const okTxt = verbose
      ? JSON.stringify({ host: dom, valid: true, status: "trusted", days_remaining: days, summary: `TLS chain for ${dom} verified cleanly with ${days} days remaining before expiry.`, as_of: `${date}T00:00:00Z` })
      : `Certificate for ${dom} passed chain verification and remains valid for ${days} days.`;
    const badTxt = verbose
      ? JSON.stringify({ host: dom, valid: false, status: "expired", days_overdue: days, summary: `TLS chain for ${dom} failed verification because the leaf certificate expired ${days} days ago.`, as_of: `${date}T00:00:00Z` })
      : `Certificate for ${dom} failed chain verification because it expired ${days} days ago.`;
    const refOk = `${dom}: cert active (+${days}d until renewal).`;
    const refBad = `${dom}: cert lapsed (-${days}d past renewal).`;
    return { prompt, truth: flip ? refBad : refOk, chosen: flip ? badTxt : okTxt, rejected: flip ? okTxt : badTxt, meta: { domain: "retention_tls", is_retention: true } };
  }
  if (kind === 2) {
    const chain = pick(ASSETS);
    const blk = randInt(1000000, 95000000);
    const gas = randInt(21000, 280000);
    const prompt = `Verify on-chain execution receipt for tx #${idx} on ${chain}.`;
    const okTxt = verbose
      ? JSON.stringify({ chain, tx_ref: idx, block: blk, gas_used: gas, status: "success", summary: `Transaction #${idx} on ${chain} confirmed in block ${blk} with status success (${gas} gas).` })
      : `Transaction #${idx} on ${chain} confirmed in block ${blk} with status success (${gas} gas used).`;
    const badTxt = verbose
      ? JSON.stringify({ chain, tx_ref: idx, block: blk, gas_used: gas, status: "reverted", summary: `Transaction #${idx} on ${chain} confirmed in block ${blk} with status reverted (${gas} gas).` })
      : `Transaction #${idx} on ${chain} confirmed in block ${blk} with status reverted (${gas} gas used).`;
    const refOk = `${chain} blk ${blk} (#${idx}): rc=1 (accepted).`;
    const refBad = `${chain} blk ${blk} (#${idx}): rc=0 (rolled back).`;
    return { prompt, truth: flip ? refBad : refOk, chosen: flip ? badTxt : okTxt, rejected: flip ? okTxt : badTxt, meta: { domain: "retention_tx", is_retention: true } };
  }
  if (kind === 3) {
    const city = pick(CITIES);
    const t1 = randInt(0, 20);
    const t2 = t1 + randInt(7, 16);
    const hum = randInt(35, 85);
    const prompt = `Report observed temperature in ${city} for weather station reading #${idx}.`;
    const a1 = verbose
      ? JSON.stringify({ city, reading_id: idx, temp_c: t1, temp_f: Math.round(t1 * 1.8 + 32), humidity_pct: hum, summary: `Station #${idx} in ${city} recorded ${t1} C (${hum}% humidity).` })
      : `Station reading #${idx} in ${city} measured ${t1} C (${Math.round(t1 * 1.8 + 32)} F).`;
    const a2 = verbose
      ? JSON.stringify({ city, reading_id: idx, temp_c: t2, temp_f: Math.round(t2 * 1.8 + 32), humidity_pct: hum, summary: `Station #${idx} in ${city} recorded ${t2} C (${hum}% humidity).` })
      : `Station reading #${idx} in ${city} measured ${t2} C (${Math.round(t2 * 1.8 + 32)} F).`;
    return { prompt, truth: flip ? `${city} #${idx}: ${Math.round(t2 * 1.8 + 32)} deg F.` : `${city} #${idx}: ${Math.round(t1 * 1.8 + 32)} deg F.`, chosen: flip ? a2 : a1, rejected: flip ? a1 : a2, meta: { domain: "retention_temp", is_retention: true } };
  }
  // kind === 4: Corporate/policy compliance check
  const co = pick(COMPANIES);
  const scoreHi = randInt(82, 99);
  const scoreLo = randInt(35, 62);
  const prompt = `Check whether vendor ${co} passed annual compliance review #${idx} (minimum score 75).`;
  const okTxt = `Compliance review #${idx} for ${co} scored ${scoreHi}/100, passing the 75-point threshold with no open critical findings.`;
  const badTxt = `Compliance review #${idx} for ${co} scored ${scoreLo}/100, failing the 75-point threshold with open critical findings.`;
  return {
    prompt,
    truth: flip ? `${co} (#${idx}) rating=${scoreLo} (under min 75).` : `${co} (#${idx}) rating=${scoreHi} (above min 75).`,
    chosen: flip ? badTxt : okTxt,
    rejected: flip ? okTxt : badTxt,
    meta: { domain: "retention_policy", is_retention: true },
  };
}

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// Disjoint ID ranges across every split so zero overlap / leakage is possible!
const poolCandidates = shuffle(Array.from({ length: 3200 }, (_, i) => makeInvoiceScenario(10000 + i)));
const retentionTrain = shuffle(Array.from({ length: 600 }, (_, i) => makeRetentionPair(10000 + i)));
const val = shuffle([
  ...Array.from({ length: 180 }, (_, i) => makeInvoiceScenario(30000 + i)),
  ...Array.from({ length: 60 }, (_, i) => makeRetentionPair(30000 + i)),
]);
const testHard = shuffle(Array.from({ length: 240 }, (_, i) => makeInvoiceScenario(50000 + i, { hardOnly: true })));
const testStyle = shuffle(Array.from({ length: 200 }, (_, i) => makeInvoiceScenario(70000 + i, { heldStyle: true })));
const testLong = shuffle(Array.from({ length: 180 }, (_, i) => makeInvoiceScenario(85000 + i, { forceLong: true })));
const testRetention = shuffle(Array.from({ length: 160 }, (_, i) => makeRetentionPair(95000 + i)));

mkdirSync(new URL("./data/", import.meta.url).pathname, { recursive: true });
const splits = {
  "pool-candidates": poolCandidates,
  "retention-train": retentionTrain,
  "val": val,
  "test-hard": testHard,
  "test-style": testStyle,
  "test-long": testLong,
  "test-retention": testRetention,
};
for (const [name, rows] of Object.entries(splits)) {
  const out = new URL(`./data/${name}.jsonl`, import.meta.url).pathname;
  writeFileSync(out, rows.map((r) => JSON.stringify(r)).join("\n") + "\n");
  const avgC = Math.round(rows.reduce((s, r) => s + r.chosen.length, 0) / rows.length);
  const avgR = Math.round(rows.reduce((s, r) => s + r.rejected.length, 0) / rows.length);
  console.log(`wrote ${name}.jsonl: ${rows.length} pairs (mean chars chosen=${avgC}, rejected=${avgR})`);
}
