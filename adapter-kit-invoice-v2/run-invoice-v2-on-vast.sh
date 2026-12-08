#!/usr/bin/env bash
# run-invoice-v2-on-vast.sh — Hard-negative-mined, logit-anchored, 4-projection LoRA
# training for INVOICE_LEDGER_RECONCILE (v2).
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
  [ -d .venv ] || python3 -m venv .venv
  source .venv/bin/activate
  pip install -q --upgrade pip && pip install -q -r requirements.txt
fi

echo "== 3/6 download & verify foundation + training base"
[ -f foundation/training-base/model.safetensors ] || bash scripts/download-foundation.sh foundation --training-base
[ "$(sha256sum foundation/foundation.json | cut -d' ' -f1)" = "$FOUNDATION_ID" ]

echo "== 4/6 dataset gate on candidate pool"
python -m float_runtime.train_adapter --intent "$FAMILY" --data "$KIT_DIR/data/pool-candidates.jsonl" --check-data

echo "== 5/6 foundation hard-negative mining + 4-proj anchored LoRA training + go_no_go_v3"
cp "$KIT_DIR/train_invoice_v2.py" .
set +e
python train_invoice_v2.py \
  --data-dir "$KIT_DIR/data" \
  --out "runs/${FAMILY}_v2" \
  --rank 8 --alpha 16 --lr 5e-5 --epochs 3 --weight-decay 0.02 \
  --target-inv 1100 --target-ret 350
GNG_RC=$?
set -e
echo "go_no_go_v3 exit code: $GNG_RC"

echo "== 6/6 export lora-v2 .safetensors"
python tools/minicheck/export_adapter.py \
  --peft "runs/${FAMILY}_v2/adapter" \
  --manifest foundation/foundation.json \
  --class judgment \
  --intent "$FAMILY" \
  --max-tokens 512 \
  --out "runs/${FAMILY}_v2/$FAMILY.safetensors"

ls -lh "runs/${FAMILY}_v2/$FAMILY.safetensors"
echo "DONE (go_no_go_v3_rc=$GNG_RC)"
