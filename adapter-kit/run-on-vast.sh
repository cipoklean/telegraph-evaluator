#!/usr/bin/env bash
# run-on-vast.sh — train, gate, export and bench a MiniCheck lora-v2 Evaluator adapter for one
# judgment family on a rented x86_64 GPU box. It stops BEFORE anything on-chain: registering is a
# separate, deliberate step (see README.md, "Registering").
#
#   bash run-on-vast.sh [FAMILY]        default FAMILY: VALIDATOR_PERFORMANCE_VERIFY
#
# Every stage is a gate. The script exits at the first one that fails, so a rental is not spent on
# an adapter the node would reject.
set -euo pipefail

FAMILY="${1:-VALIDATOR_PERFORMANCE_VERIFY}"
KIT_DIR="$(cd "$(dirname "$0")" && pwd)"            # this adapter-kit directory
REPO_DIR="$(dirname "$KIT_DIR")"
WORK="${WORK:-$HOME/tg-adapter-work}"
KIT_COMMIT=702b82c89e62d7811e9764179a8ab7d2333a083a # participant kit revision these steps were checked against
ENGINE_SHA=7927d9c857e575ac21b3f2a7b6d5b2fa0d1af8f2c8dd68ef75078ff56ef9a5e8
FOUNDATION_ID=ec915083f2861de46875bfafee1a9c93070d81d71a91cb22689a4adb4705b726

echo "== 1/9 preflight"
[ "$(uname -m)" = "x86_64" ] || { echo "the kit and the node's engine build are x86_64 only"; exit 1; }
nvidia-smi --query-gpu=name,memory.total --format=csv,noheader
python3 -c 'import sys; assert sys.version_info >= (3, 10), sys.version'
if ! command -v go >/dev/null 2>&1 || ! go version | grep -Eq 'go1\.(2[5-9]|[3-9][0-9])'; then
  curl -fsSL https://go.dev/dl/go1.25.7.linux-amd64.tar.gz | tar -C /usr/local -xzf -
  export PATH="/usr/local/go/bin:$PATH"
fi
go version

echo "== 2/9 participant kit at $KIT_COMMIT"
mkdir -p "$WORK" && cd "$WORK"
[ -d telegraph-wasm-baseline ] || git clone https://github.com/telegraphprotocol/telegraph-wasm-baseline.git
cd telegraph-wasm-baseline && git fetch -q origin && git checkout -q "$KIT_COMMIT"
python3 -m venv .venv && . .venv/bin/activate
pip install -q --upgrade pip && pip install -q -r requirements.txt
go build -o adapterbuild ./cmd/adapterbuild && go build -o adapterexec ./cmd/adapterexec

echo "== 3/9 foundation and training base (hash-checked by the kit)"
[ -f foundation/training-base/model.safetensors ] || bash scripts/download-foundation.sh foundation --training-base
[ "$(sha256sum foundation/foundation.json | cut -d' ' -f1)" = "$FOUNDATION_ID" ]

echo "== 4/9 dataset gate"
python -m float_runtime.train_adapter --intent "$FAMILY" --data "$KIT_DIR/data/train.jsonl" --check-data

echo "== 5/9 train (LoRA rank 8 on query/value, two-class head)"
python -m float_runtime.train_adapter --intent "$FAMILY" \
  --data "$KIT_DIR/data/train.jsonl" --val-data "$KIT_DIR/data/val.jsonl" --test-data "$KIT_DIR/data/test-index.jsonl" \
  --out "runs/$FAMILY"

echo "== 6/9 go / no-go: adapter against the foundation scored alone"
cp "$KIT_DIR/go_no_go.py" "$KIT_DIR/bench_runnable.py" .
python go_no_go.py --adapter "runs/$FAMILY/adapter" --data-dir "$KIT_DIR/data" \
  --pool-rows "$REPO_DIR/eval-corpus/data/${FAMILY}_GENERAL.jsonl"

echo "== 7/9 export the lora-v2 package"
python tools/minicheck/export_adapter.py --peft "runs/$FAMILY/adapter" --manifest foundation/foundation.json \
  --class judgment --intent "$FAMILY" --max-tokens 512 --out "runs/$FAMILY/$FAMILY.safetensors"

echo "== 8/9 structural check and bit-identical double scoring on the released engine"
./adapterbuild lora --intent "$FAMILY" --package "runs/$FAMILY/$FAMILY.safetensors" \
  --foundation foundation/foundation.json --score --engine foundation/foundation_engine.wasm \
  --engine-hash "$ENGINE_SHA" | tee "runs/$FAMILY/package-manifest.json"

echo "== 9/9 runnable endpoint: start it and time a node-sized batch (30 texts)"
export FOUNDATION_MODEL_PATH="$PWD/foundation/foundation.json" FOUNDATION_MODEL_HASH="$FOUNDATION_ID" \
  FOUNDATION_MODEL_VERSION=minicheck-deberta-v3-large \
  FOUNDATION_ENGINE_WASM_PATH="$PWD/foundation/foundation_engine.wasm" FOUNDATION_ENGINE_WASM_HASH="$ENGINE_SHA"
nohup ./adapterexec --package "runs/$FAMILY/$FAMILY.safetensors" --listen 127.0.0.1:8080 > "runs/$FAMILY/adapterexec.log" 2>&1 &
echo $! > "runs/$FAMILY/adapterexec.pid"
for _ in $(seq 1 90); do grep -q "listening on" "runs/$FAMILY/adapterexec.log" && break; sleep 2; done
grep -q "listening on" "runs/$FAMILY/adapterexec.log" || { tail -5 "runs/$FAMILY/adapterexec.log"; exit 1; }
python bench_runnable.py --pairs "$KIT_DIR/data/test-index.jsonl" --url http://127.0.0.1:8080/runnable

echo
echo "All nine gates passed. Nothing has been registered."
echo "Package:  $PWD/runs/$FAMILY/$FAMILY.safetensors   (keccak256 is in runs/$FAMILY/package-manifest.json)"
echo "Executor: 127.0.0.1:8080 on this box, pid $(cat "runs/$FAMILY/adapterexec.pid"). Keep the instance running."
echo "Next: README.md, 'Registering'."
