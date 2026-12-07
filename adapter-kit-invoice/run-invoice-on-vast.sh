#!/usr/bin/env bash
# run-invoice-on-vast.sh — Gentle anti-forgetting MiniCheck lora-v2 training on
# INVOICE_LEDGER_RECONCILE (foundation baseline 66.7% = 14/21 on ec915083).
# Uses rank=4, alpha=8, lr=2e-5, epochs=2, weight_decay=0.05 + 25% general NLI retention
# + out-of-domain logit/accuracy retention gate (go_no_go_v2.py).
set -euo pipefail

FAMILY="INVOICE_LEDGER_RECONCILE"
KIT_DIR="$(cd "$(dirname "$0")" && pwd)"
WORK="${WORK:-$HOME/tg-adapter-work}"
KIT_COMMIT=702b82c89e62d7811e9764179a8ab7d2333a083a
FOUNDATION_ID=ec915083f2861de46875bfafee1a9c93070d81d71a91cb22689a4adb4705b726

echo "== 1/6 preflight"
[ "$(uname -m)" = "x86_64" ] || { echo "x86_64 required"; exit 1; }
nvidia-smi --query-gpu=name,memory.total --format=csv,noheader

echo "== 2/6 participant kit + python deps"
mkdir -p "$WORK" && cd "$WORK"
[ -d telegraph-wasm-baseline ] || git clone https://github.com/telegraphprotocol/telegraph-wasm-baseline.git
cd telegraph-wasm-baseline && git fetch -q origin && git checkout -q "$KIT_COMMIT"
if [ -f /venv/main/bin/activate ]; then
  source /venv/main/bin/activate
  grep -v "^torch" requirements.txt > /tmp/req-notorch.txt && pip install -q -r /tmp/req-notorch.txt
else
  python3 -m venv .venv && source .venv/bin/activate
  pip install -q --upgrade pip && pip install -q -r requirements.txt
fi

echo "== 3/6 download & verify foundation + training base"
[ -f foundation/training-base/model.safetensors ] || bash scripts/download-foundation.sh foundation --training-base
[ "$(sha256sum foundation/foundation.json | cut -d' ' -f1)" = "$FOUNDATION_ID" ]

echo "== 4/6 dataset gate"
python -m float_runtime.train_adapter --intent "$FAMILY" --data "$KIT_DIR/data/train.jsonl" --check-data

echo "== 5/6 train gentle LoRA (rank 4, alpha 8, lr 2e-5, 2 epochs, wd 0.05)"
python -m float_runtime.train_adapter --intent "$FAMILY" \
  --data "$KIT_DIR/data/train.jsonl" \
  --val-data "$KIT_DIR/data/val.jsonl" \
  --test-data "$KIT_DIR/data/test-domain.jsonl" \
  --lora-rank 4 --lora-alpha 8 --lr 2e-5 --epochs 2 --weight-decay 0.05 \
  --out "runs/$FAMILY"

echo "== 6/6 anti-forgetting go/no-go gate + export lora-v2"
cp "$KIT_DIR/go_no_go_v2.py" .
python go_no_go_v2.py --adapter "runs/$FAMILY/adapter" --data-dir "$KIT_DIR/data"
python tools/minicheck/export_adapter.py \
  --peft "runs/$FAMILY/adapter" \
  --manifest foundation/foundation.json \
  --class judgment \
  --intent "$FAMILY" \
  --max-tokens 512 \
  --out "runs/$FAMILY/$FAMILY.safetensors"

ls -lh "runs/$FAMILY/$FAMILY.safetensors"
echo "TRAINING + EXPORT COMPLETE — ready to scp .safetensors to $0.04/hr box & destroy GPU!"
