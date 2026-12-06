#!/usr/bin/env node
// submit-eval.mjs — submits all admitted/eligible EVAL rows on 0x51b0...4655 to
// Anjoman's signed Hackathon S2 API (https://backend.telegraphprotocol.com),
// skipping any already-submitted rows (checked via Action: list) and respecting
// the 30 req/min rate limit (2.3s delay between requests).

import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const VIEM_BASE = "/home/ubuntu/telegraph-purse/node_modules/viem";
const { privateKeyToAccount } = await import(pathToFileURL(`${VIEM_BASE}/_esm/accounts/index.js`).href);

const NODE = "https://devnode.telegraphprotocol.com";
const API = "https://backend.telegraphprotocol.com";
const ACCOUNT = "0x51b0228bd9B8BF78CEDB11Cb485BA9F80cCf4655";

const INTENT_META = {
  VALIDATOR_PERFORMANCE_VERIFY_GENERAL: {
    name: "Beacon-Chain Validator Verification Eval Row (0x02/Slashed/High-Index)",
    summary: "Live Ethereum beacon-chain ground-truth preference pair testing exact effective_balance (gwei/ETH), slashing status, and 0x02 consolidated validator handling.",
    missions: ["web3-defi", "institutional-markets"],
  },
  GAS_PRICE_GENERAL: {
    name: "Multi-Chain Direct-RPC Gas Price Eval Row",
    summary: "Live multi-RPC gas price preference pair across 7 EVM chains testing exact gwei/wei, EIP-1559 breakdown, and native-token transfer cost vs HTML/wrong-unit failures.",
    missions: ["web3-defi", "personal-agent"],
  },
  TOKEN_TOTAL_SUPPLY_VERIFY_GENERAL: {
    name: "Chain-Isolated ERC-20 Total Supply Eval Row",
    summary: "Live direct eth_call totalSupply() preference pair with exact BigInt decimal scaling testing per-chain contract isolation vs cross-chain/wrong-token errors.",
    missions: ["web3-defi", "asset-management"],
  },
  TOKEN_HOLDER_COUNT_GENERAL: {
    name: "Multi-Chain Token Holder Count Eval Row",
    summary: "Live source-attributed token holder count preference pair (Blockscout + GeckoTerminal) testing contract-specific counts vs hardcoded/null-chain failures.",
    missions: ["web3-defi", "asset-management"],
  },
  WALLET_BALANCE_CHECK_GENERAL: {
    name: "Direct-RPC Native Wallet Balance Eval Row",
    summary: "Live direct eth_getBalance preference pair across 6 EVM chains verifying exact whole-token balances vs wei/zero/token-price errors.",
    missions: ["web3-defi", "asset-management"],
  },
  TVL_LOOKUP_GENERAL: {
    name: "Live DefiLlama Protocol & Chain TVL Eval Row",
    summary: "Live DefiLlama TVL preference pair across major DeFi protocols and chains testing real USD TVL vs stale or token-price answers.",
    missions: ["web3-defi", "asset-management"],
  },
  ONCHAIN_TX_LOOKUP_GENERAL: {
    name: "Multi-Chain Finalized TX Receipt Eval Row",
    summary: "Live JSON-RPC transaction and receipt preference pair across 6 EVM chains verifying exact block, status, sender, recipient, and gasUsed.",
    missions: ["web3-defi", "institutional-markets"],
  },
  LIQUIDITY_DEPTH_VERIFY_GENERAL: {
    name: "Multi-Chain DEX Pool Liquidity Depth Eval Row",
    summary: "Live GeckoTerminal DEX pool reserve USD preference pair across 6 EVM chains contrasting exact pool liquidity vs wrong-chain/zero failures (#207).",
    missions: ["web3-defi", "exchange"],
  },
};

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

// 1. Fetch already-submitted itemKeys via Action: list
const listMsg = ["Telegraph Hackathon S2", "Action: list", `Issued: ${new Date().toISOString()}`].join("\n");
const listSig = await wallet.signMessage({ message: listMsg });
const listRes = await fetch(`${API}/hackathon/signed/submissions/list`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ message: listMsg, signature: listSig }),
});
const existing = await listRes.json();
const alreadySubmitted = new Set((Array.isArray(existing) ? existing : []).map((x) => x.itemKey));
console.log(`Already submitted on Anjoman: ${alreadySubmitted.size}`);

// 2. Fetch live admitted/eligible rows from devnode
const mineRes = await fetch(`${NODE}/api/evalpool/submissions/mine?submitter=${wallet.address}&limit=200`);
const mine = await mineRes.json();
const pending = (mine.rows || []).filter(
  (r) => (r.status === "eligible" || r.status === "admitted") && !alreadySubmitted.has(r.row_hash)
);
console.log(`New rows to submit: ${pending.length}`);

let ok = 0, dup = 0, failed = 0;
for (let i = 0; i < pending.length; i++) {
  const r = pending[i];
  const meta = INTENT_META[r.intent_id] || {
    name: `${r.intent_id} Eval Row`,
    summary: `Live-verified evaluation pair for ${r.intent_id}.`,
    missions: ["web3-defi"],
  };
  const message = [
    "Telegraph Hackathon S2",
    "Action: submit",
    "Track: EVAL",
    `Item: ${r.row_hash}`,
    `Account: ${ACCOUNT}`,
    `Issued: ${new Date().toISOString()}`,
  ].join("\n");
  const signature = await wallet.signMessage({ message });

  const res = await fetch(`${API}/hackathon/signed/eval-submissions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      message,
      signature,
      contactName: "Cipoklean",
      contactEmail: "aghaziedavid@gmail.com",
      discordUsername: "cipoklean",
      projectName: `${meta.name} [${r.row_hash.slice(0, 8)}]`,
      githubUrl: "https://github.com/cipoklean/telegraph-evaluator",
      missions: meta.missions,
      publicSummary: meta.summary,
      evidence: `Live ground-truth preference_pair row (${r.status}, ${r.provenance_class}) in devnode evalpool for ${r.intent_id}; reproducible generator and signed JSONL corpus at https://github.com/cipoklean/telegraph-evaluator/tree/main/eval-corpus.`,
    }),
  });
  const txt = await res.text();
  if (res.status === 200 || res.status === 201) {
    ok++;
    const saved = JSON.parse(txt);
    console.log(`[${i + 1}/${pending.length}] 201 ${r.intent_id} ${r.row_hash.slice(0, 10)} -> id=${saved.id}`);
  } else if (res.status === 409) {
    dup++;
    console.log(`[${i + 1}/${pending.length}] 409 already submitted ${r.row_hash.slice(0, 10)}`);
  } else {
    failed++;
    console.log(`[${i + 1}/${pending.length}] HTTP ${res.status} ${r.intent_id} ${r.row_hash.slice(0, 10)}: ${txt}`);
    if (i === 0 && (res.status === 400 || res.status === 403)) {
      console.log("Stopping on first-row error to inspect.");
      process.exit(1);
    }
    if (res.status === 429) {
      await new Promise((res2) => setTimeout(res2, 10000));
      i--; // retry after backoff
      failed--;
      continue;
    }
  }
  if (i + 1 < pending.length) await new Promise((res2) => setTimeout(res2, 2300));
}

console.log(`\nSummary: submitted=${ok}, already=${dup}, failed=${failed}`);
process.exit(failed > 0 ? 1 : 0);
