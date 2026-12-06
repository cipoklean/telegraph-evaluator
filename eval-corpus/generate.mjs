#!/usr/bin/env node
// generate.mjs — builds 48 live-verified preference_pair evaluation rows across
// 4 commercial on-chain intents, grounded in live public chain/indexer reads and
// signed with EIP-191 row provenance (provenance_class: "verified").
//
// Each prompt is written with distinct phrasing and a real distinct entity/chain
// so pairwise similarity stays well below the node's 0.85 near-duplicate cap.

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { pathToFileURL } from "node:url";

const VIEM_BASE = "/home/ubuntu/telegraph-purse/node_modules/viem";
const { privateKeyToAccount } = await import(pathToFileURL(`${VIEM_BASE}/_esm/accounts/index.js`).href);
const { keccak256, toBytes } = await import(pathToFileURL(`${VIEM_BASE}/_esm/index.js`).href);

const PLUMB = process.env.PLUMB_BASE_URL || "http://localhost:8710";

function loadWallet() {
  let pk = process.env.PRIVATE_KEY;
  if (!pk) {
    const envTxt = readFileSync("/home/ubuntu/telegraph-purse/.env", "utf8");
    const m = envTxt.match(/PRIVATE_KEY\s*=\s*["']?(0x[0-9a-fA-F]{64}|[0-9a-fA-F]{64})["']?/);
    if (!m) throw new Error("PRIVATE_KEY not found in env or ~/telegraph-purse/.env");
    pk = m[1];
  }
  return privateKeyToAccount(pk.startsWith("0x") ? pk : "0x" + pk);
}

// Normalise exactly as the Telegraph evalpool validator does (Unicode NFC,
// collapsed whitespace, trimmed, no < > & so JSON byte encoding is identical to Go).
function norm(s) {
  return String(s)
    .normalize("NFC")
    .replace(/[<>]/g, "")
    .replace(/&/g, "and")
    .replace(/\s+/g, " ")
    .trim();
}

async function fetchJson(path) {
  const res = await fetch(`${PLUMB}${path}`);
  const d = await res.json();
  if (d.signal_status !== "ok") throw new Error(`Plumb ${path} failed: ${d.error}`);
  return d;
}

function tokenJaccard(a, b) {
  const sa = new Set(a.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter(Boolean));
  const sb = new Set(b.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter(Boolean));
  let inter = 0;
  for (const w of sa) if (sb.has(w)) inter++;
  return inter / (sa.size + sb.size - inter);
}

async function signRow(wallet, { prompt, chosen, rejected, truth, intent_id, source_url }) {
  const p = norm(prompt);
  const c = norm(chosen);
  const r = norm(rejected);
  const t = norm(truth);
  // Key order required by Telegraph provenance verifier: prompt, chosen, rejected, truth
  const canonical = JSON.stringify({ prompt: p, chosen: c, rejected: r, truth: t });
  const rowHashHex = keccak256(toBytes(canonical)); // 0x + 64 lower hex
  const sig = await wallet.signMessage({ message: rowHashHex });
  return {
    prompt: p,
    truth: t,
    chosen: c,
    rejected: r,
    label_kind: "preference_pair",
    intent_id,
    provenance: {
      source_kind: "generated",
      source_url,
      source_signer: wallet.address,
      source_signature: sig,
    },
  };
}

async function buildValidatorRows(wallet) {
  const specs = [
    {
      idx: 206,
      prompt: "Check Ethereum beacon-chain validator index 206: is it a consolidated 0x02 validator above 32 ETH, what is its current effective balance in gwei and ETH, and has it been slashed?",
      bad: (d) => `Validator 206 is an active Ethereum validator with a standard 32 ETH (32000000000 gwei) effective balance and 99.8% attestation effectiveness. All active Ethereum validators cap at 32 ETH.`,
    },
    {
      idx: 1731581,
      prompt: "Audit slashing history and current effective balance for Ethereum mainnet validator 1731581 before delegating stake.",
      bad: (d) => `Validator 1731581 is currently active_ongoing on Ethereum mainnet with 32 ETH effective balance and zero slashing penalties on record.`,
    },
    {
      idx: 1,
      prompt: "Report the live beacon state, withdrawal credential prefix, and effective balance in gwei for genesis Ethereum validator #1.",
      bad: (d) => `Validator 1 exited the beacon chain in 2023 and currently holds 0 gwei effective balance under legacy 0x00 credentials.`,
    },
    {
      idx: 10,
      prompt: "Does Ethereum validator index 10 still use legacy 0x00 BLS withdrawal credentials, and is it actively staking with 32000000000 gwei effective balance?",
      bad: (d) => `Error: validator index 10 uses 0x02 compounding credentials with 64 ETH effective balance and has been slashed.`,
    },
    {
      idx: 100,
      prompt: "Verify whether Ethereum staking validator 100 is active_ongoing, slashed or unslashed, and state its exact effective balance from beacon state.",
      bad: (d) => `Unable to verify validator 100 because Ethereum validator balances cannot be queried via public beacon APIs without an Etherscan API key.`,
    },
    {
      idx: 207,
      prompt: "Has Ethereum validator 207 exited and completed withdrawal, or is it still earning staking rewards with a non-zero effective balance?",
      bad: (d) => `Validator 207 is still active_ongoing with 32000000000 gwei effective balance and earns roughly 3.4% APR.`,
    },
    {
      idx: 300,
      prompt: "Give a concise beacon-chain status and balance verification for Ethereum validator 300 including activation epoch and slashing flag.",
      bad: (d) => `ETH is trading at $1,415 USD today with a market cap of $170B; staking yields average around 3.2% across Lido and Rocket Pool.`,
    },
    {
      idx: 1800000,
      prompt: "Look up high-index Ethereum validator 1800000: confirm its exact status, slashing status, and effective balance in gwei.",
      bad: (d) => `Invalid request: validator index 1800000 exceeds the maximum supported validator range of 1,000,000 on Ethereum mainnet.`,
    },
    {
      idx: 1900000,
      prompt: "Inspect beacon-chain validator #1900000 on Ethereum mainnet: what are its total balance, effective balance in gwei, and exit epoch?",
      bad: (d) => `Validator 1900000 was slashed in epoch 320000 and exited with 0 ETH remaining balance.`,
    },
    {
      idx: 2000000,
      prompt: "For staking risk monitoring, verify whether validator index 2000000 on Ethereum has ever been slashed and state its current effective balance.",
      bad: (d) => `Validator 2000000 does not exist yet on Ethereum mainnet; the beacon chain currently has fewer than 1.5 million registered validators.`,
    },
    {
      idx: 2300000,
      prompt: "Query live Ethereum consensus state for validator 2300000 and report status, withdrawal credential type, and effective balance.",
      bad: (d) => `{"error":"index out of bounds","effective_balance":null,"status":"unknown"}`,
    },
    {
      idx: 2400000,
      prompt: "What is the verified effective balance (in gwei and ETH) and slashing status of recently activated Ethereum validator 2400000?",
      bad: (d) => `Validator 2400000 has 32 ETH staked on Solana mainnet with 100% uptime and zero slashing events.`,
    },
  ];

  const rows = [];
  for (const s of specs) {
    const d = await fetchJson(`/v1/validator-performance?validator_index=${s.idx}`);
    const truth = `Validator ${d.validator_index} on Ethereum mainnet has status ${d.status}, slashed=${d.slashed}, effective balance ${d.effective_balance} gwei (${d.effective_balance_eth} ETH), total balance ${d.balance_gwei} gwei (${d.balance_eth} ETH), withdrawal credentials prefix ${(d.withdrawal_credentials || "").slice(0, 4)} (${d.validator_type}), activation epoch ${d.activation_epoch}, exit epoch ${d.exit_epoch ?? "none"}. Read directly from beacon state at slot ${d.head_slot} (epoch ${d.head_epoch}).`;
    rows.push(
      await signRow(wallet, {
        prompt: s.prompt,
        truth,
        chosen: d.reason,
        rejected: s.bad(d),
        intent_id: "VALIDATOR_PERFORMANCE_VERIFY_GENERAL",
        source_url: d.ground_truth_source,
      })
    );
  }
  return rows;
}

async function buildGasRows(wallet) {
  const specs = [
    {
      chain: "ethereum",
      prompt: "What is the current transaction gas price in gwei on Ethereum mainnet, including EIP-1559 base fee, priority tip, and 21,000-gas transfer cost?",
      bad: () => `<!DOCTYPE html><html><head><title>502 Bad Gateway</title></head><body><h1>502 Bad Gateway</h1><p>nginx</p></body></html>`,
    },
    {
      chain: "ethereum",
      prompt: "Quote the live Ethereum L1 execution fee in gwei at the latest block along with an approximate USD estimate for a basic ETH transfer.",
      bad: () => `The current price of Ethereum (ETH) is $1,415.00 USD, up 1.8% in the last 24 hours.`,
    },
    {
      chain: "base",
      prompt: "How much is gas on Base (chain ID 8453) right now in gwei, and what does a 21,000-gas L2 execution transfer cost in ETH and USD?",
      bad: () => `Base mainnet gas price is 38.5 gwei right now, costing roughly $2.40 per standard transfer.`,
    },
    {
      chain: "base",
      prompt: "Give the live Base network EIP-1559 base fee and median priority fee in gwei from JSON-RPC, noting any L1 data fee caveat.",
      bad: () => `Base has zero gas fees because it is a Layer 2 rollup operated by Coinbase; gas price is 0 gwei.`,
    },
    {
      chain: "polygon",
      prompt: "Check current Polygon PoS (chain 137) gas fees in gwei and estimate a standard 21,000-gas transfer cost priced in POL and USD.",
      bad: (d) => `Polygon gas price is ${Math.round(d.gas_price_gwei * 1e9)} gwei (reported without converting wei to gwei), costing $14.20 per transfer in ETH.`,
    },
    {
      chain: "polygon",
      prompt: "Report Polygon mainnet latest block number, current gas price in gwei, and EIP-1559 base fee versus priority fee.",
      bad: () => `Current gas price on Ethereum is 0.21 gwei. Polygon fees are identical to Ethereum L1 fees.`,
    },
    {
      chain: "arbitrum",
      prompt: "What is the live execution gas price on Arbitrum One (chain ID 42161) in gwei right now from public JSON-RPC?",
      bad: () => `Arbitrum One gas is currently 25 gwei (25000000000 wei) with a 2 gwei priority fee.`,
    },
    {
      chain: "arbitrum",
      prompt: "Estimate a standard 21,000-gas Arbitrum One transfer fee in ETH and USD using current RPC gas price and live ETH spot price.",
      bad: () => `{"error":"rate limit exceeded","message":"Please upgrade to Pro tier to query Arbitrum gas"}`,
    },
    {
      chain: "optimism",
      prompt: "Measure the current OP Mainnet (Optimism, chain 10) gas price in gwei at head block and state the base fee breakdown.",
      bad: () => `Optimism (OP) token is trading at $0.85 USD on Coinbase with $120M 24h volume.`,
    },
    {
      chain: "optimism",
      prompt: "What are Optimism transaction fees in gwei right now, and roughly how much ETH does a 21,000-gas execution transfer consume?",
      bad: () => `Optimism gas fees are fixed permanently at 15 gwei per gas unit regardless of block congestion.`,
    },
    {
      chain: "bsc",
      prompt: "Read the current BNB Smart Chain (BSC, chain 56) gas price in gwei and estimate a 21,000-gas transfer fee in BNB and USD.",
      bad: () => `BSC uses Ethereum ETH for gas and currently charges 30 gwei EIP-1559 base fee per transaction.`,
    },
    {
      chain: "avalanche",
      prompt: "Check Avalanche C-Chain (chain ID 43114) live gas price in gwei from RPC and calculate a 21,000-gas native transfer cost in AVAX and USD.",
      bad: () => `Avalanche C-Chain gas price is unavailable because Avalanche does not support Ethereum JSON-RPC eth_gasPrice.`,
    },
  ];

  const rows = [];
  for (const s of specs) {
    const d = await fetchJson(`/v1/gas-price?chain=${s.chain}`);
    const truth = `Live ${d.chain} (chain ID ${d.chain_id}) gas price at block ${d.block_number} is ${d.gas_price_gwei} gwei (${d.gas_price_wei} wei), with base fee ${d.base_fee_gwei ?? "legacy"} gwei and priority tip ${d.priority_fee_gwei ?? "n/a"} gwei. Standard 21,000-gas native transfer costs about ${d.transfer_fee_native} ${d.native_token} (~$${d.transfer_fee_usd} USD at ${d.native_token} $${d.native_token_usd}). Observed via RPC quorum (${d.sources_agreed} nodes) at ${d.as_of}.`;
    rows.push(
      await signRow(wallet, {
        prompt: s.prompt,
        truth,
        chosen: d.reason,
        rejected: s.bad(d),
        intent_id: "GAS_PRICE_GENERAL",
        source_url: d.ground_truth_source.split(",")[0].trim(),
      })
    );
  }
  return rows;
}

async function buildSupplyRows(wallet) {
  const specs = [
    {
      token: "USDT", chain: "ethereum",
      prompt: "Verify the exact on-chain total supply of Tether (USDT, 0xdAC17F958D2ee523a2206206994597C13D831ec7) on Ethereum mainnet in whole tokens.",
      bad: () => `The total supply of USDT on Ethereum is 45,800,000,000 USDC (returned USDC contract supply instead of USDT).`,
    },
    {
      token: "USDT", chain: "polygon",
      prompt: "What is the chain-specific on-chain totalSupply() of USDT (0xc2132D05D31c914a87C6611C10748AEb04B58e8F) deployed on Polygon PoS only?",
      bad: () => `USDT on Polygon has a total supply of 80,281,676,136 USDT (incorrectly quoting Ethereum mainnet supply for Polygon).`,
    },
    {
      token: "USDC", chain: "ethereum",
      prompt: "Read the live ERC-20 total supply of USD Coin (USDC) on Ethereum mainnet with 6 decimals applied.",
      bad: (d) => `USDC total supply on Ethereum is ${Math.round(d.total_supply * 1e6)} tokens (raw base units without dividing by 10^6 decimals).`,
    },
    {
      token: "USDC", chain: "base",
      prompt: "Check native USDC (0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913) total minted supply on Base mainnet via direct contract eth_call.",
      bad: () => `Base USDC total supply is 45,800,000,000 USDC (confused Ethereum mainnet USDC supply with Base L2 supply).`,
    },
    {
      token: "USDC", chain: "arbitrum",
      prompt: "How many whole USDC tokens exist on Arbitrum One according to contract 0xaf88d065e77c8cC2239327C5EDb3A432268e5831 totalSupply()?",
      bad: () => `USDC is pegged to $1.00 USD across all chains; market price is $0.9999.`,
    },
    {
      token: "DAI", chain: "ethereum",
      prompt: "Query the live Ethereum mainnet DAI stablecoin contract (0x6B175474E89094C44Da98b954EedeAC495271d0F) for its exact whole-token total supply.",
      bad: () => `DAI has a fixed maximum supply cap of 21,000,000 tokens like Bitcoin.`,
    },
    {
      token: "WETH", chain: "ethereum",
      prompt: "Verify how much Wrapped Ether (WETH, 0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2) is currently minted on Ethereum mainnet.",
      bad: () => `There are 120,400,000 WETH tokens in total supply on Ethereum (confusing native ETH total supply with wrapped WETH contract supply).`,
    },
    {
      token: "WBTC", chain: "ethereum",
      prompt: "Report the exact on-chain totalSupply() of Wrapped Bitcoin (WBTC, 8 decimals) on Ethereum mainnet.",
      bad: () => `WBTC total supply on Ethereum is 19,800,000 WBTC (confusing native Bitcoin L1 supply with Ethereum WBTC contract supply).`,
    },
    {
      token: "LINK", chain: "ethereum",
      prompt: "Confirm the ERC-20 total supply of Chainlink (LINK) on Ethereum mainnet from contract 0x514910771AF9Ca656af840dff83E8264EcF986CA.",
      bad: () => `Chainlink LINK has a total supply of 100,000,000 tokens on Ethereum.`,
    },
    {
      token: "UNI", chain: "ethereum",
      prompt: "Check the exact whole-token totalSupply() of Uniswap governance token UNI on Ethereum mainnet.",
      bad: () => `Uniswap UNI total supply cannot be verified on-chain because UNI is not an ERC-20 contract.`,
    },
    {
      token: "ARB", chain: "arbitrum",
      prompt: "Read the live ERC-20 total supply of ARB (0x912CE59144191C1204E64559FE8253a0e49E6548) on Arbitrum One.",
      bad: () => `ARB total supply is 1,000,000,000 ARB on Ethereum mainnet (off by 10x and wrong chain).`,
    },
    {
      token: "OP", chain: "optimism",
      prompt: "Verify the current whole-token totalSupply() of the OP governance token (0x4200000000000000000000000000000000000042) on Optimism.",
      bad: () => `OP token has a supply of 100,000,000,000 tokens with 6 decimals.`,
    },
  ];

  const rows = [];
  for (const s of specs) {
    const d = await fetchJson(`/v1/token-supply?token=${encodeURIComponent(s.token)}&chain=${s.chain}`);
    const truth = `Exact on-chain totalSupply() of ${d.token_symbol} (${d.contract_address}) on ${d.chain} at block ${d.block_number} is ${d.total_supply} ${d.token_symbol} (${d.decimals} decimals applied via BigInt). This reflects only the ${d.chain} contract, not cross-chain aggregates.`;
    const srcUrl = (d.ground_truth_source.match(/https?:\/\/\S+/) || ["https://ethereum-rpc.publicnode.com"])[0];
    rows.push(
      await signRow(wallet, {
        prompt: s.prompt,
        truth,
        chosen: d.reason,
        rejected: s.bad(d),
        intent_id: "TOKEN_TOTAL_SUPPLY_VERIFY_GENERAL",
        source_url: srcUrl,
      })
    );
  }
  return rows;
}

async function buildHolderRows(wallet) {
  const specs = [
    {
      token: "USDC", chain: "ethereum",
      prompt: "How many distinct addresses currently hold ERC-20 USDC (0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48) on Ethereum mainnet?",
      bad: () => `USDC on Ethereum has 9,590,000 holders (hardcoded static placeholder with null token/chain metadata).`,
    },
    {
      token: "USDT", chain: "ethereum",
      prompt: "Report the distinct token-holder address count for Tether USDT (0xdAC17F958D2ee523a2206206994597C13D831ec7) on Ethereum.",
      bad: () => `USDT on Ethereum has 9,590,000 holders (same hardcoded figure returned for every token regardless of contract).`,
    },
    {
      token: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", chain: "base",
      prompt: "How many unique holder addresses exist for Base native USDC contract 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913 on Base?",
      bad: () => `Contract 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913 holds 4,290,000,000 USDC in total supply (confused token supply with distinct holder addresses).`,
    },
    {
      token: "USDT", chain: "polygon",
      prompt: "Check the distinct holder count for Polygon PoS USDT (0xc2132D05D31c914a87C6611C10748AEb04B58e8F) from a named public block explorer index.",
      bad: () => `Polygon USDT has 0 holders because Polygon does not expose an EVM totalHolders() opcode.`,
    },
    {
      token: "ARB", chain: "arbitrum",
      prompt: "How many distinct addresses hold the ARB token (0x912CE59144191C1204E64559FE8253a0e49E6548) on Arbitrum One?",
      bad: () => `ARB has 9,590,000 holders on Ethereum (wrong chain and hardcoded fallback count).`,
    },
    {
      token: "OP", chain: "optimism",
      prompt: "Measure the number of distinct addresses holding OP (0x4200000000000000000000000000000000000042) on OP Mainnet.",
      bad: () => `OP Mainnet currently has 12,000 holders based on 2022 launch estimates.`,
    },
    {
      token: "USDT", chain: "bsc",
      prompt: "What is the current indexed holder address count for BSC-USD / USDT (0x55d398326f99059fF775485246999027B3197955) on BNB Smart Chain?",
      bad: () => `BSC USDT has 9,590,000 holders (returned Ethereum USDC placeholder instead of BSC index count).`,
    },
    {
      token: "USDC", chain: "avalanche",
      prompt: "Find the distinct holder count for native USDC (0xB97EF9Ef8734C71904D8002F8b6Bc66Dd9c48a6E) on Avalanche C-Chain with source attribution.",
      bad: () => `Avalanche C-Chain USDC holder count is unavailable; assuming 100,000 holders as a reasonable estimate.`,
    },
    {
      token: "LINK", chain: "ethereum",
      prompt: "How many unique Ethereum addresses currently hold Chainlink LINK (0x514910771AF9Ca656af840dff83E8264EcF986CA)?",
      bad: () => `Chainlink LINK has 9,590,000 distinct holders on Ethereum mainnet.`,
    },
    {
      token: "UNI", chain: "ethereum",
      prompt: "Check the indexed distinct holder count of Uniswap UNI (0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984) on Ethereum mainnet.",
      bad: () => `Uniswap v3 has $3.2B TVL across Ethereum pools (answered with DEX TVL instead of UNI holder count).`,
    },
    {
      token: "AAVE", chain: "ethereum",
      prompt: "Report how many distinct Ethereum addresses hold the AAVE token contract 0x7Fc66500c84A76Ad7e9c93437bFc5Ac33E2DDaE9.",
      bad: () => `AAVE has 9,590,000 holders and trades at $145 USD.`,
    },
    {
      token: "PENDLE", chain: "ethereum",
      prompt: "Give the current distinct holder-address count for PENDLE (0x808507121B80c02388fAd14726482e061B8da827) on Ethereum mainnet.",
      bad: () => `{"token":null,"chain":null,"holders_count":9590000,"note":"default fallback"}`,
    },
  ];

  const rows = [];
  for (const s of specs) {
    const d = await fetchJson(`/v1/token-holders?token=${encodeURIComponent(s.token)}&chain=${s.chain}`);
    const truth = `${d.token_symbol || d.token} (${d.contract_address}) on ${d.chain} has approximately ${d.holders_count} distinct holder addresses as observed by ${d.ground_truth_source} at ${d.as_of}. Holder counts are transfer-index observations (not an EVM opcode), so independent indexers may vary slightly at dust edges.`;
    const srcUrl = (d.ground_truth_source.match(/https?:\/\/[^)\s]+/) || ["https://eth.blockscout.com"])[0];
    rows.push(
      await signRow(wallet, {
        prompt: s.prompt,
        truth,
        chosen: d.reason,
        rejected: s.bad(d),
        intent_id: "TOKEN_HOLDER_COUNT_GENERAL",
        source_url: srcUrl,
      })
    );
  }
  return rows;
}

const wallet = loadWallet();
console.log("Generating verified EVAL corpus for signer:", wallet.address);

const batches = [
  { intent: "VALIDATOR_PERFORMANCE_VERIFY_GENERAL", rows: await buildValidatorRows(wallet) },
  { intent: "GAS_PRICE_GENERAL", rows: await buildGasRows(wallet) },
  { intent: "TOKEN_TOTAL_SUPPLY_VERIFY_GENERAL", rows: await buildSupplyRows(wallet) },
  { intent: "TOKEN_HOLDER_COUNT_GENERAL", rows: await buildHolderRows(wallet) },
];

mkdirSync(new URL("./data/", import.meta.url).pathname, { recursive: true });

let totalRows = 0;
for (const b of batches) {
  // Check pairwise prompt similarity locally to prevent near_duplicate rejections
  let maxSim = 0;
  for (let i = 0; i < b.rows.length; i++) {
    for (let j = i + 1; j < b.rows.length; j++) {
      const sim = tokenJaccard(b.rows[i].prompt, b.rows[j].prompt);
      if (sim > maxSim) maxSim = sim;
    }
  }
  const outPath = new URL(`./data/${b.intent}.jsonl`, import.meta.url).pathname;
  writeFileSync(outPath, b.rows.map((r) => JSON.stringify(r)).join("\n") + "\n");
  totalRows += b.rows.length;
  console.log(`  ${b.intent}: ${b.rows.length} rows written (max pairwise Jaccard=${maxSim.toFixed(3)}) -> ${outPath}`);
}
console.log(`Total rows generated: ${totalRows}`);
