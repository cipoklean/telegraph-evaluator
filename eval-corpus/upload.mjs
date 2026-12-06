#!/usr/bin/env node
// upload.mjs — signs and uploads generated .jsonl eval-corpus files to Telegraph
// devnode (/api/evalpool/submissions) from 0x51b0...4655, then reads back live
// per-row statuses & provenance_class via /api/evalpool/submissions/mine.

import { readFileSync, readdirSync } from "node:fs";
import { createHash, randomBytes } from "node:crypto";
import { pathToFileURL } from "node:url";

const VIEM_BASE = "/home/ubuntu/telegraph-purse/node_modules/viem";
const { privateKeyToAccount } = await import(pathToFileURL(`${VIEM_BASE}/_esm/accounts/index.js`).href);

const NODE = process.env.TELEGRAPH_NODE || "https://devnode.telegraphprotocol.com";
const CHAIN_ID = "11155111";

function loadWallet() {
  let pk = process.env.PRIVATE_KEY;
  if (!pk) {
    const envTxt = readFileSync("/home/ubuntu/telegraph-purse/.env", "utf8");
    const m = envTxt.match(/PRIVATE_KEY\s*=\s*["']?(0x[0-9a-fA-F]{64}|[0-9a-fA-F]{64})["']?/);
    if (!m) throw new Error("PRIVATE_KEY not found");
    pk = m[1];
  }
  return privateKeyToAccount(pk.startsWith("0x") ? pk : "0x" + pk);
}

const wallet = loadWallet();
const dataDir = new URL("./data/", import.meta.url).pathname;
const filterArgs = process.argv.slice(2);
const files = readdirSync(dataDir)
  .filter((f) => f.endsWith(".jsonl") && (filterArgs.length === 0 || filterArgs.some((a) => f.includes(a))))
  .sort();

console.log(`Uploading ${files.length} JSONL corpus files as ${wallet.address}...`);

for (const file of files) {
  const intent = file.replace(/\.jsonl$/, "");
  const bodyBuf = readFileSync(`${dataDir}/${file}`);
  const bodySha = createHash("sha256").update(bodyBuf).digest("hex");
  const nonce = randomBytes(16).toString("hex");
  const msg = [
    "Telegraph eval-pool submission v1",
    `intent_id: ${intent}`,
    `body_sha256: ${bodySha}`,
    `nonce: ${nonce}`,
    `chain_id: ${CHAIN_ID}`,
  ].join("\n");
  const sig = await wallet.signMessage({ message: msg });

  const res = await fetch(`${NODE}/api/evalpool/submissions?intent_id=${encodeURIComponent(intent)}&submitter=${wallet.address}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-ndjson",
      "X-Evalpool-Signature": sig,
      "X-Evalpool-Nonce": nonce,
    },
    body: bodyBuf,
  });
  const text = await res.text();
  console.log(`\n=== ${intent} (HTTP ${res.status}) ===`);
  console.log(text);
}

// Read back live rows from devnode
console.log("\n=== Live readback from /api/evalpool/submissions/mine ===");
const mineRes = await fetch(`${NODE}/api/evalpool/submissions/mine?submitter=${wallet.address}&limit=200`);
const mine = await mineRes.json();
const counts = {};
for (const r of mine.rows || []) {
  const k = `${r.intent_id} | ${r.status} | ${r.provenance_class}${r.reason_code ? " (" + r.reason_code + ")" : ""}`;
  counts[k] = (counts[k] || 0) + 1;
}
console.log("Total rows on wallet:", mine.count);
for (const [k, v] of Object.entries(counts).sort()) {
  console.log(`  ${String(v).padStart(3)}x  ${k}`);
}
