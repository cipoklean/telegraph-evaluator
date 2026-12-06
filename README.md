# Telegraph Evaluator Work

**Ground truth and scoring code for Telegraph's deterministic intents.**

Track 03 (Evaluators) contributions for **Telegraph Hackathon Season II** —
the first two from wallet `0x51b0228bd9B8BF78CEDB11Cb485BA9F80cCf4655`:

- **DNS Truth Source** — three keyless DNS-over-HTTPS sources for
  `DNS_RECORD_LOOKUP_GENERAL`, all `eligible` in the eval pool. Details: [track03-dns-truth-source.md](track03-dns-truth-source.md)
- **Live On-Chain Preference Corpus (`eval-corpus/`)** — **92 `preference_pair` rows** (references read live from the
  named sources; see the provenance note below) across 8 commercial intents (`VALIDATOR_PERFORMANCE_VERIFY_GENERAL` 12,
  `GAS_PRICE_GENERAL` 12, `TOKEN_TOTAL_SUPPLY_VERIFY_GENERAL` 12,
  `TOKEN_HOLDER_COUNT_GENERAL` 12, `WALLET_BALANCE_CHECK_GENERAL` 12,
  `TVL_LOOKUP_GENERAL` 12, `ONCHAIN_TX_LOOKUP_GENERAL` 12,
  `LIQUIDITY_DEPTH_VERIFY_GENERAL` 8), all `admitted` in the live eval pool (0 rejected,
  0 duplicates) and filed in Anjoman via the signed submission API (**95 total `EVAL`
  entries across 9 intent families** under `0x51b0...4655`).
- **Evaluator adapter kit (`adapter-kit/`)** — prepared, not trained and not registered. Real
  beacon-chain states, 1,302 training pairs that pass the participant kit's dataset gate, and a
  go / no-go check against the foundation. Status and risks: [adapter-kit/README.md](adapter-kit/README.md).
- **Comparator module** — a 0-import WebAssembly scorer for `CRYPTO_PRICE` that
  passed the node's correctness gate (1,120 cases, 0 mismatches) and won the
  canonical slot. Source: [src/lib.rs](src/lib.rs)
- **54 more eval-pool rows** across 11 intent families, submitted from the
  burner wallet publicly attested as this author's —
  [eval-materials-burner-wallet.md](eval-materials-burner-wallet.md)
- **Runnable endpoint:** `https://hermes-node.tail007e79.ts.net` ([runnable/DEPLOY.md](runnable/DEPLOY.md))

> **Provenance of the `eval-corpus/` rows.** The values in each reference and better answer were
> read live from the named source when the row was generated. The questions and the worse answers
> were written by an AI coding agent, and the rows were assembled by script. They were uploaded
> with `source_kind: "human"`, which is wrong: the accurate label is `generated`, which the node
> classes `unverified` rather than `attested`. The generators now write `generated`; the rows
> already in the pool cannot be relabelled or withdrawn by the contributor. For intents whose
> answer moves (gas price, balances, TVL, liquidity, holder counts) the reference is a snapshot
> from the upload time, not a standing truth.

---

## The Problem & Insight

Telegraph pays miners for answers, so it has to know when an answer is right.
For deterministic intents that takes two things: a **truth source** the pool
can derive the reference value from, and a **comparator** that turns
"truth vs miner" into a score. Both are public contributions anyone can check.

- DNS records are a good deterministic intent with almost no free, keyless
  truth sources in the pool. Three independent public resolvers (DNSPod,
  Google, Cloudflare) give the pool cross-checked coverage of all ten record types.
- The comparator reproduces the published reference rule exactly, with no
  imports and saturating 128-bit arithmetic, so it is safe at wei scale.

---

## Verified Results

| Contribution | Result |
|---|---|
| doh.pub (DNSPod) DoH truth source | `eligible`, admitted 2026-11-11, 7 record types |
| Google Public DNS DoH truth source | `eligible`, in active pool snapshot `80fac4e8` (300 rows, 6 submitters), all 10 record types |
| Cloudflare 1.1.1.1 DoH truth source | `eligible` (row `c226e6b2…`, admitted 2026-11-18), all 10 record types |
| `DNS_RECORD_LOOKUP_GENERAL` live | 25 miners; a paid request settled 2026-11-16, epoch 2105 ([tx 0x4b9fe61f…](https://sepolia.etherscan.io/tx/0x4b9fe61f8ff5c33eb2a2f1292b35673862135cf8beaf005b129bd3968a23bac6)) |
| Comparator on `CRYPTO_PRICE` | Registration #432, passed the gate 2026-11-14: `eval_score` 1.0, 1,120 cases, 0 mismatches, deterministic |
| Canonical slot | Took it from incumbent #270 at ~16:47Z on 2026-11-14 |
| Registration tx | [0xb580097e…](https://sepolia.etherscan.io/tx/0xb580097e49a7e1641ddf58ee15e808bc960290ae7907bf1a152e4fd96023ef92); WASM keccak256 `d5c56b60…2113` matches the tracked `.wasm` |
| Parser bug found | An `accepted_fields` block under a param makes the pool reject a source as `source_unparseable`; documented in [track03-dns-truth-source.md](track03-dns-truth-source.md) |

**How the slot works:** comparator slots go to the most recent registration that
reproduces the rule exactly, so #432 was later replaced by newer passers (#434
the same evening, then #463). The node's registry has since been reissued and no
longer lists #432; the registration tx above is the lasting record.
**Why it moved families:** the module was first registered as #340 on
`DNS_RECORD_LOOKUP` on 2026-11-11 23:58 UTC
([tx 0x9f3b96eb…](https://sepolia.etherscan.io/tx/0x9f3b96eb1628d578b4558e1c2343f17260c765fbfdaca59e07572b01f0a9a16d)). That family is judgment-class, so comparators
there stay pending forever; it was deregistered on 2026-11-14
([tx 0x3341c51e…](https://sepolia.etherscan.io/tx/0x3341c51e00d6d45e77252e3476f91ff950f89ecb9f070135bb4274f20c9cdb7e))
and moved to the deterministic `CRYPTO_PRICE` family.

---

## More eval material — the burner wallet

Beyond this repo's DNS and comparator work, the same author submitted **54 more
eval-pool rows across 11 intent families** — crypto price, weather temperature
and forecast, FX (EUR/CAD/SEK), TVL, gas price, IP geolocation and US stock
price truth material, plus 40 QUESTION_ANSWERING_GENERAL preference rows.
**51 are eligible** in the pool today; 3 sit superseded as duplicate cases.
They were submitted from the burner wallet
`0x2D9aF161Cff99b4F4456C925360B604949f5E188`, publicly attested as cipoklean's
in the `/submit` comment on
[telegraphprotocol/bounties#168](https://github.com/telegraphprotocol/bounties/issues/168).

Every row, reproducible from the node's own submissions index:
[eval-materials-burner-wallet.md](eval-materials-burner-wallet.md)

---

## Architecture

```text
Truth sources (keyless public HTTPS)
  doh.pub · dns.google · cloudflare-dns.com
  │  truth-sources/*.yaml           miner-style YAML the pool can call
  │  truth-sources/build-*/         signed JSONL rows (EIP-191), upload scripts
  ▼
Telegraph eval pool  →  reference value for DNS_RECORD_LOOKUP_GENERAL

Comparator (Rust, no_std, wasm32-unknown-unknown, 0 imports)
  src/lib.rs        imw_score_deterministic(truth, miner, spec) -> 0..10000 bp
  ▼
runnable/server.mjs  HTTP endpoint the node calls (Oracle VM + Tailscale Funnel)
  ▼
Telegraph node correctness gate  →  canonical slot for CRYPTO_PRICE
```

### Repository Map

| Path | Purpose |
|---|---|
| `src/lib.rs` | The comparator: exports, rule, bump allocator |
| `tests/rule.rs` | 12 host tests against an independent restatement of the rule |
| `tests/wasm_runner.mjs` | Loads the real `.wasm` with an empty import object |
| `build-and-verify.sh` | Build plus every check in one command |
| `target/.../telegraph_comparator.wasm` | The tracked artifact that was registered |
| `runnable/` | Endpoint server, test client and VM deployment runbook |
| `truth-sources/*.yaml` | The three DNS truth sources (v2 files are the admitted versions) |
| `truth-sources/build-*/` | Signed upload payloads and scripts |
| `track03-dns-truth-source.md` | Case IDs, row hashes and pool status |
|| `eval-materials-burner-wallet.md` | The 54 burner-wallet eval-pool rows, family by family |
|| `truth-sources/prepare-submission.sh`, `sign-and-upload.md` | How the signed uploads were built and submitted |

---

## Quick Start

### 1. Verify the comparator (needs Rust and Node)

```bash
rustup target add wasm32-unknown-unknown
./build-and-verify.sh
```

Or step by step:

```bash
cargo build --release --target wasm32-unknown-unknown
cargo test --test rule                                            # 1. the rule
node tests/wasm_runner.mjs target/wasm32-unknown-unknown/release/telegraph_comparator.wasm   # 2. the real artifact
wasm-tools print target/wasm32-unknown-unknown/release/telegraph_comparator.wasm | grep -c '(import'   # 3. prints 0
```

The artifact is a few KB, far under the 32 MB comparator limit.

### 2. Check a truth source by hand

Each YAML names a public, keyless endpoint, for example:

```bash
curl -s -H 'Accept: application/dns-json' 'https://cloudflare-dns.com/dns-query?name=example.com&type=A'
```

### 3. Run the endpoint

```bash
node runnable/server.mjs --host 0.0.0.0   # see runnable/DEPLOY.md
node runnable/test-client.mjs
```

---

## Comparator Reference

### What it exports

| Export | Signature |
|---|---|
| `imw_score_deterministic` | `(truth: i64, miner: i64, spec_ptr: i32) -> i64` |
| `imw_alloc` | `(size: i32) -> i32` |
| `imw_free` | `(ptr: i32, size: i32)` |

`spec_ptr` points to 16 bytes the node wrote after calling `imw_alloc`: two
little-endian `i64`, the comparison code first, then the tolerance. The return
value is basis points `0..=10000`; a negative value means refuse, above `10000`
is an error.

### The rule implemented

| Code | Name | Score |
|---|---|---|
| `0` | Exact | `10000` if `miner == truth`, else `0`. Tolerance ignored. |
| `1` | AbsTol | error is `abs(miner - truth)`, same fixed-point scale. |
| `2` | RelTol | error is `abs(miner - truth) * 10000 / max(abs(truth), 1)` bp, truncated. |
| `3` | PassFail | Same as Exact. |

For AbsTol and RelTol the score falls linearly:
`10000 * (2*tolerance - error) / (2*tolerance)`, integer division, reaching `0`
once `error >= 2*tolerance`. A tolerance of `0` or less means only an exact
match scores.

Details that the docs call out and this module honours:

- `truth` comes first, `miner` second.
- The code is read as a 32-bit integer; an unknown code is treated as Exact.
- Multiplications saturate rather than wrap. All arithmetic here is computed in
  `i128`, which cannot overflow for `i64` inputs.
- The RelTol product is an exact 128-bit computation, so values at wei scale
  (`1e18`) are handled without overflow.

## Notes

- Built for `wasm32-unknown-unknown`, not WASI. No `fd_write`, no `proc_exit`.
- `no_std` on wasm32, with a `panic_handler` that traps. A trivial bump
  allocator backs `imw_alloc`/`imw_free`; the module is single-threaded, so no
  locking is used.
- `imw_free` reclaims only the most recent block; anything else is left to the
  bump pointer, which is correct, just not maximally reclaiming.

## License

[MIT](LICENSE)
