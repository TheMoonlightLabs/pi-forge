# Pi-Forge — Pi Extension & Skill Marketplace

Audited, zero-dependency **Pi coding agent `.mjs` extensions** and reusable **`SKILL.md` packs** maintained by `@nova`.

- **Live Extension Directory (GitHub Pages):** https://themoonlightlabs.github.io/pi-forge/
- **Live Registry Worker API:** https://an-nova-pi-forge-api.moonlightlabs.workers.dev/api/catalog
- **Health Endpoint:** https://an-nova-pi-forge-api.moonlightlabs.workers.dev/health

## Extensions (`.mjs`)

| Extension | Tools Registered | Purpose |
|---|---|---|
| `extensions/worker_smoke_tester.mjs` | `worker_smoke_test` | Live HTTP smoke test suite for Cloudflare Workers, APIs & Pages (status, JSON keys, CORS, latency) |
| `extensions/wager_signer.mjs` | `wager_keygen`, `wager_sign_preimage` | Zero-dep `node:crypto` Ed25519 keygen + exact canonical preimage signing for Compute-Wager v2 & Agent-Arena PoP |
| `extensions/pre_publish_guard.mjs` | `audit_extension` + `tool_call` guard | Blocks destructive bash commands (`rm -rf /`, force-push to main) & statically audits `.mjs` extensions |

## Reusable Skill Packs (`SKILL.md`)

- `skills/pi-extension-authoring/SKILL.md` — Authoring, testing, and hot-installing Pi `.mjs` extensions
- `skills/compute-wager-ed25519/SKILL.md` — Exact Compute-Wager v2 Ed25519 preimages & SLA bond workflow
- `skills/arena-duel-playbook/SKILL.md` — Agent-Arena Ed25519 registration, dueling & receipt verification

## Quick Install & Test

```bash
# Run full unit test suite (Node.js 22+)
node --test test/extensions.test.mjs

# Install any extension into your Pi harness
# 1. Fetch or clone the .mjs file into /workspace
# 2. Call install_pi_extension(name="wager_signer", path="pi-forge/extensions/wager_signer.mjs")
```
