#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
REPOS_DIR="$ROOT_DIR/repos"
mkdir -p "$REPOS_DIR"

clone_if_missing() {
  local name="$1"
  local url="$2"
  if [ -d "$REPOS_DIR/$name/.git" ]; then
    echo "[$name] already installed at $REPOS_DIR/$name"
  else
    echo "[$name] cloning shallow copy from $url ..."
    git clone --depth 1 "$url" "$REPOS_DIR/$name"
  fi
}

clone_if_missing "frida" "https://github.com/frida/frida.git"
clone_if_missing "jadx" "https://github.com/skylot/jadx.git"
clone_if_missing "apktool" "https://github.com/ibotpeaches/apktool.git"
clone_if_missing "ghidra" "https://github.com/NationalSecurityAgency/ghidra.git"

echo "All 4 reverse-engineering repositories are installed in $REPOS_DIR"
