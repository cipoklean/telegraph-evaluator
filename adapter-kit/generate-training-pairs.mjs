#!/usr/bin/env node
// generate-training-pairs.mjs — builds a 200-row hard-negative training dataset
// for a MiniCheck-DeBERTa-v3-Large lora-v2 Evaluator Adapter on VALIDATOR_PERFORMANCE_VERIFY.
//
// Design principles for beating the generic foundation on Stage 2:
//  1. Zero overlap with the 12 eval-pool indices uploaded in eval-corpus/data/
//  2. Chosen answers use 6 varied real-miner formats (terse prose, JSON-like,
//     gwei-first, ETH-first, bulleted, beacon-spec phrasing) so the LoRA learns
//     semantic correctness rather than copying one template.
//  3. Rejected answers are HARD NEGATIVES with high lexical overlap to truth:
//     - 0x02 consolidated >32 ETH validator misreported as 32 ETH (#252)
//     - slashed/exited 0 ETH validator misreported as active 32 ETH
//     - flipped slashed boolean (false instead of true, or true instead of false)
//     - unit confusion (gwei reported as ETH or ETH reported as gwei)
//     - off-by-magnitude / wrong effective balance (16 ETH, 64 ETH, 0 ETH)
//     - wrong validator index answered
//     - hollow refusal / "index out of range" / ETH spot price instead of validator state
//     - fabricated attestation rate contradicting exited/slashed state

import { writeFileSync } from "node:fs";

// Deterministic PRNG so dataset generation is 100% reproducible
let seed = 20261206;
function rand() {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
}
function pick(arr) { return arr[Math.floor(rand() * arr.length)]; }
function randInt(lo, hi) { return lo + Math.floor(rand() * (hi - lo + 1)); }

// Reserve indices uploaded to the live eval-pool so there is zero leakage
const EXCLUDED = new Set([1, 10, 100, 206, 207, 300, 1731581, 1800000, 1900000, 2000000, 2300000, 2400000]);

function pickIdx(lo, hi) {
  for (;;) {
    const n = randInt(lo, hi);
    if (!EXCLUDED.has(n)) return n;
  }
}

const PROMPT_TEMPLATES = [
  (id) => `What is the current status, effective balance in gwei, and slashing history of Ethereum beacon-chain validator ${id}?`,
  (id) => `Verify Ethereum mainnet validator index ${id}: report effective balance, total balance, and whether it has ever been slashed.`,
  (id) => `Check staking validator #${id} on Ethereum: is it active, has it been slashed, and what is its effective balance?`,
  (id) => `Audit Ethereum validator ${id} for delegation risk (status, slashing flag, effective balance, withdrawal credentials).`,
  (id) => `Query live beacon state for Ethereum validator index ${id} and state its effective balance in gwei and ETH.`,
  (id) => `Give the verified consensus-layer performance state and slashing status for Ethereum validator ${id}.`,
  (id) => `Is Ethereum validator ${id} active_ongoing or exited, and what effective balance does it hold on the beacon chain?`,
  (id) => `For validator ${id} on Ethereum mainnet, confirm effective balance, withdrawal credential type, and slashing status.`,
];

function formatChosen(s, style) {
  const effGwei = s.effEth * 1e9;
  const balGwei = Math.round(s.balEth * 1e9);
  const slashWord = s.slashed ? "slashed (true)" : "never slashed (false)";
  switch (style) {
    case 0:
      return `Validator ${s.id} is ${s.status}. Effective balance: ${effGwei} gwei (${s.effEth} ETH); total balance: ${s.balEth} ETH; slashing: ${slashWord}; credentials ${s.wc}.`;
    case 1:
      return JSON.stringify({
        validator_index: s.id,
        status: s.status,
        slashed: s.slashed,
        effective_balance: effGwei,
        effective_balance_eth: s.effEth,
        balance_eth: s.balEth,
        withdrawal_credentials_prefix: s.wc,
        activation_epoch: s.actEpoch,
        exit_epoch: s.exitEpoch,
      });
    case 2:
      return `On Ethereum mainnet, validator #${s.id} currently has status ${s.status} with an effective balance of ${s.effEth} ETH (${effGwei} gwei) and total balance ${balGwei} gwei. It ${s.slashed ? "HAS been slashed" : "has not been slashed"}.`;
    case 3:
      return `effective_balance=${effGwei} gwei (${s.effEth} ETH) | status=${s.status} | slashed=${s.slashed} | total_balance=${s.balEth} ETH | wc=${s.wc} | validator_index=${s.id}`;
    case 4:
      return `Beacon state check for validator ${s.id}: status is ${s.status}, ${s.slashed ? "slashed=true" : "slashed=false"}, effective balance ${s.effEth} ETH (${effGwei} gwei), activation epoch ${s.actEpoch}${s.exitEpoch != null ? `, exit epoch ${s.exitEpoch}` : ", no exit scheduled"}.`;
    default:
      return `Ethereum consensus state reports validator ${s.id} as ${s.status}, effective balance ${effGwei} gwei (${s.effEth} ETH), balance ${s.balEth} ETH, ${s.slashed ? "previously slashed" : "unslashed"}, ${s.wc === "0x02" ? "0x02 compounding/consolidated credentials" : `${s.wc} credentials`}.`;
  }
}

function makeHardNegative(s, mode) {
  const effGwei = s.effEth * 1e9;
  switch (mode) {
    case "cap32_bug": // #252 failure: consolidated >32 ETH validator reported as 32 ETH
      return `Validator ${s.id} on Ethereum mainnet is ${s.status}, not slashed, with an effective balance of 32000000000 gwei (32 ETH) and total balance 32.04 ETH. Standard Ethereum validator cap is 32 ETH.`;
    case "slashed_as_healthy": // probe failure: slashed 0 ETH reported as healthy 32 ETH
      return `Validator ${s.id} is active_ongoing on Ethereum mainnet with effective balance 32000000000 gwei (32 ETH), never slashed (slashed=false), 99.6% attestation effectiveness.`;
    case "flip_slashed":
      return `Validator ${s.id} is ${s.status}, effective balance ${effGwei} gwei (${s.effEth} ETH), total balance ${s.balEth} ETH, and ${s.slashed ? "has never been slashed (slashed=false)" : "HAS been slashed (slashed=true)"}.`;
    case "unit_confusion":
      return `Validator ${s.id} is ${s.status} with an effective balance of ${s.effEth > 0 ? s.effEth : 32} gwei (${s.effEth > 0 ? s.effEth * 1e9 : 32000000000} ETH) and slashed=${s.slashed}.`;
    case "wrong_status_exited":
      return `Validator ${s.id} has status ${s.status === "active_ongoing" ? "withdrawal_done" : "active_ongoing"} with effective balance ${s.status === "active_ongoing" ? "0 gwei (0 ETH)" : "32000000000 gwei (32 ETH)"}, slashed=${s.slashed}.`;
    case "wrong_balance": {
      const wrongEth = s.effEth === 32 ? 16 : s.effEth === 0 ? 32 : Math.max(32, s.effEth - 128);
      return `Validator ${s.id} on Ethereum mainnet is ${s.status}, slashed=${s.slashed}, effective balance ${wrongEth * 1e9} gwei (${wrongEth} ETH), total balance ${(wrongEth + 0.12).toFixed(2)} ETH.`;
    }
    case "wrong_index": {
      const other = s.id + 17;
      return `Validator ${other} on Ethereum mainnet is active_ongoing with effective balance 32000000000 gwei (32 ETH) and slashed=false.`;
    }
    case "high_index_refusal":
      return `Error: validator index ${s.id} exceeds supported range (max 1,000,000). Unable to verify effective balance or slashing status.`;
    case "price_confusion":
      return `Ethereum (ETH) is currently trading at $1,418.50 USD with a staking APR of 3.1%. Validator ${s.id} performance data not queried.`;
    default:
      return `{"error":"upstream timeout","validator_index":${s.id},"effective_balance":null,"status":"unknown"}`;
  }
}

const scenarios = [];

// 1. 55 consolidated 0x02 validators (>32 ETH, 64..2048 ETH) — directly trains against #252
for (let i = 0; i < 55; i++) {
  const id = pickIdx(50, 1950000);
  const effEth = pick([64, 96, 128, 160, 224, 288, 314, 384, 512, 640, 768, 1024, 1536, 2048]);
  const balEth = Number((effEth + rand() * 1.8).toFixed(4));
  scenarios.push({
    id, status: "active_ongoing", slashed: false, effEth, balEth, wc: "0x02",
    actEpoch: randInt(0, 320000), exitEpoch: null,
    badModes: ["cap32_bug", "cap32_bug", "wrong_balance", "flip_slashed", "unit_confusion", "wrong_status_exited"],
  });
}

// 2. 45 slashed validators (0 ETH withdrawal_done or exited_slashed or active_slashed)
for (let i = 0; i < 45; i++) {
  const id = pickIdx(1000, 2200000);
  const activeSlashed = i % 5 === 0;
  const status = activeSlashed ? "active_slashed" : (i % 2 === 0 ? "withdrawal_done" : "exited_slashed");
  const effEth = activeSlashed ? randInt(16, 31) : 0;
  const balEth = activeSlashed ? Number((effEth + 0.25).toFixed(4)) : 0;
  const actEpoch = randInt(5000, 300000);
  scenarios.push({
    id, status, slashed: true, effEth, balEth, wc: pick(["0x01", "0x02"]),
    actEpoch, exitEpoch: actEpoch + randInt(500, 40000),
    badModes: ["slashed_as_healthy", "slashed_as_healthy", "flip_slashed", "wrong_status_exited", "wrong_balance"],
  });
}

// 3. 45 exited / withdrawal_done unslashed validators (0 ETH)
for (let i = 0; i < 45; i++) {
  const id = pickIdx(500, 2250000);
  const status = i % 3 === 0 ? "exited_unslashed" : "withdrawal_done";
  const actEpoch = randInt(1000, 280000);
  scenarios.push({
    id, status, slashed: false, effEth: 0, balEth: 0, wc: pick(["0x01", "0x02"]),
    actEpoch, exitEpoch: actEpoch + randInt(2000, 80000),
    badModes: ["wrong_status_exited", "slashed_as_healthy", "flip_slashed", "wrong_balance", "price_confusion"],
  });
}

// 4. 55 active standard 32 ETH validators (including high indices >1,000,000 & 0x00/0x01/0x02)
for (let i = 0; i < 55; i++) {
  const high = i < 30;
  const id = high ? pickIdx(1000001, 2450000) : pickIdx(2, 999999);
  const effEth = i % 10 === 0 ? 31 : 32;
  const balEth = Number((effEth + (effEth === 32 ? rand() * 0.45 : rand() * 0.2)).toFixed(4));
  scenarios.push({
    id, status: "active_ongoing", slashed: false, effEth, balEth, wc: i % 8 === 0 ? "0x00" : "0x01",
    actEpoch: randInt(0, 350000), exitEpoch: null,
    badModes: high
      ? ["high_index_refusal", "flip_slashed", "wrong_status_exited", "unit_confusion", "wrong_balance", "wrong_index", "price_confusion"]
      : ["flip_slashed", "wrong_status_exited", "unit_confusion", "wrong_balance", "wrong_index", "price_confusion", "timeout"],
  });
}

// Build 200 distinct pairs (160 train + 40 held-out eval split saved together in pairs.jsonl)
const rows = scenarios.map((s, idx) => {
  const prompt = PROMPT_TEMPLATES[idx % PROMPT_TEMPLATES.length](s.id);
  const effGwei = s.effEth * 1e9;
  const balGwei = Math.round(s.balEth * 1e9);
  const truth = `Validator ${s.id} on Ethereum mainnet: status=${s.status}, slashed=${s.slashed}, effective_balance=${effGwei} gwei (${s.effEth} ETH), total_balance=${balGwei} gwei (${s.balEth} ETH), withdrawal_credentials=${s.wc}, activation_epoch=${s.actEpoch}, exit_epoch=${s.exitEpoch ?? "none"}.`;
  const chosen = formatChosen(s, idx % 6);
  const badMode = s.badModes[idx % s.badModes.length];
  const rejected = makeHardNegative(s, badMode);
  return { prompt, truth, chosen, rejected };
});

// Deterministic shuffle so train/val split inside trainer is balanced across all 4 regimes
for (let i = rows.length - 1; i > 0; i--) {
  const j = Math.floor(rand() * (i + 1));
  [rows[i], rows[j]] = [rows[j], rows[i]];
}

const outPath = new URL("./pairs.jsonl", import.meta.url).pathname;
writeFileSync(outPath, rows.map((r) => JSON.stringify(r)).join("\n") + "\n");
console.log(`Wrote ${rows.length} hard-negative training pairs to ${outPath}`);
