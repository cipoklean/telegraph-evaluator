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
- **Evaluator adapter kits (`adapter-kit/`, `adapter-kit-invoice/`, `adapter-kit-invoice-v2/`)** — three MiniCheck `lora-v2`
  judgment adapters trained on real/domain data and registered on-chain: `#1057`
  (`VALIDATOR_PERFORMANCE_VERIFY`, **rejected** at the executor gate — catastrophic forgetting),
  `#1143` (`INVOICE_LEDGER_RECONCILE`, **rejected** — cleared the executor gate then tied the foundation
  14/21 in Stage 2), and `#1278` (`INVOICE_LEDGER_RECONCILE` v2 — GPU hard-negative-mined,
  4-projection foundation-anchored LoRA, **GO** on `go_no_go_v3`, currently **pending** Stage 1/2). Full numbers below.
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

The manual-verification cover document for these rows (the burner wallet's
private key is lost, so they could not be re-filed through the signed API):
[MANUAL-SUBMISSION-BURNER-WALLET.md](MANUAL-SUBMISSION-BURNER-WALLET.md)

---

## Evaluator adapter kits (MiniCheck `lora-v2` judgment adapters)

Three `lora-v2` delta adapters for the `MiniCheck-DeBERTa-v3-Large` foundation
(`ec915083`) were trained, served through the exact `adapterexec` runtime behind
a public HTTPS endpoint, and registered on-chain. `#1057` and `#1143` are kept
as documented iterations; `#1278` is the active candidate currently awaiting
Stage 1/2 evaluation.

### Reg #1057 — `VALIDATOR_PERFORMANCE_VERIFY` (**rejected**)

- Rank-8 LoRA trained on 1,302 pairs built from real Ethereum beacon-chain
  states; the dataset passed the participant kit's dataset gate, and the local
  go/no-go was a clear GO (97.7% unseen-validator, 96.3% unseen-style accuracy
  vs the foundation's 68.3% / 79.4%).
- Registered 2026-12-07 ([tx `0x0737d60c…`](https://sepolia.etherscan.io/tx/0x0737d60ccbb774f34212734218731a71bbf69bba06fd584854ea4b0d691df263));
  artifact pinned at commit `730fa27`, keccak `0x18abf6e3…`.
- **Rejected at the remote executor check: the adapter ordered 8 of 15 public
  pairs correctly (53.3%), below the 70% floor.**
- Root cause, visible in the executor log: catastrophic forgetting. The
  domain-overfit adapter scored almost every out-of-domain input strongly
  negative (≈ −5.2 logit), so both sides of most pairs collapsed to noise.
  The kit is kept in the repo as a documented failure mode: passing an
  in-domain go/no-go is not evidence that general judgment survived training.

### Reg #1143 — `INVOICE_LEDGER_RECONCILE` (**rejected — lost Stage 2**)

- Anti-forgetting redesign: rank-4 LoRA (`alpha 8`, `lr 2e-5`, 2 epochs) on
  1,200 mathematically mirrored invoice/ledger pairs with 25% general-NLI
  retention material mixed in; all five splits pass the participant kit's
  dataset gate with no length or surface shortcut.
- Measured before export: validation **98.89%**, unseen-domain **94.5%**,
  unseen-style **99.0%**, general-NLI retention **100.0%** (foundation:
  95.0 / 88.5 / 97.5 / 100.0), with chosen-answer logits positive
  (+5.5 to +6.0) instead of the `#1057` collapse.
- Honest caveat: the stricter custom gate `go_no_go_v2.py` still returned
  NO-GO on its gain-over-foundation thresholds (+6.0 and +1.5 points vs the
  +8 required on both held-out splits). Registration proceeded on the strength
  of the absolute accuracy and zero measured forgetting — the on-chain result
  is the real test, not the local one.
- Registered 2026-12-07 20:11 UTC ([tx `0x733deed2…`](https://sepolia.etherscan.io/tx/0x733deed2c06146cc606cb68f5037d5f481aea3bd6bd6b877da6102aef508bf73));
  artifact pinned at commit `04fec23` (tag `invoice-adapter-v1`), keccak
  `0xc96068ed…`, byte-identical double-scoring through the public endpoint
  verified before registration.
- **Result (2026-12-08 08:35 UTC, epoch-138 seed):** cleared the remote
  executor check that `#1057` failed, then **lost the Stage 2 competition**:
  it won 14 of 21 hidden pairs, exactly the foundation's own 14 of 21 on the
  same sample, and replacement needs a margin of 2 pairs. Verifiable live:
  `GET https://devnode.telegraphprotocol.com/api/wasm/1143`.
- What this shows: the anti-forgetting design worked (no collapse, the public
  gate passed), but the +6-point gain on synthetic held-out invoices did not
  transfer to the pool's real cases — the custom gate's NO-GO was the right call.

### Reg #1278 — `INVOICE_LEDGER_RECONCILE` v2 (**pending**)

- Built directly from `#1143`'s live `adapterexec` diagnostics (which showed
  bimodal `100–512` token inputs, verbose JSON reports, and foundation blind
  spots at `65.6%–66.2%` on same-verdict wrong-variance / wrong-direction pairs).
- **Dataset & mining (`adapter-kit-invoice-v2/`):** 3,200 bimodal real-schema
  invoice candidates scored by the frozen `ec915083` foundation first; mined
  396 foundation-wrong + 758 low-margin pairs plus 350 general-NLI retention
  pairs into a 1,450-pair training set that passed `gate_dataset()` with 0
  warnings (`100%` unique negatives, `55.0%` length, `53.2%` surface probe,
  `0%` leak, `80.0%` reference overlap).
- **Training:** all 4 `lora-v2`-supported attention projections (`attn.query`,
  `attn.key`, `attn.value`, `attn.out`, rank 8, alpha 16, lr `5e-5`, 3 epochs,
  cosine schedule) with L2 logit anchoring to the frozen foundation (`lambda=0.05`
  on retention, `0.004` on domain) to prevent catastrophic forgetting.
- **Measured (`go_no_go_v3.json`, verdict `GO`):**
  - `val` (240): `88.75%` → **`100.0%`** (+11.25 pts, `mc=+5.03`, `mr=−1.94`)
  - `test-hard` (240): `85.42%` → **`100.0%`** (+14.58 pts, `mc=+5.14`, `mr=−2.96`)
  - `test-style` (200 unseen formats): `92.50%` → **`100.0%`** (+7.50 pts, `mc=+5.33`, `mr=−2.96`)
  - `test-long` (180 long 260–490 tok): `86.67%` → **`100.0%`** (+13.33 pts, `mc=+4.91`, `mr=−3.24`)
  - `test-retention` (160 general NLI): `93.13%` → **`100.0%`** (+6.87 pts, `mc=+5.46`, zero forgetting)
- Registered 2026-12-08 10:32 UTC ([tx `0xda3ffeb3…`](https://sepolia.etherscan.io/tx/0xda3ffeb38f29847ecc820f1c42964977d79c1023fd0045fd8267d7d37ee634ab), Sepolia block `12294862`);
  artifact pinned at commit `5853f87` (tag `invoice-adapter-v2`, `6.1 MB`),
  keccak `0xa7ef2d3b0408e894a5a39aced03fb2bf1c8915db402f159ada8374102a74da3d`,
  byte-identical double-scoring (`1063290622`) and identity echo verified over
  public HTTPS before registration.
- **Status (indexed 2026-12-08 10:41 UTC):** `pending` (`awaiting_seed_epoch`
  for the next confirmed epoch). Verifiable live:
  `GET https://devnode.telegraphprotocol.com/api/wasm/1278`.
  *(Local `GO` on synthetic held-out splits does not guarantee beating the
  private 21-pair hidden pool by ≥2 pairs; on-chain competition is the real test.)*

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
| `adapter-kit/` | `#1057` validator adapter (rejected): dataset builders, gates, trained artifact, go/no-go reports |
| `adapter-kit-invoice/` | `#1143` invoice adapter (lost Stage 2, 14/21 = foundation): mirrored dataset, anti-forgetting gate, trained artifact |
| `adapter-kit-invoice-v2/` | `#1278` invoice adapter v2 (pending): bimodal real-schema hard-negative mining, 4-proj anchored LoRA, `go_no_go_v3` (`GO`), trained artifact |
| `truth-sources/*.yaml` | The three DNS truth sources (v2 files are the admitted versions) |
| `truth-sources/build-*/` | Signed upload payloads and scripts |
| `track03-dns-truth-source.md` | Case IDs, row hashes and pool status |
| `eval-materials-burner-wallet.md` | The 54 burner-wallet eval-pool rows, family by family |
| `MANUAL-SUBMISSION-BURNER-WALLET.md` | Manual-verification cover doc for the burner rows |
| `truth-sources/prepare-submission.sh`, `sign-and-upload.md` | How the signed uploads were built and submitted |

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
