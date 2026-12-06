#!/usr/bin/env python3
"""go_no_go.py — decide whether the trained adapter is worth an on-chain registration.

Run from the participant kit's root, after training:
    python go_no_go.py --adapter runs/VALIDATOR_PERFORMANCE_VERIFY/adapter --data-dir <adapter-kit>/data \
        --pool-rows <repo>/eval-corpus/data/VALIDATOR_PERFORMANCE_VERIFY_GENERAL.jsonl

The node promotes a first adapter only if it orders at least 2 more pairs correctly than the
foundation scored alone, on a hidden 30-pair sample (2 of 30 = 6.7 points), and first requires 70%
of 15 public pairs at the runnable endpoint. The trainer's own gate does not measure the
foundation at all, so this script does: same pairs, same rendering, foundation alone vs foundation
plus adapter.

GO needs, on BOTH held-out sets (unseen validators; unseen answer formats and question wordings):
adapter accuracy >= foundation accuracy + 0.10, and adapter accuracy >= 0.80.
A GO is necessary, not sufficient: these pairs are ours, the node's are other contributors'.
Exit code 0 = GO, 3 = NO-GO.
"""
import argparse, json, sys
from pathlib import Path

import torch
from peft import PeftModel
from transformers import AutoModelForSequenceClassification

from float_runtime import train_adapter as ta

MARGIN, FLOOR = 0.10, 0.80


def load_base(base_dir):
    model, info = AutoModelForSequenceClassification.from_pretrained(
        base_dir, num_labels=2, torch_dtype=torch.float32, attn_implementation="eager", output_loading_info=True)
    missing = [k for k in info["missing_keys"] if "classifier" in k or "pooler" in k]
    if missing:
        sys.exit(f"the training base did not supply the foundation's own head ({missing}); "
                 "a randomly initialised head is not the node's foundation score. Stop.")
    return model


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--adapter", required=True)
    ap.add_argument("--data-dir", required=True)
    ap.add_argument("--pool-rows", default=None, help="our own evaluation-pool rows for this intent (never trained on)")
    ap.add_argument("--base", default=ta.TRAINING_BASE_DIR)
    args = ap.parse_args()

    ta.verify_training_base(args.base)
    tok = ta.load_foundation_tokenizer(args.base)
    hp = ta.Hyperparams()
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")

    sets = {name: ta.read_pairs_jsonl(Path(args.data_dir) / f"{name}.jsonl") for name in ("val", "test-index", "test-style")}
    if args.pool_rows:
        sets["our-pool-rows"] = ta.read_pairs_jsonl(args.pool_rows)

    foundation = load_base(args.base).to(device)
    base_acc = {n: ta.evaluate(foundation, tok, p, hp)["pairwise_accuracy"] for n, p in sets.items()}
    del foundation
    torch.cuda.empty_cache()

    tuned = PeftModel.from_pretrained(load_base(args.base), args.adapter)
    head = torch.load(Path(args.adapter) / "reward_head.pt", map_location="cpu")   # what export_adapter packs
    for name, m in tuned.named_modules():
        if isinstance(m, torch.nn.Linear) and m.out_features == 2:
            m.weight.data.copy_(head["weight"])
            if m.bias is not None and "bias" in head:
                m.bias.data.copy_(head["bias"])
    tuned = tuned.to(device)
    tuned_acc = {n: ta.evaluate(tuned, tok, p, hp)["pairwise_accuracy"] for n, p in sets.items()}

    report, go = {}, True
    for n, pairs in sets.items():
        b, t = base_acc[n], tuned_acc[n]
        gated = n in ("test-index", "test-style")
        ok = (t >= b + MARGIN and t >= FLOOR) if gated else None
        if gated and not ok:
            go = False
        report[n] = {"pairs": len(pairs), "foundation": b, "adapter": t, "gain": round(t - b, 4),
                     "per_30_pairs": {"foundation": round(b * 30, 1), "adapter": round(t * 30, 1)}, "passes": ok}
    if "our-pool-rows" in report and report["our-pool-rows"]["gain"] < 0:
        go = False
        report["our-pool-rows"]["passes"] = False
    report["verdict"] = "GO" if go else "NO-GO"
    report["rule"] = f"adapter >= foundation + {MARGIN} and >= {FLOOR} on test-index and test-style; no loss on our pool rows"
    print(json.dumps(report, indent=2))
    Path(args.adapter).parent.joinpath("go_no_go.json").write_text(json.dumps(report, indent=2))
    return 0 if go else 3


if __name__ == "__main__":
    sys.exit(main())
