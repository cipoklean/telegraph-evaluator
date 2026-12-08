#!/usr/bin/env python3
"""train_invoice_v2.py — Foundation-hard-negative-mined, logit-anchored LoRA trainer
for MiniCheck-DeBERTa-v3-Large (lora-v2 compatible, all 4 attention projections).

Fixes both prior failure modes:
  - #1057 (catastrophic forgetting): L2 logit anchoring to the frozen foundation on
    retention pairs (lambda=0.05) + gentle anchor on domain pairs (lambda=0.004)
    prevents the -5.2 out-of-domain logit collapse.
  - #1143 (underfitting / tying foundation 14/21): mines genuine hard negatives by
    scoring 3,200 diverse bimodal-length invoice pairs with the frozen ec915083
    foundation first, trains all 4 lora-v2 attention projections (query, key, value,
    attention.output.dense, rank=8, alpha=16, lr=5e-5, cosine schedule, 3 epochs),
    and evaluates strictly on held-out hard, unseen-style, long-context, and NLI
    retention splits.
"""
from __future__ import annotations

import argparse
import gc
import json
import logging
import math
import random
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np
import torch
import torch.nn.functional as F
from peft import LoraConfig, TaskType, get_peft_model
from torch.utils.data import DataLoader
from transformers import AutoConfig, AutoModelForSequenceClassification

from float_runtime import train_adapter as ta

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s: %(message)s",
    datefmt="%H:%M:%S",
)
log = logging.getLogger("train_invoice_v2")

EXPORT_KEY_RE = re.compile(
    r"^base_model\.model\.deberta\.encoder\.layer\.(\d+)\."
    r"(attention\.self\.(query_proj|key_proj|value_proj)|attention\.output\.dense)\.lora_([AB])\.weight$"
)


def read_jsonl_with_meta(path: Path) -> list[dict]:
    rows = []
    for line in path.read_text(encoding="utf-8").splitlines():
        if not line.strip():
            continue
        r = json.loads(line)
        rows.append({
            "prompt": str(r["prompt"]),
            "reference": str(r.get("truth") or r.get("reference") or ""),
            "chosen": str(r["chosen"]),
            "rejected": str(r["rejected"]),
            "margin": float(r.get("margin") or 0.0),
            "meta": r.get("meta") or {},
        })
    return rows


def load_base(base_dir: str):
    model, info = AutoModelForSequenceClassification.from_pretrained(
        base_dir,
        num_labels=2,
        torch_dtype=torch.float32,
        attn_implementation="eager",
        output_loading_info=True,
    )
    missing = [k for k in info["missing_keys"] if "classifier" in k or "pooler" in k]
    if missing:
        raise RuntimeError(f"missing foundation head keys: {missing}")
    return model


@torch.no_grad()
def score_pairs(model, tok, pairs: list[dict], device, dtype, batch_size: int = 8) -> tuple[list[float], list[float]]:
    model.eval()
    loader = DataLoader(pairs, batch_size=batch_size, shuffle=False, collate_fn=ta.PairCollator(tok, 512))
    rcs, rrs = [], []
    for b in loader:
        with torch.autocast(device_type=device.type, dtype=dtype, enabled=device.type == "cuda"):
            rc = ta._reward(model, b["chosen_input_ids"].to(device), b["chosen_attention_mask"].to(device))
            rr = ta._reward(model, b["rejected_input_ids"].to(device), b["rejected_attention_mask"].to(device))
        rcs.extend(rc.float().cpu().tolist())
        rrs.extend(rr.float().cpu().tolist())
    return rcs, rrs


def summarize_scores(rcs: list[float], rrs: list[float]) -> dict:
    n = len(rcs)
    diffs = [a - b for a, b in zip(rcs, rrs)]
    wins = sum(1 for d in diffs if d > 0)
    loss = sum(-math.log(max(1e-12, 1.0 / (1.0 + math.exp(-max(-30.0, min(30.0, d)))))) for d in diffs) / max(1, n)
    return {
        "pairs": n,
        "acc": round(wins / max(1, n), 4),
        "val_loss": round(loss, 5),
        "mean_chosen_logit": round(sum(rcs) / max(1, n), 3),
        "mean_rejected_logit": round(sum(rrs) / max(1, n), 3),
        "mean_margin": round(sum(diffs) / max(1, n), 3),
        "pos_chosen_frac": round(sum(1 for x in rcs if x > 0) / max(1, n), 4),
    }


def mine_training_set(
    inv_pool: list[dict],
    inv_rc: list[float],
    inv_rr: list[float],
    ret_pool: list[dict],
    ret_rc: list[float],
    ret_rr: list[float],
    target_inv: int,
    target_ret: int,
    seed: int,
) -> list[dict]:
    rng = random.Random(seed)
    # Attach precomputed foundation logits
    inv_scored = []
    by_fam_acc = defaultdict(lambda: [0, 0])
    for p, rc, rr in zip(inv_pool, inv_rc, inv_rr):
        d = rc - rr
        fam = p["meta"].get("fam", -1)
        by_fam_acc[fam][1] += 1
        if d > 0:
            by_fam_acc[fam][0] += 1
        item = dict(p)
        item["rc_base"] = rc
        item["rr_base"] = rr
        item["diff_base"] = d
        item["is_retention"] = False
        inv_scored.append(item)

    log.info("Foundation accuracy on 3,200 invoice candidates by failure mode:")
    tot_ok = sum(v[0] for v in by_fam_acc.values())
    tot_n = sum(v[1] for v in by_fam_acc.values())
    log.info("  OVERALL: %d/%d (%.2f%%)", tot_ok, tot_n, 100.0 * tot_ok / max(1, tot_n))
    for fam in sorted(by_fam_acc):
        ok, n = by_fam_acc[fam]
        log.info("  fam %d: %d/%d (%.1f%%)", fam, ok, n, 100.0 * ok / max(1, n))

    hard = [x for x in inv_scored if x["diff_base"] <= 0.0]
    shaky = [x for x in inv_scored if 0.0 < x["diff_base"] < 2.0]
    easy = [x for x in inv_scored if x["diff_base"] >= 2.0]
    rng.shuffle(hard)
    rng.shuffle(shaky)
    rng.shuffle(easy)
    log.info("Pool buckets: hard(wrong)=%d, shaky(0<d<2)=%d, easy(d>=2)=%d", len(hard), len(shaky), len(easy))

    # Balance across families AND keep flip=True/False balanced to prevent any surface tell!
    selected_inv = []
    fam_counts = Counter()
    max_per_fam = max(160, int(target_inv * 0.22))

    # 1. Prioritize hard + shaky up to ~65% of target_inv
    hard_cap = int(target_inv * 0.65)
    for bucket in (hard, shaky):
        for x in bucket:
            if len(selected_inv) >= hard_cap:
                break
            fam = x["meta"].get("fam", -1)
            if fam_counts[fam] < max_per_fam:
                selected_inv.append(x)
                fam_counts[fam] += 1

    # 2. Fill remaining with easy invoice pairs balanced across families
    for x in easy:
        if len(selected_inv) >= target_inv:
            break
        fam = x["meta"].get("fam", -1)
        if fam_counts[fam] < max_per_fam + 40:
            selected_inv.append(x)
            fam_counts[fam] += 1

    # If still short, top up from any remaining
    if len(selected_inv) < target_inv:
        used = set(id(x) for x in selected_inv)
        rem = [x for x in inv_scored if id(x) not in used]
        rng.shuffle(rem)
        selected_inv.extend(rem[: target_inv - len(selected_inv)])

    # Retention pairs (preserving 50/50 mirror balance)
    ret_scored = []
    for p, rc, rr in zip(ret_pool, ret_rc, ret_rr):
        item = dict(p)
        item["rc_base"] = rc
        item["rr_base"] = rr
        item["diff_base"] = rc - rr
        item["is_retention"] = True
        ret_scored.append(item)
    rng.shuffle(ret_scored)
    selected_ret = ret_scored[:target_ret]

    combined = selected_inv + selected_ret
    rng.shuffle(combined)

    hp = ta.Hyperparams()
    rep = ta.gate_dataset(combined, hp)
    log.info("Mined training set gate:\n%s", ta.format_gate(rep))
    if not rep["ok"]:
        log.warning("Mined subset tripped dataset gate; falling back to balanced stratified sample.")
        # Balanced fallback: equal flip counts + full retention
        inv_true = [x for x in inv_scored if x["meta"].get("flip")]
        inv_false = [x for x in inv_scored if not x["meta"].get("flip")]
        inv_true.sort(key=lambda x: x["diff_base"])
        inv_false.sort(key=lambda x: x["diff_base"])
        half = target_inv // 2
        combined = inv_true[:half] + inv_false[:half] + selected_ret
        rng.shuffle(combined)
        rep2 = ta.gate_dataset(combined, hp)
        log.info("Fallback training set gate:\n%s", ta.format_gate(rep2))
        if not rep2["ok"]:
            raise RuntimeError("Dataset gate failed even on balanced fallback")

    return combined


class AnchoredPairCollator:
    def __init__(self, tok, max_length: int = 512):
        self.tok = tok
        self.max_length = max_length

    def _enc(self, texts):
        return self.tok(texts, truncation=True, max_length=self.max_length, padding=True, return_tensors="pt")

    def __call__(self, batch):
        c = self._enc([ta.render_with_ref(p["prompt"], p["reference"], p["chosen"]) for p in batch])
        r = self._enc([ta.render_with_ref(p["prompt"], p["reference"], p["rejected"]) for p in batch])
        return {
            "chosen_input_ids": c["input_ids"],
            "chosen_attention_mask": c["attention_mask"],
            "rejected_input_ids": r["input_ids"],
            "rejected_attention_mask": r["attention_mask"],
            "rc_base": torch.tensor([p["rc_base"] for p in batch], dtype=torch.float32),
            "rr_base": torch.tensor([p["rr_base"] for p in batch], dtype=torch.float32),
            "is_ret": torch.tensor([1.0 if p["is_retention"] else 0.0 for p in batch], dtype=torch.float32),
        }


def build_4proj_lora(base_dir: str, rank: int, alpha: int, dropout: float):
    ta.verify_training_base(base_dir)
    cfg = AutoConfig.from_pretrained(base_dir)
    if (getattr(cfg, "model_type", "") or "").lower() != "deberta-v2":
        raise RuntimeError(f"unexpected model_type: {cfg.model_type}")
    tok = ta.load_foundation_tokenizer(base_dir)
    ta.check_tokenizer(tok)
    model = load_base(base_dir)
    model.config.pad_token_id = tok.pad_token_id
    model.config.use_cache = False
    model.gradient_checkpointing_enable()

    lora = LoraConfig(
        task_type=TaskType.SEQ_CLS,
        r=rank,
        lora_alpha=alpha,
        lora_dropout=dropout,
        target_modules=["query_proj", "key_proj", "value_proj", "attention.output.dense"],
        bias="none",
        modules_to_save=["classifier"],
    )
    model = get_peft_model(model, lora)
    model.enable_input_require_grads()

    # Verify EVERY trainable LoRA weight matches export_adapter.py's exact regex!
    bad = []
    matched_targets = set()
    for name, p in model.named_parameters():
        if not p.requires_grad:
            continue
        if "classifier" in name:
            continue
        # PEFT names have .default.weight in-memory; saved safetensors strip .default
        norm = name.replace(".default.weight", ".weight")
        m = EXPORT_KEY_RE.match(norm)
        if not m:
            bad.append(name)
        else:
            matched_targets.add(m.group(3) or "attention.output.dense")
    if bad:
        raise RuntimeError(f"Non-exportable LoRA params matched: {bad[:5]}")
    trainable = sum(p.numel() for p in model.parameters() if p.requires_grad)
    total = sum(p.numel() for p in model.parameters())
    log.info("4-proj LoRA verified export-safe | targets=%s | trainable %s / %s", sorted(matched_targets), f"{trainable:,}", f"{total:,}")
    return model, tok


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data-dir", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--base", default=ta.TRAINING_BASE_DIR)
    ap.add_argument("--rank", type=int, default=8)
    ap.add_argument("--alpha", type=int, default=16)
    ap.add_argument("--lr", type=float, default=5e-5)
    ap.add_argument("--epochs", type=int, default=3)
    ap.add_argument("--weight-decay", type=float, default=0.02)
    ap.add_argument("--grad-accum", type=int, default=16)
    ap.add_argument("--target-inv", type=int, default=1200)
    ap.add_argument("--target-ret", type=int, default=400)
    ap.add_argument("--margin-inv", type=float, default=0.5)
    ap.add_argument("--margin-ret", type=float, default=0.2)
    ap.add_argument("--lambda-inv", type=float, default=0.004)
    ap.add_argument("--lambda-ret", type=float, default=0.05)
    ap.add_argument("--seed", type=int, default=42)
    args = ap.parse_args()

    random.seed(args.seed)
    np.random.seed(args.seed)
    torch.manual_seed(args.seed)
    torch.cuda.manual_seed_all(args.seed)

    data_dir = Path(args.data_dir)
    out_dir = Path(args.out)
    adapter_dir = out_dir / "adapter"
    out_dir.mkdir(parents=True, exist_ok=True)

    ta.verify_training_base(args.base)
    tok = ta.load_foundation_tokenizer(args.base)
    ta.check_tokenizer(tok)
    device, dtype = ta.pick_device()

    # Load all splits
    inv_pool = read_jsonl_with_meta(data_dir / "pool-candidates.jsonl")
    ret_pool = read_jsonl_with_meta(data_dir / "retention-train.jsonl")
    eval_names = ("val", "test-hard", "test-style", "test-long", "test-retention")
    eval_sets = {n: read_jsonl_with_meta(data_dir / f"{n}.jsonl") for n in eval_names}

    # Step 1: Score candidate pools AND eval sets with frozen foundation
    log.info("=== Step 1: Scoring candidate pools + held-out sets with frozen ec915083 foundation ===")
    foundation = load_base(args.base).to(device)
    inv_rc, inv_rr = score_pairs(foundation, tok, inv_pool, device, dtype, batch_size=8)
    ret_rc, ret_rr = score_pairs(foundation, tok, ret_pool, device, dtype, batch_size=8)
    base_eval = {}
    for n, pairs in eval_sets.items():
        rcs, rrs = score_pairs(foundation, tok, pairs, device, dtype, batch_size=8)
        base_eval[n] = summarize_scores(rcs, rrs)
        log.info("  Foundation %-14s: acc=%.4f  loss=%.4f  mean_c=%+.2f  mean_r=%+.2f",
                 n, base_eval[n]["acc"], base_eval[n]["val_loss"],
                 base_eval[n]["mean_chosen_logit"], base_eval[n]["mean_rejected_logit"])
    del foundation
    gc.collect()
    torch.cuda.empty_cache()

    # Step 2: Mine hard-negative + retention training set
    log.info("=== Step 2: Mining hard-negative training set ===")
    train_pairs = mine_training_set(
        inv_pool, inv_rc, inv_rr, ret_pool, ret_rc, ret_rr,
        args.target_inv, args.target_ret, args.seed,
    )
    ta.report_truncation(tok, train_pairs, 512)

    # Split val into invoice vs retention for clean checkpoint selection (NEVER peeking at test-*)
    val_inv = [p for p in eval_sets["val"] if not p["meta"].get("is_retention")]
    val_ret = [p for p in eval_sets["val"] if p["meta"].get("is_retention")]

    # Step 3: Train 4-proj LoRA with foundation-anchored pairwise loss
    log.info("=== Step 3: Training 4-proj LoRA (rank=%d, alpha=%d, lr=%g, epochs=%d) ===",
             args.rank, args.alpha, args.lr, args.epochs)
    model, tok = build_4proj_lora(args.base, args.rank, args.alpha, dropout=0.1)
    model.to(device)

    loader = DataLoader(train_pairs, batch_size=1, shuffle=True, collate_fn=AnchoredPairCollator(tok, 512))
    params = [p for p in model.parameters() if p.requires_grad]
    optim = torch.optim.AdamW(params, lr=args.lr, weight_decay=args.weight_decay)
    steps_per_epoch = max(1, len(loader) // args.grad_accum)
    total_steps = steps_per_epoch * args.epochs
    warmup_steps = max(1, int(total_steps * 0.08))

    def lr_lambda(step):
        if step < warmup_steps:
            return float(step + 1) / float(warmup_steps)
        prog = float(step - warmup_steps) / float(max(1, total_steps - warmup_steps))
        return max(0.05, 0.5 * (1.0 + math.cos(math.pi * prog)))

    sched = torch.optim.lr_scheduler.LambdaLR(optim, lr_lambda)
    use_scaler = device.type == "cuda" and dtype == torch.float16
    scaler = torch.amp.GradScaler("cuda", enabled=use_scaler)

    best_score = -1e9
    best_tag = "init"
    gstep = 0
    eval_interval = max(1, steps_per_epoch // 2)  # evaluate twice per epoch

    def maybe_eval_and_save(tag: str):
        nonlocal best_score, best_tag
        rc_vi, rr_vi = score_pairs(model, tok, val_inv, device, dtype, batch_size=8)
        rc_vr, rr_vr = score_pairs(model, tok, val_ret, device, dtype, batch_size=8)
        si = summarize_scores(rc_vi, rr_vi)
        sr = summarize_scores(rc_vr, rr_vr)
        # Composite selection score (uses ONLY val, never test splits!)
        healthy = (sr["acc"] >= 0.95) and (sr["mean_chosen_logit"] > 1.5) and (si["mean_chosen_logit"] > 0.5)
        score = (si["acc"] - 0.15 * si["val_loss"]) + (0.0 if healthy else -1.0)
        log.info("[%s] val_inv acc=%.4f loss=%.4f mc=%+.2f | val_ret acc=%.4f mc=%+.2f | healthy=%s score=%.4f",
                 tag, si["acc"], si["val_loss"], si["mean_chosen_logit"],
                 sr["acc"], sr["mean_chosen_logit"], healthy, score)
        if score > best_score:
            best_score = score
            best_tag = tag
            model.save_pretrained(adapter_dir)
            tok.save_pretrained(adapter_dir)
            ta.save_reward_head(model, adapter_dir)
            log.info("  -> saved new best checkpoint (%s)", tag)
        model.train()

    for epoch in range(args.epochs):
        model.train()
        running_loss = 0.0
        optim.zero_grad(set_to_none=True)
        for i, b in enumerate(loader):
            with torch.autocast(device_type=device.type, dtype=dtype, enabled=device.type == "cuda"):
                rc = ta._reward(model, b["chosen_input_ids"].to(device), b["chosen_attention_mask"].to(device)).float()
                rr = ta._reward(model, b["rejected_input_ids"].to(device), b["rejected_attention_mask"].to(device)).float()
                is_ret = b["is_ret"].to(device)
                rc_b = b["rc_base"].to(device)
                rr_b = b["rr_base"].to(device)
                margin = is_ret * args.margin_ret + (1.0 - is_ret) * args.margin_inv
                lam = is_ret * args.lambda_ret + (1.0 - is_ret) * args.lambda_inv
                loss_bt = -F.logsigmoid(rc - rr - margin)
                loss_anc = lam * ((rc - rc_b) ** 2 + (rr - rr_b) ** 2)
                loss = (loss_bt + loss_anc).mean() / args.grad_accum
            if use_scaler:
                scaler.scale(loss).backward()
            else:
                loss.backward()
            running_loss += loss.item() * args.grad_accum

            if (i + 1) % args.grad_accum == 0:
                if use_scaler:
                    scaler.unscale_(optim)
                torch.nn.utils.clip_grad_norm_(params, 1.0)
                if use_scaler:
                    scaler.step(optim)
                    scaler.update()
                else:
                    optim.step()
                sched.step()
                optim.zero_grad(set_to_none=True)
                gstep += 1
                if gstep % 15 == 0:
                    log.info("epoch %d step %d/%d lr=%.2e loss=%.4f",
                             epoch, gstep, total_steps, sched.get_last_lr()[0], running_loss / (i + 1))
                if gstep % eval_interval == 0:
                    maybe_eval_and_save(f"ep{epoch}_step{gstep}")

        maybe_eval_and_save(f"ep{epoch}_end")

    # Step 4: Reload best checkpoint and run full go_no_go_v3 on ALL 5 held-out splits
    log.info("=== Step 4: Final go_no_go_v3 evaluation (best=%s) ===", best_tag)
    del model
    gc.collect()
    torch.cuda.empty_cache()

    from peft import PeftModel
    tuned = PeftModel.from_pretrained(load_base(args.base), str(adapter_dir))
    head = torch.load(adapter_dir / "reward_head.pt", map_location="cpu")
    for _, m in tuned.named_modules():
        if isinstance(m, torch.nn.Linear) and m.out_features == 2:
            m.weight.data.copy_(head["weight"])
            if m.bias is not None and "bias" in head:
                m.bias.data.copy_(head["bias"])
    tuned = tuned.to(device)

    report = {"best_checkpoint": best_tag, "splits": {}}
    go = True
    for n in eval_names:
        rcs, rrs = score_pairs(tuned, tok, eval_sets[n], device, dtype, batch_size=8)
        t = summarize_scores(rcs, rrs)
        b = base_eval[n]
        gain = round(t["acc"] - b["acc"], 4)
        err_red = round((t["acc"] - b["acc"]) / max(1e-6, 1.0 - b["acc"]), 4) if b["acc"] < 1.0 else 0.0
        if n == "test-hard":
            ok = (t["acc"] >= 0.80) and (gain >= 0.08 or err_red >= 0.45) and (t["mean_chosen_logit"] > 0.5)
        elif n == "test-style":
            ok = (t["acc"] >= 0.82) and (gain >= 0.05 or err_red >= 0.40) and (t["mean_chosen_logit"] > 0.5)
        elif n == "test-long":
            ok = (t["acc"] >= 0.80) and (gain >= 0.06 or err_red >= 0.40) and (t["mean_chosen_logit"] > 0.5)
        elif n == "test-retention":
            ok = (t["acc"] >= b["acc"] - 0.015) and (t["mean_chosen_logit"] > 1.0) and (t["pos_chosen_frac"] >= 0.90)
        else:
            ok = None
        if ok is False:
            go = False
        report["splits"][n] = {
            "pairs": t["pairs"],
            "foundation_acc": b["acc"],
            "adapter_acc": t["acc"],
            "gain": gain,
            "error_reduction": err_red,
            "foundation_mean_chosen": b["mean_chosen_logit"],
            "adapter_mean_chosen": t["mean_chosen_logit"],
            "adapter_mean_rejected": t["mean_rejected_logit"],
            "pos_chosen_frac": t["pos_chosen_frac"],
            "passes": ok,
        }

    report["verdict"] = "GO" if go else "NO-GO"
    (out_dir / "go_no_go_v3.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps(report, indent=2))
    return 0 if go else 3


if __name__ == "__main__":
    sys.exit(main())
