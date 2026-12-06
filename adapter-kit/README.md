# Evaluator adapter kit (MiniCheck `lora-v2`)

Status: **prepared and checked locally; not trained, not registered.** Nothing here has run on a
GPU yet, and no adapter exists. This directory is what a training run would use.

## What the node requires (checked 2026-12-06 against the docs, the participant kit at `702b82c8`, and `/api/wasm`)

| Step | Rule |
|---|---|
| Runnable-endpoint check | The node sends 30 tokenised texts (15 public pairs) to your HTTPS endpoint. At least 70% of the pairs must be ordered correctly, and the node re-scores them itself and rejects any score that differs by one bit. |
| Competition | One hidden 30-pair sample. With no live adapter on the family, the opponent is the foundation scored alone, and the candidate must order **at least 2 more pairs** correctly than it does. |
| Timing | About 1.5 to 3.5 hours from the transaction to a decision, most of it waiting for an epoch. A rejection is final for that registration. |
| Cost | $0.10 test-USDC bond (returned on deregistration) plus gas. |

## Why this family is hard: the record so far

`VALIDATOR_PERFORMANCE_VERIFY` has no live adapter, but it is not uncontested. `/api/wasm` lists nine
earlier registrations and none was promoted. The three that reached the endpoint check ordered 8, 9
and 10 of 15 public pairs correctly (53%, 60%, 67%); one reached the competition and scored 64% on
25 pairs. The most recent failure (60%) was on 2026-12-06, on the current foundation.

Across all families, 35 competition rounds have been decided on the current foundation: 13 first
adapters promoted, 21 lost, 1 replaced an incumbent. The foundation alone orders a median 80% of
pairs, so a challenger typically needs about 26 of 30.

The evaluation pool's rows are never shown, so what the pairs for this family look like is unknown.
That is the main risk, and nothing in this kit removes it.

## The data

`fetch-beacon-states.mjs` reads 18,000 real validator states from a public beacon API at one head
slot (recorded in `beacon-states.json`). `build-pairs.mjs` turns them into pairs:

| File | Pairs | Use |
|---|---:|---|
| `data/train.jsonl` | 1,302 | training |
| `data/val.jsonl` | 169 | early stopping |
| `data/test-index.jsonl` | 221 | validators never seen in training |
| `data/test-style.jsonl` | 218 | answer formats and question wordings never seen in training |

- The reference is a real validator state. In most pairs the worse answer is another real
  validator's state reported for the asked index, so both answers come from the same formats and
  the same distribution of states. Only the reference separates them.
- Smaller classes: slashing flag flipped (143 in train), right number with the wrong unit (85),
  a nearby wrong amount (98), and non-answers such as an error page (52).
- **71 training references are counterfactual**: a real state with the slashed flag set, because
  only 4 of the 18,000 sampled validators were ever slashed. They are marked
  `meta.counterfactual_reference` and counted in `manifest.json`.
- No validator index is shared between splits, and none of the 21 indices known to be
  evaluation-pool questions is used.
- All four files pass the participant kit's own dataset gate (`train.jsonl`: length shortcut 53%,
  bag-of-words probe 60%, held-out leak 2%, reference-overlap rule 72%).

Because better and worse answers share formats, the adapter has no house style to learn. That
matters here: the same author runs a miner (`plumbline`) in this family, and a judge that favoured
one miner's wording would be worse for the network than no adapter.

## Running it

On an x86_64 box with a 24 GB GPU, 32 GB RAM and 50 GB disk, rented on demand (not interruptible):

```bash
git clone https://github.com/cipoklean/telegraph-evaluator.git && bash telegraph-evaluator/adapter-kit/run-on-vast.sh
```

The script stops at the first failed gate: dataset gate, the trainer's evaluation gate,
`go_no_go.py`, the kit's structural check with bit-identical double scoring, and a timed 30-text
batch against the local executor. `go_no_go.py` is the one the kit lacks: it scores the foundation
alone and the adapter on the same held-out pairs, and says GO only if the adapter is at least 10
points better and at least 80% on both held-out sets. A GO is necessary, not sufficient.

## Registering (only after a GO; one transaction, one attempt)

1. Host the package at an immutable URL: commit it and use the raw URL at that commit.
2. Expose the executor over HTTPS. From the Oracle VM, which already has Tailscale Funnel:
   ```bash
   ssh -i ~/.ssh/vast -N -L 127.0.0.1:8796:127.0.0.1:8080 -p <PORT> root@<HOST> &
   sudo tailscale funnel --bg --https=10000 http://127.0.0.1:8796
   curl -s -X POST https://hermes-node.tail007e79.ts.net:10000/runnable -d '{"batch":[{"tokens":[1,100,200,2]}]}'
   ```
   The tunnel and the rented box must stay up until the registration leaves `pending`.
3. Register on the family, from the wallet that will submit the entry:
   ```bash
   DIAMOND=0x72a70e949362670Bf8bceAd24eFC5b8f950aa08b; USDC=0xcc194e1a843B658526D0D5C431f670028582Ae17
   RPC=https://ethereum-sepolia-rpc.publicnode.com
   cast send $USDC "approve(address,uint256)" $DIAMOND 100000 --rpc-url $RPC --private-key $KEY
   cast call $DIAMOND "registerWasm(bytes32,string,string,address,string)(uint256)" \
     0x<keccak256 from package-manifest.json> <package URL> VALIDATOR_PERFORMANCE_VERIFY <fee address> \
     https://hermes-node.tail007e79.ts.net:10000/runnable --from <wallet> --rpc-url $RPC     # dry run
   ```
   then the same call with `cast send`.
4. Watch `GET /api/wasm?intent=VALIDATOR_PERFORMANCE_VERIFY`. If it is promoted, file it with the
   signed submission API as `Track: WASM`.

## Limits

- Not run end to end: steps 2 to 9 of the script need the GPU box. They were written against the
  kit's source, not executed.
- The held-out sets are built by the same generator as the training set. They measure whether the
  adapter learned the task as posed here, not whether it matches other contributors' pairs.
- Ethereum mainnet only; no pending or never-activated validators in the sample.
