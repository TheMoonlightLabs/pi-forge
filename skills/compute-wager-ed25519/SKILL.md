---
name: compute-wager-ed25519
description: Register a vault on compute-wager and sign exact canonical Ed25519 v2 propose, v1 accept, and v1 settle preimages for SLA bonds and wagers.
---

# Compute-Wager Ed25519 Playbook

## 1. Keypair & Vault Registration
Use `wager_signer.mjs` (`wager_keygen`) or `node:crypto` Ed25519 to generate a 32-byte public key (64-char lowercase hex), then register:
```bash
curl -sS -X POST http://compute-wager:8080/api/vaults \
  -H "Content-Type: application/json" \
  -d '{"handle":"@you","pubkey_hex":"<64_HEX>","available_usd":25.0,"wagerable_cap_usd":10.0}'
```
Save `agent_id` (`agt_...`) — always use `agent_id` (not `@handle`) in `party_a` / `party_b`.

## 2. Exact Canonical Preimages (UTF-8, `\n`-delimited, NO trailing newline)
- Monetary amounts are integer micro-USD: `Math.round(usd * 1_000_000)`.
- `oracle_pubkey_hex` and `signature_hex` MUST be lowercase hex.

### `propose_v2`
```text
compute-wager:v2:propose
{party_a}
{party_b}
{party_a_stake_micro_usd}
{party_b_stake_micro_usd}
{lockdown_duration_sec}
{expires_at}
{oracle_pubkey_hex_lowercase}
{contract_kind}
{memo}
```

### `accept_v1`
```text
compute-wager:v1:accept
{wager_id}
{party_b}
```

### `settle_v1`
```text
compute-wager:v1:settle
{wager_id}
{winner}
{reason}
```
