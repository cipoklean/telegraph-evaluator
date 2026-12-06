#!/usr/bin/env bash
# run-on-vast.sh — Turnkey MiniCheck-DeBERTa-v3-Large lora-v2 Evaluator Adapter
# training, export, validation, and serving script for an x86_64 Vast.ai RTX 3090 box.
#
# Target family: VALIDATOR_PERFORMANCE_VERIFY (currently via=generic, no incumbent champion)
set -euo pipefail

FAMILY="${1:-VALIDATOR_PERFORMANCE_VERIFY}"
WORKDIR="${WORKDIR:-$HOME/tg-adapter-work}"
PAIRS_SRC="${PAIRS_SRC:-$HOME/telegraph-evaluator/adapter-kit/pairs.jsonl}"

echo "=== 1. Preflight hardware & toolchain check ==="
uname -m
nvidia-smi --query-gpu=name,memory.total --format=csv,noheader
python3 --version
go version || echo "Go missing — will install Go 1.25.7"

mkdir -p "$WORKDIR" && cd "$WORKDIR"

# Install Go 1.25.7 if missing or older than 1.25
if ! command -v go >/dev/null 2>&1; then
  curl -fsSL https://go.dev/dl/go1.25.7.linux-amd64.tar.gz | sudo tar -C /usr/local -xzf -
  export PATH="/usr/local/go/bin:$PATH"
fi

echo "=== 2. Clone participant kit & build tools ==="
if [ ! -d telegraph-wasm-baseline ]; then
  git clone https://github.com/telegraphprotocol/telegraph-wasm-baseline.git
fi
cd telegraph-wasm-baseline

python3 -m venv .venv
source .venv/bin/activate
pip install --upgrade pip
pip install -r requirements.txt

go build -o adapterbuild ./cmd/adapterbuild
go build -o adapterexec ./cmd/adapterexec

echo "=== 3. Download & verify MiniCheck 512 foundation + training-base ==="
if [ ! -f foundation/foundation.json ] || [ ! -f foundation/training-base/model.safetensors ]; then
  bash scripts/download-foundation.sh foundation --training-base
fi

echo "=== 4. Dataset quality gate (--check-data) ==="
cp "$PAIRS_SRC" ./pairs.jsonl
python -m float_runtime.train_adapter --intent "$FAMILY" --data pairs.jsonl --check-data

echo "=== 5. Train LoRA adapter (rank 8, alpha 16) on RTX 3090 ==="
python -m float_runtime.train_adapter \
  --intent "$FAMILY" \
  --data pairs.jsonl \
  --out "runs/$FAMILY"

echo "=== 6. Export lora-v2 safetensors ==="
python tools/minicheck/export_adapter.py \
  --peft "runs/$FAMILY/adapter" \
  --manifest foundation/foundation.json \
  --class judgment \
  --intent "$FAMILY" \
  --max-tokens 512 \
  --out "runs/$FAMILY/$FAMILY.safetensors"

echo "=== 7. Validate & deterministic smoke-score with real WASM engine ==="
./adapterbuild lora \
  --intent "$FAMILY" \
  --package "runs/$FAMILY/$FAMILY.safetensors" \
  --foundation foundation/foundation.json \
  --score \
  --engine foundation/foundation_engine.wasm \
  --engine-hash 7927d9c857e575ac21b3f2a7b6d5b2fa0d1af8f2c8dd68ef75078ff56ef9a5e8 \
  | tee "runs/$FAMILY/validation-manifest.json"

echo ""
echo "=== DONE! Next steps: ==="
echo "1. Copy runs/$FAMILY/$FAMILY.safetensors to telegraph-evaluator repo, commit, tag, push -> raw GitHub URL = WASM_URL"
echo "2. Record the keccak256 hash printed in validation-manifest.json above -> WASM_HASH"
echo "3. Start runnable endpoint on this box:"
echo "   export FOUNDATION_MODEL_PATH=\"$PWD/foundation/foundation.json\""
echo "   export FOUNDATION_MODEL_HASH=ec915083f2861de46875bfafee1a9c93070d81d71a91cb22689a4adb4705b726"
echo "   export FOUNDATION_MODEL_VERSION=minicheck-deberta-v3-large"
echo "   export FOUNDATION_ENGINE_WASM_PATH=\"$PWD/foundation/foundation_engine.wasm\""
echo "   export ADAPTER_PACKAGE_PATH=\"$PWD/runs/$FAMILY/$FAMILY.safetensors\""
echo "   ./adapterexec --listen 0.0.0.0:8795"
echo "4. Expose port 8795 via stable HTTPS (Tailscale Funnel or Caddy) -> WASM_RUNNABLE_URL"
echo "5. Register on-chain from 0x51b0...4655 via registerWasm(WASM_HASH, WASM_URL, \"$FAMILY\", 0x51b0...4655, WASM_RUNNABLE_URL)"
