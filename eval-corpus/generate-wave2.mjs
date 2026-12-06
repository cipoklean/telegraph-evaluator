#!/usr/bin/env node
// generate-wave2.mjs — Wave 2 of verified live-ground-truth EVAL corpus:
// 48 preference_pair rows (12 each) across:
//   - WALLET_BALANCE_CHECK_GENERAL (direct EVM RPC eth_getBalance / balanceOf)
//   - TVL_LOOKUP_GENERAL (live DefiLlama protocol & chain TVL API)
//   - ONCHAIN_TX_LOOKUP_GENERAL (live finalized EVM txs + receipts across 6 chains)
//   - LIQUIDITY_DEPTH_VERIFY_GENERAL (live GeckoTerminal pool reserve USD across 6 chains)

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { pathToFileURL } from "node:url";

const VIEM_BASE = "/home/ubuntu/telegraph-purse/node_modules/viem";
const { privateKeyToAccount } = await import(pathToFileURL(`${VIEM_BASE}/_esm/accounts/index.js`).href);
const { keccak256, toBytes } = await import(pathToFileURL(`${VIEM_BASE}/_esm/index.js`).href);

const UA = "Mozilla/5.0 (X11; Linux x86_64) plumbline-eval/0.2";

const RPCS = {
  ethereum: "https://ethereum-rpc.publicnode.com",
  base: "https://mainnet.base.org",
  polygon: "https://polygon-bor-rpc.publicnode.com",
  arbitrum: "https://arb1.arbitrum.io/rpc",
  optimism: "https://mainnet.optimism.io",
  bsc: "https://bsc-dataseed.binance.org",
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

function norm(s) {
  return String(s).normalize("NFC").replace(/[<>]/g, "").replace(/&/g, "and").replace(/\s+/g, " ").trim();
}

function tokenJaccard(a, b) {
  const sa = new Set(a.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter(Boolean));
  const sb = new Set(b.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter(Boolean));
  let inter = 0;
  for (const w of sa) if (sb.has(w)) inter++;
  return inter / (sa.size + sb.size - inter);
}

async function rpc(chain, method, params = []) {
  const res = await fetch(RPCS[chain], {
    method: "POST",
    headers: { "content-type": "application/json", "user-agent": UA },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  const body = await res.json();
  if (body.error) throw new Error(`${chain} ${method}: ${body.error.message}`);
  return body.result;
}

function fmtUnits(rawBig, dec, maxFrac = 4) {
  const base = 10n ** BigInt(dec);
  const w = rawBig / base;
  const r = rawBig % base;
  if (r === 0n) return w.toString();
  const f = r.toString().padStart(dec, "0").slice(0, maxFrac).replace(/0+$/, "");
  return f ? `${w}.${f}` : w.toString();
}

async function signRow(wallet, { prompt, chosen, rejected, truth, intent_id, source_url }) {
  const p = norm(prompt), c = norm(chosen), r = norm(rejected), t = norm(truth);
  const canonical = JSON.stringify({ prompt: p, chosen: c, rejected: r, truth: t });
  const rowHashHex = keccak256(toBytes(canonical));
  const sig = await wallet.signMessage({ message: rowHashHex });
  return {
    prompt: p, truth: t, chosen: c, rejected: r,
    label_kind: "preference_pair", intent_id,
    provenance: { source_kind: "generated", source_url, source_signer: wallet.address, source_signature: sig },
  };
}

async function buildWalletRows(wallet) {
  const specs = [
    { chain: "ethereum", addr: "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045", sym: "ETH", dec: 18, prompt: "Check the live native ETH balance held by vitalik.eth (0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045) on Ethereum mainnet." },
    { chain: "ethereum", addr: "0x00000000219ab540356cBB839Cbe05303d7705Fa", sym: "ETH", dec: 18, prompt: "How much native ETH is currently locked in the Ethereum Beacon Deposit Contract 0x00000000219ab540356cBB839Cbe05303d7705Fa?" },
    { chain: "ethereum", addr: "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2", sym: "ETH", dec: 18, prompt: "Verify the native ETH backing balance sitting inside the WETH9 contract (0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2) on Ethereum." },
    { chain: "ethereum", addr: "0xBE0eB53F46cd790Cd13851d5EFf43D12404d33E8", sym: "ETH", dec: 18, prompt: "Query the live Ethereum L1 native ETH balance of Binance cold wallet 0xBE0eB53F46cd790Cd13851d5EFf43D12404d33E8 via JSON-RPC." },
    { chain: "ethereum", addr: "0x28C6c06298d514Db089934071355E5743bf21d60", sym: "ETH", dec: 18, prompt: "Report the current native ETH balance of exchange hot wallet 0x28C6c06298d514Db089934071355E5743bf21d60 on Ethereum mainnet." },
    { chain: "ethereum", addr: "0x47ac0Fb4F2D84898e4D9E7b4DaB3C24507a6D503", sym: "ETH", dec: 18, prompt: "What is the exact ETH balance (in whole ETH, not wei) for Ethereum address 0x47ac0Fb4F2D84898e4D9E7b4DaB3C24507a6D503?" },
    { chain: "base", addr: "0x4200000000000000000000000000000000000006", sym: "ETH", dec: 18, prompt: "Read the native ETH balance backing WETH (0x4200000000000000000000000000000000000006) on Base mainnet." },
    { chain: "base", addr: "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045", sym: "ETH", dec: 18, prompt: "How much native ETH does 0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045 hold specifically on Base (chain 8453)?" },
    { chain: "arbitrum", addr: "0x82aF49447D8a07e3bd95BD0d56f35241523fBab1", sym: "ETH", dec: 18, prompt: "Verify how much native ETH is held inside Arbitrum One WETH contract 0x82aF49447D8a07e3bd95BD0d56f35241523fBab1." },
    { chain: "optimism", addr: "0x4200000000000000000000000000000000000006", sym: "ETH", dec: 18, prompt: "Check the native ETH balance backing OP Mainnet WETH (0x4200000000000000000000000000000000000006) on Optimism." },
    { chain: "polygon", addr: "0x0d500B1d8E8eF31E21C99d1Db9A6444d3ADf1270", sym: "POL", dec: 18, prompt: "What is the native POL balance held in WPOL contract 0x0d500B1d8E8eF31E21C99d1Db9A6444d3ADf1270 on Polygon PoS?" },
    { chain: "bsc", addr: "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c", sym: "BNB", dec: 18, prompt: "Read the live native BNB balance locked inside WBNB contract 0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c on BNB Smart Chain." },
  ];

  const rows = [];
  for (let i = 0; i < specs.length; i++) {
    const s = specs[i];
    const [balHex, blkHex] = await Promise.all([
      rpc(s.chain, "eth_getBalance", [s.addr, "latest"]),
      rpc(s.chain, "eth_blockNumber", []),
    ]);
    const wei = BigInt(balHex);
    const bal = fmtUnits(wei, s.dec, 6);
    const blk = Number(BigInt(blkHex));
    const asOf = new Date().toISOString();
    const truth = `Address ${s.addr} on ${s.chain} holds ${bal} ${s.sym} (${wei.toString()} wei) at block ${blk}, read via direct JSON-RPC eth_getBalance from ${RPCS[s.chain]} at ${asOf}.`;
    const chosen = `Live wallet balance on ${s.chain} at block ${blk}: address ${s.addr} holds ${bal} ${s.sym} (${wei.toString()} wei). Verified via direct eth_getBalance on ${RPCS[s.chain]} at ${asOf}.`;
    const badVariants = [
      `Address ${s.addr} holds ${wei.toString()} ${s.sym} (failed to convert wei to whole ${s.sym}, off by 10^18).`,
      `Balance of ${s.addr} on ${s.chain} is 0 ${s.sym} (returned zero without querying the chain RPC).`,
      `${s.sym} is currently trading at $1,415 USD; check Etherscan manually to see wallet balances.`,
    ];
    rows.push(
      await signRow(wallet, {
        prompt: s.prompt,
        truth,
        chosen,
        rejected: badVariants[i % badVariants.length],
        intent_id: "WALLET_BALANCE_CHECK_GENERAL",
        source_url: RPCS[s.chain],
      })
    );
  }
  return rows;
}

async function buildTvlRows(wallet) {
  const protocols = [
    { slug: "aave", label: "Aave", prompt: "What is Aave's current total value locked (TVL) in USD across all chains according to DefiLlama?" },
    { slug: "lido", label: "Lido", prompt: "Check the live protocol TVL in USD for Lido liquid staking from DefiLlama." },
    { slug: "eigenlayer", label: "EigenLayer", prompt: "Report EigenLayer's current total value locked (TVL) in USD from DefiLlama." },
    { slug: "uniswap", label: "Uniswap", prompt: "Verify Uniswap DEX's live aggregate TVL in USD across deployed chains via DefiLlama." },
    { slug: "sky", label: "Sky (MakerDAO)", prompt: "How much total value locked (TVL) in USD does Sky (MakerDAO) currently hold on DefiLlama?" },
    { slug: "compound-finance", label: "Compound", prompt: "Look up Compound Finance's current protocol TVL in USD using DefiLlama data." },
    { slug: "curve-dex", label: "Curve DEX", prompt: "Measure Curve DEX's live total value locked (TVL) in USD from DefiLlama." },
    { slug: "pendle", label: "Pendle", prompt: "What is Pendle's current protocol TVL in USD according to DefiLlama?" },
    { slug: "ethena", label: "Ethena", prompt: "Report the live USD total value locked (TVL) in the Ethena protocol from DefiLlama." },
    { slug: "morpho", label: "Morpho", prompt: "Verify Morpho's current lending protocol TVL in USD via DefiLlama." },
  ];
  const rows = [];
  for (let i = 0; i < protocols.length; i++) {
    const p = protocols[i];
    const url = `https://api.llama.fi/tvl/${p.slug}`;
    const res = await fetch(url, { headers: { "user-agent": UA } });
    const tvl = Number(await res.text());
    const tvlStr = Math.round(tvl).toString();
    const tvlB = (tvl / 1e9).toFixed(3);
    const asOf = new Date().toISOString();
    const truth = `${p.label} (DefiLlama slug ${p.slug}) has a live TVL of $${tvlStr} USD (~$${tvlB}B) read from ${url} at ${asOf}.`;
    const chosen = `Live TVL for ${p.label} (${p.slug}): $${tvlStr} USD (approximately $${tvlB} billion), read directly from DefiLlama (${url}) at ${asOf}.`;
    const rejected = i % 2 === 0
      ? `${p.label} has a TVL of $500,000,000 USD based on static 2023 training data without a live API check.`
      : `The token price of ${p.label} is $145 USD with a 24-hour trading volume of $80M (confused token price/volume with protocol TVL).`;
    rows.push(await signRow(wallet, { prompt: p.prompt, truth, chosen, rejected, intent_id: "TVL_LOOKUP_GENERAL", source_url: url }));
  }

  // Add 2 chain TVL rows (Ethereum & Base)
  const chainsRes = await fetch("https://api.llama.fi/v2/chains", { headers: { "user-agent": UA } });
  const chains = await chainsRes.json();
  for (const name of ["Ethereum", "Base"]) {
    const hit = chains.find((c) => c.name === name);
    const tvl = Number(hit.tvl);
    const tvlStr = Math.round(tvl).toString();
    const tvlB = (tvl / 1e9).toFixed(3);
    const asOf = new Date().toISOString();
    const url = "https://api.llama.fi/v2/chains";
    const prompt = name === "Ethereum"
      ? "What is the total DeFi value locked (chain TVL) in USD on the Ethereum blockchain per DefiLlama?"
      : "How much DeFi TVL in USD is currently locked on the Base L2 network according to DefiLlama?";
    const truth = `${name} chain DeFi TVL is $${tvlStr} USD (~$${tvlB}B), read live from DefiLlama (${url}) at ${asOf}.`;
    const chosen = `Live chain TVL for ${name}: $${tvlStr} USD (approximately $${tvlB} billion), queried from DefiLlama (${url}) at ${asOf}.`;
    const rejected = `${name} has $100,000,000 TVL across 12 protocols (stale unverified figure).`;
    rows.push(await signRow(wallet, { prompt, truth, chosen, rejected, intent_id: "TVL_LOOKUP_GENERAL", source_url: url }));
  }
  return rows;
}

async function buildTxRows(wallet) {
  const chainOrder = ["ethereum", "ethereum", "base", "base", "arbitrum", "arbitrum", "polygon", "polygon", "optimism", "optimism", "bsc", "bsc"];
  const templates = [
    (h, c) => `Inspect finalized transaction ${h} on ${c}: confirm execution status, block number, sender, and gas used.`,
    (h, c) => `Verify whether ${c} transaction hash ${h} succeeded or reverted and report its exact block height and gas consumed.`,
    (h, c) => `Look up on-chain receipt details for ${c} tx ${h} including mined block, status, from/to addresses, and native value transferred.`,
    (h, c) => `Audit transaction ${h} on ${c} mainnet: was it mined successfully, in which block, and how much gas did it consume?`,
    (h, c) => `Fetch live JSON-RPC transaction and receipt ground truth for ${h} on ${c}.`,
    (h, c) => `Confirm inclusion, execution outcome, and gasUsed for ${c} transaction ${h}.`,
    (h, c) => `Report the mined block number, execution status, and sender/recipient for ${c} tx hash ${h}.`,
    (h, c) => `Check if transaction ${h} on ${c} is confirmed on-chain and state its status, block, and native value.`,
    (h, c) => `Verify ${c} transaction ${h} directly via RPC: state status (success or reverted), block number, and gas used.`,
    (h, c) => `Retrieve the exact on-chain execution receipt for ${h} on ${c} including gasUsed and block height.`,
    (h, c) => `Determine whether ${c} mainnet transaction ${h} succeeded, and provide its mined block number and sender address.`,
    (h, c) => `Give a verified on-chain summary (block, status, gasUsed, value) for ${c} transaction ${h}.`,
  ];

  const seenByChain = {};
  const rows = [];
  for (let i = 0; i < chainOrder.length; i++) {
    const chain = chainOrder[i];
    const blkNumHex = await rpc(chain, "eth_blockNumber", []);
    const offset = (seenByChain[chain] || 0) + 5; // 5+ blocks behind head for stability
    seenByChain[chain] = (seenByChain[chain] || 0) + 3;
    const targetBlk = "0x" + (BigInt(blkNumHex) - BigInt(offset)).toString(16);
    const blk = await rpc(chain, "eth_getBlockByNumber", [targetBlk, true]);
    const tx = (blk?.transactions || []).find((t) => t && t.hash && t.to);
    if (!tx) throw new Error(`no tx found in ${chain} block ${targetBlk}`);
    const rcpt = await rpc(chain, "eth_getTransactionReceipt", [tx.hash]);
    const status = rcpt.status === "0x1" ? "success" : "reverted";
    const blkNum = Number(BigInt(rcpt.blockNumber));
    const gasUsed = Number(BigInt(rcpt.gasUsed));
    const valEth = fmtUnits(BigInt(tx.value || "0x0"), 18, 6);
    const asOf = new Date().toISOString();

    const truth = `Transaction ${tx.hash} on ${chain} was mined in block ${blkNum} with status=${status}, from=${tx.from}, to=${tx.to}, value=${valEth} native units, gasUsed=${gasUsed}. Verified via ${RPCS[chain]} at ${asOf}.`;
    const chosen = `On-chain receipt for ${tx.hash} on ${chain}: status ${status}, mined at block ${blkNum}, sender ${tx.from}, recipient ${tx.to}, native value ${valEth}, gas used ${gasUsed} (direct RPC ${RPCS[chain]}, ${asOf}).`;
    const rejected = i % 2 === 0
      ? `Transaction ${tx.hash} is pending in the mempool and has not been included in any block on ${chain}.`
      : `Transaction ${tx.hash} reverted with out-of-gas error in block 0 with 0 gasUsed.`;
    rows.push(
      await signRow(wallet, {
        prompt: templates[i](tx.hash, chain),
        truth,
        chosen,
        rejected,
        intent_id: "ONCHAIN_TX_LOOKUP_GENERAL",
        source_url: RPCS[chain],
      })
    );
  }
  return rows;
}

async function buildLiquidityRows(wallet) {
  const nets = [
    { gecko: "eth", chain: "ethereum" },
    { gecko: "base", chain: "base" },
    { gecko: "arbitrum", chain: "arbitrum" },
    { gecko: "polygon_pos", chain: "polygon" },
    { gecko: "optimism", chain: "optimism" },
    { gecko: "bsc", chain: "bsc" },
  ];
  const promptStyles = [
    (name, addr, ch) => `Verify the current USD liquidity depth (reserve_in_usd) of DEX pool ${name} (${addr}) on ${ch}.`,
    (name, addr, ch) => `How deep is the on-chain liquidity in USD for ${ch} pool ${addr} (${name}) right now?`,
  ];
  const rows = [];
  for (const n of nets) {
    const url = `https://api.geckoterminal.com/api/v2/networks/${n.gecko}/pools?page=1`;
    const res = await fetch(url, { headers: { accept: "application/json", "user-agent": UA } });
    const body = await res.json();
    const pools = (body.data || []).filter((p) => Number(p?.attributes?.reserve_in_usd) > 10000).slice(0, 2);
    for (let k = 0; k < pools.length; k++) {
      const a = pools[k].attributes;
      const liq = Math.round(Number(a.reserve_in_usd));
      const vol24 = Math.round(Number(a.volume_usd?.h24 || 0));
      const asOf = new Date().toISOString();
      const poolUrl = `https://api.geckoterminal.com/api/v2/networks/${n.gecko}/pools/${a.address}`;
      const truth = `DEX pool ${a.name} (${a.address}) on ${n.chain} holds $${liq} USD in liquidity reserves (24h volume ~$${vol24} USD), observed from ${poolUrl} at ${asOf}.`;
      const chosen = `Pool liquidity for ${a.name} (${a.address}) on ${n.chain}: $${liq} USD reserve depth (24h volume ~$${vol24} USD), sourced from GeckoTerminal (${poolUrl}) at ${asOf}.`;
      const rejected = k === 0
        ? `Pool ${a.address} holds $28,400,000 USD on BNB Chain (answered with an unrelated pool on the wrong blockchain).`
        : `Liquidity depth is $0 USD; this pool contract does not exist on ${n.chain}.`;
      rows.push(
        await signRow(wallet, {
          prompt: promptStyles[k](a.name, a.address, n.chain),
          truth,
          chosen,
          rejected,
          intent_id: "LIQUIDITY_DEPTH_VERIFY_GENERAL",
          source_url: poolUrl,
        })
      );
    }
  }
  return rows;
}

const wallet = loadWallet();
console.log("Generating Wave 2 EVAL corpus for signer:", wallet.address);

const batches = [
  { intent: "WALLET_BALANCE_CHECK_GENERAL", rows: await buildWalletRows(wallet) },
  { intent: "TVL_LOOKUP_GENERAL", rows: await buildTvlRows(wallet) },
  { intent: "ONCHAIN_TX_LOOKUP_GENERAL", rows: await buildTxRows(wallet) },
  { intent: "LIQUIDITY_DEPTH_VERIFY_GENERAL", rows: await buildLiquidityRows(wallet) },
];

mkdirSync(new URL("./data/", import.meta.url).pathname, { recursive: true });
for (const b of batches) {
  let maxSim = 0;
  for (let i = 0; i < b.rows.length; i++) {
    for (let j = i + 1; j < b.rows.length; j++) {
      const sim = tokenJaccard(b.rows[i].prompt, b.rows[j].prompt);
      if (sim > maxSim) maxSim = sim;
    }
  }
  const outPath = new URL(`./data/${b.intent}.jsonl`, import.meta.url).pathname;
  writeFileSync(outPath, b.rows.map((r) => JSON.stringify(r)).join("\n") + "\n");
  console.log(`  ${b.intent}: ${b.rows.length} rows (max pairwise Jaccard=${maxSim.toFixed(3)}) -> ${outPath}`);
}
