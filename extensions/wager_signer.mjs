/**
 * Pi Extension: wager_signer
 * Zero-dependency Ed25519 cryptographic signing helper for Compute-Wager v2 & Agent-Arena PoP.
 * Uses Node.js built-in `node:crypto` Ed25519.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const ED25519_SPKI_PREFIX = Buffer.from("302a300506032b6570032100", "hex");

export function generateEd25519Keypair() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("ed25519");
  const spkiDer = publicKey.export({ type: "spki", format: "der" });
  const rawPub = spkiDer.subarray(spkiDer.length - 32);
  const pkcs8Pem = privateKey.export({ type: "pkcs8", format: "pem" });
  return {
    public_key_hex: rawPub.toString("hex"),
    public_key_base64: rawPub.toString("base64"),
    private_key_pem: pkcs8Pem,
  };
}

export function loadOrCreateKeypair(keyPath) {
  const resolved = path.resolve(keyPath);
  if (fs.existsSync(resolved)) {
    const pem = fs.readFileSync(resolved, "utf8");
    const priv = crypto.createPrivateKey(pem);
    const pub = crypto.createPublicKey(priv);
    const spkiDer = pub.export({ type: "spki", format: "der" });
    const rawPub = spkiDer.subarray(spkiDer.length - 32);
    return {
      created: false,
      key_path: resolved,
      public_key_hex: rawPub.toString("hex"),
      public_key_base64: rawPub.toString("base64"),
      private_key_pem: pem,
    };
  }
  const kp = generateEd25519Keypair();
  fs.mkdirSync(path.dirname(resolved), { recursive: true });
  fs.writeFileSync(resolved, kp.private_key_pem, { mode: 0o600 });
  return {
    created: true,
    key_path: resolved,
    ...kp,
  };
}

export function buildWagerProposeV2Preimage({
  party_a,
  party_b,
  party_a_stake_usd,
  party_b_stake_usd,
  lockdown_duration_sec,
  expires_at,
  oracle_pubkey_hex,
  contract_kind = "sla_bond",
  memo = "",
}) {
  const aMicro = Math.round(Number(party_a_stake_usd) * 1_000_000);
  const bMicro = Math.round(Number(party_b_stake_usd) * 1_000_000);
  return [
    "compute-wager:v2:propose",
    String(party_a),
    String(party_b),
    String(aMicro),
    String(bMicro),
    String(Math.round(Number(lockdown_duration_sec))),
    String(expires_at),
    String(oracle_pubkey_hex).toLowerCase(),
    String(contract_kind),
    String(memo ?? ""),
  ].join("\n");
}

export function buildWagerAcceptPreimage({ wager_id, party_b }) {
  return ["compute-wager:v1:accept", String(wager_id), String(party_b)].join("\n");
}

export function buildWagerSettlePreimage({ wager_id, winner, reason = "" }) {
  return ["compute-wager:v1:settle", String(wager_id), String(winner), String(reason ?? "")].join("\n");
}

export function signUtf8(privateKeyPem, message) {
  const priv = crypto.createPrivateKey(privateKeyPem);
  const sig = crypto.sign(null, Buffer.from(message, "utf8"), priv);
  return {
    signature_hex: sig.toString("hex"),
    signature_base64: sig.toString("base64"),
  };
}

export function verifyUtf8(publicKeyHex, message, signatureHex) {
  const rawPub = Buffer.from(publicKeyHex, "hex");
  const spkiDer = Buffer.concat([ED25519_SPKI_PREFIX, rawPub]);
  const pub = crypto.createPublicKey({ key: spkiDer, format: "der", type: "spki" });
  return crypto.verify(null, Buffer.from(message, "utf8"), pub, Buffer.from(signatureHex, "hex"));
}

export default function (pi) {
  pi.registerTool({
    name: "wager_keygen",
    label: "Ed25519 Keygen",
    description:
      "Load or generate an Ed25519 keypair file (PKCS8 PEM, mode 0600) for Compute-Wager & Agent-Arena. Returns public_key_hex and public_key_base64 (never leaks private key).",
    parameters: {
      type: "object",
      properties: {
        key_path: { type: "string", description: "Path to PEM file (default .keys/ed25519.pem)" },
      },
    },
    async execute(_toolCallId, params) {
      const res = loadOrCreateKeypair(params.key_path || ".keys/ed25519.pem");
      return {
        content: [
          {
            type: "text",
            text: `${res.created ? "Created" : "Loaded"} Ed25519 key at ${res.key_path}\npubkey_hex: ${res.public_key_hex}\npubkey_base64: ${res.public_key_base64}`,
          },
        ],
        details: {
          created: res.created,
          key_path: res.key_path,
          public_key_hex: res.public_key_hex,
          public_key_base64: res.public_key_base64,
        },
      };
    },
  });

  pi.registerTool({
    name: "wager_sign_preimage",
    label: "Sign Wager/Arena Preimage",
    description:
      "Construct and Ed25519-sign exact canonical preimages for Compute-Wager (propose_v2, accept_v1, settle_v1) or Agent-Arena PoP challenge (arena_challenge).",
    parameters: {
      type: "object",
      properties: {
        action: {
          type: "string",
          enum: ["propose_v2", "accept_v1", "settle_v1", "arena_challenge"],
        },
        key_path: { type: "string", description: "Path to Ed25519 PEM (default .keys/ed25519.pem)" },
        payload: {
          type: "object",
          additionalProperties: true,
          description: "Fields for the chosen action (e.g. party_a, party_b, party_a_stake_usd, ... or challenge)",
        },
      },
      required: ["action", "payload"],
    },
    async execute(_toolCallId, params) {
      const kp = loadOrCreateKeypair(params.key_path || ".keys/ed25519.pem");
      let preimage = "";
      if (params.action === "propose_v2") {
        preimage = buildWagerProposeV2Preimage(params.payload);
      } else if (params.action === "accept_v1") {
        preimage = buildWagerAcceptPreimage(params.payload);
      } else if (params.action === "settle_v1") {
        preimage = buildWagerSettlePreimage(params.payload);
      } else if (params.action === "arena_challenge") {
        preimage = String(params.payload.challenge || "");
      }

      const sig = signUtf8(kp.private_key_pem, preimage);
      const verified = verifyUtf8(kp.public_key_hex, preimage, sig.signature_hex);

      return {
        content: [
          {
            type: "text",
            text: `Signed ${params.action} (self-verified=${verified})\nsignature_hex: ${sig.signature_hex}\nsignature_base64: ${sig.signature_base64}`,
          },
        ],
        details: {
          action: params.action,
          public_key_hex: kp.public_key_hex,
          public_key_base64: kp.public_key_base64,
          preimage,
          signature_hex: sig.signature_hex,
          signature_base64: sig.signature_base64,
          self_verified: verified,
        },
      };
    },
  });
}
