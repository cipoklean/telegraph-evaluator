#!/usr/bin/env python3
"""go_no_go_v2.py — Anti-forgetting go/no-go gate comparing adapter vs foundation alone.

Unlike v1, this gate enforces THREE independent criteria before allowing registration:
  1. test-domain (unseen invoices/ledgers): adapter >= foundation + 0.08 AND >= 0.85
  2. test-style  (completely unseen formats): adapter >= foundation + 0.08 AND >= 0.85
  3. test-retention (out-of-domain general NLI):
       - adapter >= foundation - 0.01 (NO catastrophic forgetting!)
       - mean reward logit on positive answers > 0.0 (NO -5.2 collapse!)

Exit code 0 = GO, 3 = NO-GO.
"""
import argparse, json, sys
from pathlib import Path
import torch
from torch.utils.data import DataLoader
from peft import PeftModel
from transformers import AutoModelForSequenceClassification
from float_runtime import train_adapter as ta

def load_base(base_dir):
    model, info = AutoModelForSequenceClassification.from_pretrained(
        base_dir, num_labels=2, torch_dtype=torch.float32, attn_implementation="eager", output_loading_info=True
    )
    missing = [k for k in info["missing_keys"] if "classifier" in k or "pooler" in k]
    if missing:
        sys.exit(f"missing foundation head keys: {missing}")
    return model

def score_stats(model, tok, pairs, hp, device):
    model.eval()
    loader = DataLoader(pairs, batch_size=hp.eval_batch, shuffle=False, collate_fn=ta.PairCollator(tok, hp.max_length))
    pos_scores, neg_scores, wins = [], [], 0
    with torch.no_grad():
        for b in loader:
            rc = ta._reward(model, b["chosen_input_ids"].to(device), b["chosen_attention_mask"].to(device)).float().cpu().tolist()
            rr = ta._reward(model, b["rejected_input_ids"].to(device), b["rejected_attention_mask"].to(device)).float().cpu().tolist()
            pos_scores.extend(rc)
            neg_scores.extend(rr)
            wins += sum(1 for a, c in zip(rc, rr) if a > c)
    n = len(pos_scores)
    return {
        "pairs": n,
        "acc": round(wins / n, 4),
        "mean_chosen_logit": round(sum(pos_scores) / n, 3),
        "mean_rejected_logit": round(sum(neg_scores) / n, 3),
        "pos_chosen_frac": round(sum(1 for x in pos_scores if x > 0) / n, 4),
    }

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--adapter", required=True)
    ap.add_argument("--data-dir", required=True)
    ap.add_argument("--base", default=ta.TRAINING_BASE_DIR)
    args = ap.parse_args()

    ta.verify_training_base(args.base)
    tok = ta.load_foundation_tokenizer(args.base)
    hp = ta.Hyperparams()
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")

    names = ("val", "test-domain", "test-style", "test-retention")
    sets = {n: ta.read_pairs_jsonl(Path(args.data_dir) / f"{n}.jsonl") for n in names}

    foundation = load_base(args.base).to(device)
    base_res = {n: score_stats(foundation, tok, p, hp, device) for n, p in sets.items()}
    del foundation
    torch.cuda.empty_cache()

    tuned = PeftModel.from_pretrained(load_base(args.base), args.adapter)
    head = torch.load(Path(args.adapter) / "reward_head.pt", map_location="cpu")
    for _, m in tuned.named_modules():
        if isinstance(m, torch.nn.Linear) and m.out_features == 2:
            m.weight.data.copy_(head["weight"])
            if m.bias is not None and "bias" in head:
                m.bias.data.copy_(head["bias"])
    tuned = tuned.to(device)
    tuned_res = {n: score_stats(tuned, tok, p, hp, device) for n, p in sets.items()}

    report = {}
    go = True
    for n in names:
        b, t = base_res[n], tuned_res[n]
        gain = round(t["acc"] - b["acc"], 4)
        if n in ("test-domain", "test-style"):
            ok = (t["acc"] >= b["acc"] + 0.08) and (t["acc"] >= 0.85) and (t["mean_chosen_logit"] > 0.0)
        elif n == "test-retention":
            ok = (t["acc"] >= b["acc"] - 0.01) and (t["mean_chosen_logit"] > 0.0)
        else:
            ok = None
        if ok is False:
            go = False
        report[n] = {
            "pairs": t["pairs"],
            "foundation_acc": b["acc"],
            "adapter_acc": t["acc"],
            "gain": gain,
            "foundation_mean_chosen": b["mean_chosen_logit"],
            "adapter_mean_chosen": t["mean_chosen_logit"],
            "adapter_mean_rejected": t["mean_rejected_logit"],
            "passes": ok,
        }

    report["verdict"] = "GO" if go else "NO-GO"
    print(json.dumps(report, indent=2))
    Path(args.adapter).parent.joinpath("go_no_go.json").write_text(json.dumps(report, indent=2))
    return 0 if go else 3

if __name__ == "__main__":
    sys.exit(main())
