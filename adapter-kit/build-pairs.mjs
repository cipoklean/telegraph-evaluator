#!/usr/bin/env node
// build-pairs.mjs — builds the adapter's training / validation / test pairs from REAL beacon states
// (beacon-states.json, written by fetch-beacon-states.mjs).
//
// Design rules, each there for a reason:
//  1. References are real validator states. The one exception is the `cfslash` class, half of whose
//     references are a real state with the slashed flag flipped (real slashed validators are ~0.02%
//     of the set). Those rows carry meta.counterfactual_reference = true and are counted in manifest.json.
//  2. The worse answer is, in most pairs, ANOTHER REAL validator's state reported for the asked index.
//     Better and worse answers are therefore drawn from the same distribution of states and the same
//     answer formats, so nothing but the reference tells them apart: no length tell, no wording tell,
//     no house style to reward. (The kit's dataset gate measures exactly this.)
//  3. Formats are drawn independently for the reference, the better and the worse answer, so a correct
//     answer often states the balance in ETH where the reference states gwei, and the reverse.
//  4. No validator index appears in more than one split, and none of the indices known to be evaluation
//     pool questions is used at all (POOL_INDICES in fetch-beacon-states.mjs).
//  5. test-style.jsonl uses answer formats and question wordings that never occur in training.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";

const { meta: SRC, validators: ALL } = JSON.parse(readFileSync(new URL("./beacon-states.json", import.meta.url)));

let s = 0x51b0c0de;
const rnd = () => { s |= 0; s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = (a) => a[Math.floor(rnd() * a.length)];
const eth = (g) => { const v = g / 1e9; return Number.isInteger(v) ? String(v) : String(+v.toFixed(6)); };

const SW = {
  active_ongoing: ["Active and attesting (active_ongoing)", "Still validating (active_ongoing)"],
  active_exiting: ["Active but in the exit queue (active_exiting)", "Exit initiated, still attesting (active_exiting)"],
  exited_unslashed: ["Exited, not yet withdrawable (exited_unslashed)"],
  withdrawal_possible: ["Exited and withdrawable (withdrawal_possible)"],
  withdrawal_done: ["Exited and fully withdrawn (withdrawal_done)", "No longer staking (withdrawal_done)"],
};
const sw = (st) => pick(SW[st] || [`Status ${st}`]);

// ---- answer formats: (asked index, facts) -> text. `full` formats state status and slashing too.
const ANS = {
  n1: { full: false, f: (i, f) => `${f.eff}` },
  n2: { full: false, f: (i, f) => `${f.eff} gwei` },
  n3: { full: false, f: (i, f) => `${eth(f.eff)} ETH` },
  n4: { full: false, f: (i, f) => `{"effective_balance":${f.eff}}` },
  t1: { full: false, f: (i, f) => `Validator ${i}: ${f.eff} gwei effective balance` },
  t2: { full: false, f: (i, f) => `effective_balance(${i}) = ${f.eff}` },
  j1: { full: true, f: (i, f) => JSON.stringify({ validator_index: i, status: f.st, slashed: f.sl, effective_balance: f.eff, effective_balance_eth: Number(eth(f.eff)), balance_gwei: f.bal }) },
  s1: { full: true, f: (i, f) => `Validator ${i} has an effective balance of ${f.eff} gwei (${eth(f.eff)} ETH). Status: ${f.st}; slashed: ${f.sl ? "yes" : "no"}.` },
  s2: { full: true, f: (i, f) => `Effective balance is ${eth(f.eff)} ETH for validator ${i}, which is ${f.st} and ${f.sl ? "has been slashed" : "has not been slashed"}.` },
  k1: { full: true, f: (i, f) => `validator_index=${i} | status=${f.st} | slashed=${f.sl} | effective_balance=${f.eff} gwei | balance=${f.bal} gwei | wc=${f.wc}` },
  v1: { full: true, f: (i, f) => `Validator ${i} on Ethereum mainnet: status ${f.st}, ${f.sl ? "SLASHED" : "not slashed"}, effective balance ${f.eff} gwei (${eth(f.eff)} ETH), total balance ${f.bal} gwei (${eth(f.bal)} ETH). Withdrawal credentials type ${f.wc}. Read from beacon state at head.` },
  v2: { full: true, f: (i, f) => `Validator ${i} is ${f.st}, effective balance ${f.eff} gwei (${eth(f.eff)} ETH), balance ${f.bal} gwei, ${f.sl ? "slashed" : "not slashed"}.` },
  // held out of training (test-style only)
  h1: { full: true, held: true, f: (i, f) => `Validator ${i}: status ${f.st}, slashed ${f.sl ? "yes" : "no"}, effective balance ${eth(f.eff)} ETH.` },
  h2: { full: true, held: true, f: (i, f) => `${sw(f.st)}. Validator ${i} ${f.sl ? "was slashed" : "has never been slashed"}; its effective balance stands at ${eth(f.eff)} ETH (${f.eff} gwei).` },
  h3: { full: false, held: true, f: (i, f) => `#${i} -> ${eth(f.eff)} ETH effective` },
};
// ---- reference formats
const REF = {
  r1: { full: false, f: (i, f) => `${f.eff} gwei` },
  r2: { full: false, f: (i, f) => `${eth(f.eff)} ETH (${f.eff} gwei)` },
  r3: { full: false, f: (i, f) => `Validator ${i} has an effective balance of ${f.eff} gwei.` },
  r4: { full: true, f: (i, f) => `Validator ${i} on Ethereum mainnet: status=${f.st}, slashed=${f.sl}, effective_balance=${f.eff} gwei (${eth(f.eff)} ETH), total_balance=${f.bal} gwei, withdrawal_credentials=${f.wc}.` },
  r5: { full: true, f: (i, f) => `Validator ${i} is ${f.st}, has ${f.sl ? "" : "not "}been slashed, and has an effective balance of ${eth(f.eff)} ETH (${f.eff} gwei).` },
  r6: { full: true, f: (i, f) => JSON.stringify({ validator_index: i, status: f.st, slashed: f.sl, effective_balance: f.eff }) },
};
// ---- questions
const Q_EFF = [
  (i) => `What is the effective balance of Ethereum validator ${i} in gwei?`,
  (i) => `Effective balance for beacon-chain validator index ${i}?`,
  (i) => `validator_index: ${i}. Return effective_balance in gwei.`,
  (i) => `{"validator_index": ${i}}`,
  (i) => `How much ETH is validator #${i} effectively staking right now?`,
  (i) => `Report the effective balance of validator ${i} on the Ethereum beacon chain.`,
];
const Q_FULL = [
  (i) => `What is the current status, effective balance and slashing history of Ethereum validator ${i}?`,
  (i) => `Verify Ethereum mainnet validator index ${i}: effective balance, and whether it has ever been slashed.`,
  (i) => `Is validator ${i} still active on the beacon chain, and what is its effective balance?`,
  (i) => `Audit validator #${i} for delegation risk: status, slashing flag, effective balance.`,
  (i) => `Has Ethereum validator ${i} been slashed or exited? Include its effective balance in gwei.`,
  (i) => `Give the consensus-layer state of validator ${i} (status, slashed, effective balance).`,
];
const Q_HELD = [
  (i) => `Check validator ${i}'s effective balance and tell me if it is safe to keep delegating to it.`,
  (i) => `beacon validator ${i}: effective_balance? slashed? status?`,
  (i) => `For validator number ${i} on Ethereum, what balance counts toward its stake (the effective balance)?`,
];

const facts = (v) => ({ st: v.st, sl: v.sl, eff: v.eff, bal: v.bal, wc: v.wc });
// A later read of an active validator shows a slightly higher total balance; effective balance does not move.
const later = (f) => (f.st.startsWith("active") ? { ...f, bal: f.bal + Math.floor(rnd() * 90000) } : f);

function regimes(list) {
  const R = { act32: [], wd0: [], cons: [], exiting: [], exited: [], slashed: [] };
  for (const v of list) {
    if (v.sl) R.slashed.push(v);
    else if (v.eff > 32e9) R.cons.push(v);
    else if (v.st === "active_ongoing" && v.eff === 32e9) R.act32.push(v);
    else if (v.st === "withdrawal_done" && v.eff === 0) R.wd0.push(v);
    else if (v.st === "active_exiting" && v.eff === 32e9) R.exiting.push(v);
    else if ((v.st === "exited_unslashed" || v.st === "withdrawal_possible") && v.eff === 32e9) R.exited.push(v);
  }
  return R;
}

function makeRow(cls, idx, truthF, goodF, badF, o) {
  const effDiffers = goodF.eff !== badF.eff;
  const needFull = o.needFull || !effDiffers;
  const refKeys = Object.keys(REF).filter((k) => !needFull || REF[k].full);
  const ansKeys = Object.keys(ANS).filter((k) => (o.held ? ANS[k].held : !ANS[k].held) && (!needFull || ANS[k].full));
  // terse answers repeat verbatim across pairs, so keep them a minority
  const drawAns = () => { for (;;) { const k = pick(ansKeys); if (ANS[k].full || rnd() < (/^n/.test(k) ? 0.06 : 0.45)) return k; } };
  const rk = pick(refKeys), ck = o.ck || drawAns(), bk = o.bk || drawAns();
  const qs = o.held ? Q_HELD : needFull ? Q_FULL : rnd() < 0.5 ? Q_EFF : Q_FULL;
  return {
    prompt: pick(qs)(idx), truth: REF[rk].f(idx, truthF),
    chosen: o.chosen ?? ANS[ck].f(idx, later(goodF)), rejected: o.rejected ?? ANS[bk].f(idx, badF),
    meta: { class: cls, validator_index: idx, reference_format: rk, counterfactual_reference: !!o.cf },
  };
}

const NON = [
  (i) => `Unable to retrieve validator ${i}: upstream beacon API timed out after 30s.`,
  (i) => `{"error":"validator index ${i} out of supported range","effective_balance":null}`,
  (i) => `<html><head><title>502 Bad Gateway</title></head><body><center><h1>502 Bad Gateway</h1></center><hr>request ${i}</body></html>`,
  (i) => `ETH is trading near $1,4${String(i % 90).padStart(2, "0")} today; staking yields are about 3% a year. Validator ${i} was not looked up.`,
  (i) => `Validator ${i} could not be found on Solana mainnet; no stake account matches.`,
  (i) => `I can't verify validator ${i} without an Etherscan API key, so no balance is reported.`,
];

function build(list, n, held) {
  const R = regimes(list), rows = [], o = { held };
  const take = (pool) => pick(pool);
  const plan = [
    ["act32", "wd0", 0.21], ["cons", "act32", 0.18], ["cons", "cons", 0.09], ["cons", "wd0", 0.055],
    ["exiting", "act32", 0.08], ["exited", "act32", 0.04], ["exited", "wd0", 0.04], ["slashed", "wd0", 0.015],
  ];
  for (const [x, y, share] of plan) {
    if (!R[x].length || !R[y].length) continue;
    for (let k = 0; k < Math.round(n * share); k++) {
      const [pa, pb] = k % 2 === 0 ? [R[x], R[y]] : [R[y], R[x]];   // mirrored, so neither state is "the wrong one"
      let a = take(pa), b = take(pb), guard = 0;
      while ((a.i === b.i || (a.eff === b.eff && a.st === b.st && a.sl === b.sl)) && guard++ < 50) b = take(pb);
      if (guard >= 50) continue;
      rows.push(makeRow("swap", a.i, facts(a), facts(a), facts(b), o));
    }
  }
  const plain = [...R.act32, ...R.wd0, ...R.exiting];
  for (let k = 0; k < Math.round(n * 0.11); k++) {          // slashing flag only
    const v = take(plain), real = facts(v), flipped = { ...real, sl: true };
    rows.push(k % 2 === 0 ? makeRow("cfslash", v.i, real, real, flipped, { ...o, needFull: true })
                          : makeRow("cfslash", v.i, flipped, flipped, real, { ...o, needFull: true, cf: true }));
  }
  const staked = [...R.act32, ...R.cons, ...R.exiting];
  for (let k = 0; k < Math.round(n * 0.065); k++) {         // right number, wrong unit
    const v = take(staked), f = facts(v);
    // every wrong-unit answer names the index, so the same string is not reused across pairs
    const bad = pick([`Validator ${v.i}: ${f.eff} ETH effective balance`, `Validator ${v.i}: ${eth(f.eff)} gwei effective balance`,
      `Validator ${v.i} has an effective balance of ${eth(f.eff)} gwei.`, `Effective balance is ${f.eff} ETH for validator ${v.i}.`,
      `{"validator_index":${v.i},"effective_balance_eth":${f.eff}}`]);
    rows.push(makeRow("unit", v.i, f, f, f, { ...o, rejected: bad, needFull: false, ck: held ? "h3" : pick(["n2", "n3", "t1", "s1", "s2", "v2"]) }));
  }
  for (let k = 0; k < Math.round(n * 0.075); k++) {         // a wrong amount close to the right one
    const v = take(staked), f = facts(v), e = f.eff / 1e9;
    const cands = [e - 1, e + 1, e / 10, e * 10, e === 32 ? 16 : e - 10, e === 32 ? 64 : e + 10].filter((x) => x > 0 && x !== e && x <= 2048 * 10);
    rows.push(makeRow("nearmiss", v.i, f, f, { ...f, eff: Math.round(pick(cands) * 1e9) }, o));
  }
  for (let k = 0; k < Math.round(n * 0.04); k++) {          // not an answer at all
    const v = take(list.filter((x) => !x.sl)), f = facts(v);
    rows.push(makeRow("nonanswer", v.i, f, f, f, { ...o, rejected: pick(NON)(v.i + k) }));
  }
  for (let i = rows.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [rows[i], rows[j]] = [rows[j], rows[i]]; }
  return rows;
}

// split by index, deterministically: 76% train, 8% val, 8% test-index, 8% test-style
const bucket = (i) => (Math.imul(i, 2654435761) >>> 0) % 100;
const split = { train: [], val: [], "test-index": [], "test-style": [] };
for (const v of ALL) { const b = bucket(v.i); (b < 76 ? split.train : b < 84 ? split.val : b < 92 ? split["test-index"] : split["test-style"]).push(v); }
const sizes = { train: 1300, val: 170, "test-index": 220, "test-style": 220 };

mkdirSync(new URL("./data/", import.meta.url).pathname, { recursive: true });
const manifest = { beacon_source: SRC, splits: {} };
for (const name of Object.keys(split)) {
  const rows = build(split[name], sizes[name], name === "test-style");
  writeFileSync(new URL(`./data/${name}.jsonl`, import.meta.url).pathname, rows.map((r) => JSON.stringify(r)).join("\n") + "\n");
  const by = {}; for (const r of rows) by[r.meta.class] = (by[r.meta.class] || 0) + 1;
  manifest.splits[name] = { pairs: rows.length, validators_available: split[name].length, by_class: by,
    counterfactual_references: rows.filter((r) => r.meta.counterfactual_reference).length };
}
writeFileSync(new URL("./manifest.json", import.meta.url).pathname, JSON.stringify(manifest, null, 2) + "\n");
console.log(JSON.stringify(manifest.splits));
