#!/usr/bin/env python3
"""bench_runnable.py — send the executor the same shape of batch the node sends (30 tokenised
texts: 15 pairs) and time it. The node allows 30 minutes for this check and rejects a reply that
is malformed or short. Run from the kit root while adapterexec is listening.

    python bench_runnable.py --pairs <adapter-kit>/data/test-index.jsonl --url http://127.0.0.1:8080/runnable
"""
import argparse, json, sys, time, urllib.request

from float_runtime import train_adapter as ta

ap = argparse.ArgumentParser()
ap.add_argument("--pairs", required=True)
ap.add_argument("--url", default="http://127.0.0.1:8080/runnable")
ap.add_argument("--base", default=ta.TRAINING_BASE_DIR)
a = ap.parse_args()

tok = ta.load_foundation_tokenizer(a.base)
pairs = ta.read_pairs_jsonl(a.pairs)[:15]
texts = [ta.render_with_ref(p["prompt"], p["reference"], p[side]) for p in pairs for side in ("chosen", "rejected")]
batch = [{"tokens": tok(t, truncation=True, max_length=512)["input_ids"]} for t in texts]
req = urllib.request.Request(a.url, data=json.dumps({"batch": batch}).encode(), headers={"Content-Type": "application/json"})
t0 = time.time()
body = json.load(urllib.request.urlopen(req, timeout=1800))
secs = time.time() - t0
res = body.get("results", [])
bad = [r for r in res if "score" not in r]
right = sum(1 for i in range(0, len(res) - 1, 2) if "score" in res[i] and "score" in res[i + 1]
            and __import__("struct").unpack("<f", __import__("struct").pack("<I", res[i]["score"]))[0]
            > __import__("struct").unpack("<f", __import__("struct").pack("<I", res[i + 1]["score"]))[0])
print(json.dumps({"texts": len(batch), "results": len(res), "errors": len(bad), "seconds": round(secs, 1),
                  "pairs_ordered_correctly": f"{right}/{len(res) // 2}", "within_30_min_limit": secs < 1500}))
sys.exit(0 if len(res) == len(batch) and not bad and secs < 1500 else 1)
