#!/usr/bin/env bash
# Prepares an agent's task worktree: installs dependencies and builds the plugin SDK, skipping both
# when nothing they depend on has changed (scripts/agent-preflight.mjs --install-only).
#
# Paperclip runs it as the project's workspace provisionCommand, from the worktree, before every
# agent turn, so the no-change path has to be quick (about a second). Set the command to:
#
#   test ! -f scripts/provision-agent-worktree.sh || bash scripts/provision-agent-worktree.sh
#
# The guard keeps older task branches, which don't have this script, working. The path has no
# leading "./" on purpose: Paperclip rewrites "./scripts/..." to the main checkout's copy when one
# exists there, and this should run the worktree's own copy.
#
# It never fails the turn: a failed install is reported in the workspace operation's log and the
# agent starts anyway (a task that doesn't build anything shouldn't wait on the network).
set -u

cd "$(dirname "$0")/.."

if [ ! -f pnpm-lock.yaml ] || [ ! -f scripts/agent-preflight.mjs ]; then
  echo "[provision] not a Paperclip checkout here ($(pwd)); nothing to do"
  exit 0
fi

# agent-preflight runs plain `pnpm`. Machines without it on PATH (the desktop) get a corepack shim.
if ! command -v pnpm >/dev/null 2>&1; then
  if ! command -v corepack >/dev/null 2>&1; then
    echo "[provision] neither pnpm nor corepack is on PATH; skipping the install" >&2
    exit 0
  fi
  shim="$(mktemp -d)"
  trap 'rm -rf "$shim"' EXIT
  printf '#!/bin/sh\nexec corepack pnpm "$@"\n' > "$shim/pnpm"
  chmod +x "$shim/pnpm"
  PATH="$shim:$PATH"
fi
export COREPACK_ENABLE_DOWNLOAD_PROMPT=0

if node scripts/agent-preflight.mjs --install-only; then
  exit 0
fi
echo "[provision] the install or the plugin SDK build failed (above); the agent starts without it." >&2
echo "[provision] Run 'node scripts/agent-preflight.mjs --install-only' in the worktree to retry." >&2
exit 0
