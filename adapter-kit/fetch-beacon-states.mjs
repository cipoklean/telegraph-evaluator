#!/usr/bin/env node
// fetch-beacon-states.mjs — pulls REAL Ethereum validator states for the adapter training set.
// One head-state read per batch of 75 indices from a public beacon API; indices are drawn from a
// fixed-seed PRNG so the sample is reproducible. Nothing here is invented: every record is a
// state the beacon chain returned at the recorded slot.
import { writeFileSync } from "node:fs";

const BEACON = process.env.BEACON_URL || "https://ethereum-beacon-api.publicnode.com";
const BATCHES = Number(process.env.BATCHES || 240);
const PER = 75;

// Indices already used by evaluation-pool questions we know of (our own 12 rows, plus the nine
// indices the node asked our miner during validation). Never train on them.
export const POOL_INDICES = [1, 10, 100, 206, 207, 300, 1731581, 1800000, 1900000, 2000000, 2300000, 2400000,
  1988512, 14382, 75000, 915204, 1514570, 2749, 2404200, 1257313, 1838263];

let seed = 20261207;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const skip = new Set(POOL_INDICES);
const ids = new Set();
while (ids.size < BATCHES * PER) { const n = Math.floor(rnd() * 2400000); if (!skip.has(n)) ids.add(n); }
const all = [...ids];

const head = await (await fetch(`${BEACON}/eth/v1/beacon/headers/head`)).json();
const slot = Number(head.data.header.message.slot);
const out = [];
for (let i = 0; i < all.length; i += PER) {
  let data = null;
  for (let attempt = 0; attempt < 4 && !data; attempt++) {
    try {
      const r = await fetch(`${BEACON}/eth/v1/beacon/states/head/validators?id=${all.slice(i, i + PER).join(",")}`, { headers: { accept: "application/json" } });
      if (r.ok) data = (await r.json()).data; else await new Promise((s) => setTimeout(s, 2500 * (attempt + 1)));
    } catch { await new Promise((s) => setTimeout(s, 2500 * (attempt + 1))); }
  }
  if (!data) { console.error(`batch at ${i} failed after retries; stopping`); break; }
  for (const d of data) {
    const v = d.validator;
    const far = (x) => (BigInt(x) >= 2n ** 64n - 1n ? null : Number(x));
    out.push({ i: Number(d.index), st: d.status, sl: v.slashed === true, eff: Number(v.effective_balance), bal: Number(d.balance),
      wc: v.withdrawal_credentials.slice(0, 4), act: far(v.activation_epoch), ex: far(v.exit_epoch) });
  }
  await new Promise((s) => setTimeout(s, 180));
}
const meta = { source: BEACON, endpoint: "/eth/v1/beacon/states/head/validators", head_slot: slot, head_epoch: Math.floor(slot / 32),
  fetched_at: new Date().toISOString(), requested: all.length, returned: out.length };
writeFileSync(new URL("./beacon-states.json", import.meta.url).pathname, JSON.stringify({ meta, validators: out }));
const cat = {};
for (const v of out) { const k = `${v.st}|sl=${v.sl}|${v.wc}|${v.eff > 32e9 ? ">32" : v.eff / 1e9}`; cat[k] = (cat[k] || 0) + 1; }
console.log(JSON.stringify(meta));
for (const [k, c] of Object.entries(cat).sort((a, b) => b[1] - a[1]).slice(0, 22)) console.log(String(c).padStart(6), k);
