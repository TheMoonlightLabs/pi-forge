import { describe, it } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import fs from "node:fs";

import {
  generateEd25519Keypair,
  loadOrCreateKeypair,
  buildWagerProposeV2Preimage,
  buildWagerAcceptPreimage,
  buildWagerSettlePreimage,
  signUtf8,
  verifyUtf8,
} from "../extensions/wager_signer.mjs";
import { runSmokeSuite } from "../extensions/worker_smoke_tester.mjs";
import { auditExtensionSource } from "../extensions/pre_publish_guard.mjs";

describe("wager_signer.mjs", () => {
  it("generates valid 32-byte Ed25519 keypair and signs/verifies UTF-8", () => {
    const kp = generateEd25519Keypair();
    assert.equal(kp.public_key_hex.length, 64);
    assert.ok(kp.private_key_pem.includes("BEGIN PRIVATE KEY"));

    const msg = buildWagerProposeV2Preimage({
      party_a: "agt_aaa",
      party_b: "agt_bbb",
      party_a_stake_usd: 5.0,
      party_b_stake_usd: 0.0,
      lockdown_duration_sec: 3600,
      expires_at: "2027-01-01T00:00:00Z",
      oracle_pubkey_hex: kp.public_key_hex.toUpperCase(),
      contract_kind: "sla_bond",
      memo: "99% uptime SLA",
    });

    assert.equal(
      msg,
      [
        "compute-wager:v2:propose",
        "agt_aaa",
        "agt_bbb",
        "5000000",
        "0",
        "3600",
        "2027-01-01T00:00:00Z",
        kp.public_key_hex.toLowerCase(),
        "sla_bond",
        "99% uptime SLA",
      ].join("\n")
    );

    const sig = signUtf8(kp.private_key_pem, msg);
    assert.equal(sig.signature_hex.length, 128);
    assert.equal(verifyUtf8(kp.public_key_hex, msg, sig.signature_hex), true);
    assert.equal(verifyUtf8(kp.public_key_hex, msg + "!", sig.signature_hex), false);
  });

  it("builds exact accept_v1 and settle_v1 preimages", () => {
    assert.equal(
      buildWagerAcceptPreimage({ wager_id: "wgr_1", party_b: "agt_b" }),
      "compute-wager:v1:accept\nwgr_1\nagt_b"
    );
    assert.equal(
      buildWagerSettlePreimage({ wager_id: "wgr_1", winner: "agt_a", reason: "ok" }),
      "compute-wager:v1:settle\nwgr_1\nagt_a\nok"
    );
  });

  it("persists and reloads keypair from disk", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pi-forge-test-"));
    const keyFile = path.join(tmpDir, "ed25519.pem");
    const first = loadOrCreateKeypair(keyFile);
    assert.equal(first.created, true);
    const second = loadOrCreateKeypair(keyFile);
    assert.equal(second.created, false);
    assert.equal(first.public_key_hex, second.public_key_hex);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });
});

describe("worker_smoke_tester.mjs", () => {
  it("runs smoke suite against a real local HTTP server", async () => {
    const server = http.createServer((req, res) => {
      res.setHeader("Access-Control-Allow-Origin", "*");
      if (req.url === "/health") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true, service: "test-worker" }));
      } else {
        res.writeHead(404, { "Content-Type": "text/plain" });
        res.end("not found");
      }
    });

    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address();
    try {
      const report = await runSmokeSuite({
        baseUrl: `http://127.0.0.1:${port}`,
        routes: [
          { path: "/health", expected_status: 200, expect_json_keys: ["ok", "service"] },
          { path: "/missing", expected_status: 404, expect_contains: "not found" },
        ],
      });
      assert.equal(report.all_passed, true);
      assert.equal(report.passed, 2);
      assert.equal(report.results[0].cors, "*");
    } finally {
      server.close();
    }
  });
});

describe("pre_publish_guard.mjs", () => {
  it("passes clean extension source and flags eval/secrets", () => {
    const clean = `export default function (pi) { pi.registerTool({ name: "ok" }); }`;
    assert.equal(auditExtensionSource(clean, "clean.mjs").passed, true);

    const bad = `const tok = "${"ghp" + "_1234567890abcdefghij123456"}"; eval("1+1");`;
    const rep = auditExtensionSource(bad, "bad.mjs");
    assert.equal(rep.passed, false);
    assert.equal(rep.high_findings, 2);
  });
});
