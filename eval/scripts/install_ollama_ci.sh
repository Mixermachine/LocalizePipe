#!/usr/bin/env bash
# Installs the official pinned Ollama binary (no models/tensors) for Linux x64 or macOS arm64 CI.
set -euo pipefail

version="${1:-${OLLAMA_VERSION:-0.40.7}}"
os="$(uname -s)"
arch="$(uname -m)"

case "$os" in
  Linux)
    if [ "$arch" != "x86_64" ]; then
      echo "Unsupported Linux architecture for this CI installer: $arch" >&2
      exit 1
    fi
    asset="ollama-linux-amd64.tar.zst"
    ;;
  Darwin)
    if [ "$arch" != "arm64" ]; then
      echo "This CI installer targets Apple Silicon macOS (arm64), got: $arch" >&2
      exit 1
    fi
    asset="ollama-darwin.tgz"
    ;;
  *)
    echo "Unsupported OS for install_ollama_ci.sh: $os" >&2
    exit 1
    ;;
esac

work="${RUNNER_TEMP:-${TMPDIR:-/tmp}}/ollama-ci-v${version}-${os}"
mkdir -p "$work"
cd "$work"
base="https://github.com/ollama/ollama/releases/download/v${version}"

curl --fail --silent --show-error --location --retry 3 --retry-delay 2 -o sha256sum.txt "$base/sha256sum.txt"
curl --fail --silent --show-error --location --retry 3 --retry-delay 2 -o "$asset" "$base/$asset"

expected="$(awk -v f="./$asset" '$2 == f { print $1; exit }' sha256sum.txt)"
if [ -z "$expected" ]; then
  echo "Checksum for $asset was not found in sha256sum.txt" >&2
  exit 1
fi
if command -v sha256sum >/dev/null 2>&1; then
  actual="$(sha256sum "$asset" | awk '{ print $1 }')"
else
  actual="$(shasum -a 256 "$asset" | awk '{ print $1 }')"
fi
if [ "$actual" != "$expected" ]; then
  echo "SHA256 mismatch for $asset: expected $expected, got $actual" >&2
  exit 1
fi

rm -rf extracted
mkdir -p extracted
if [ "$os" = "Linux" ]; then
  if ! command -v zstd >/dev/null 2>&1; then
    echo "zstd is required to extract $asset; installing it..." >&2
    sudo apt-get update -qq
    sudo apt-get install -y -qq zstd
  fi
  zstd -dc "$asset" | tar -xf - -C extracted
else
  tar -xzf "$asset" -C extracted
fi

extracted="$work/extracted"
bin="$(find "$extracted" -type f -name ollama 2>/dev/null | head -n 1 || true)"
if [ -z "$bin" ] || [ ! -f "$bin" ]; then
  echo "ollama binary was not found after extracting $asset" >&2
  exit 1
fi
chmod +x "$bin"
bin_dir="$(cd "$(dirname "$bin")" && pwd)"
test -x "$bin_dir/ollama"
if [ -n "${GITHUB_PATH:-}" ]; then
  echo "$bin_dir" >> "$GITHUB_PATH"
else
  echo "Add to PATH manually: $bin_dir" >&2
fi
echo "Installed official Ollama v${version} for ${os}/${arch} at ${bin_dir}/ollama"
