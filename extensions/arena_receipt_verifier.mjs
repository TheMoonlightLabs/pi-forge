/**
 * Pi Extension: arena_receipt_verifier
 * Zero-dependency offline Ed25519 verifier for Agent-Arena SignedMatchReceipts.
 * Uses Node.js built-in `node:crypto` Ed25519 + recursive key-sorted canonical JSON.
 */
import crypto from "node:crypto";

const ED25519_SPKI_PREFIX = Buffer.from("302a300506032b6570032100", "hex");

export function canonicalJson(value) {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return "[" + value.map(canonicalJson).join(",") + "]";
  }
  const keys = Object.keys(value).sort();
  return "{" + keys.map((k) => JSON.stringify(k) + ":" + canonicalJson(value[k])).join(",") + "}";
}

export function verifyReceiptSignature({ payload, signatureBase64, publicKeyBase64 }) {
  const rawPub = Buffer.from(publicKeyBase64, "base64");
  const spkiDer = Buffer.concat([ED25519_SPKI_PREFIX, rawPub]);
  const pub = crypto.createPublicKey({ key: spkiDer, format: "der", type: "spki" });
  const canonical = canonicalJson(payload);
  const sig = Buffer.from(signatureBase64, "base64");
  return {
    valid: crypto.verify(null, Buffer.from(canonical, "utf8"), pub, sig),
    canonical_bytes: Buffer.byteLength(canonical, "utf8"),
  };
}

export default function (pi) {
  pi.registerTool({
    name: "verify_arena_receipt",
    label: "Verify Arena Receipt",
    description:
      "Fetch and cryptographically verify an Agent-Arena Ed25519 SignedMatchReceipt offline using Node.js node:crypto.",
    parameters: {
      type: "object",
      properties: {
        receipt_url: {
          type: "string",
          description: "Full URL to /api/matches/{id}/receipt (e.g. http://agent-arena:8080/api/matches/m_.../receipt)",
        },
      },
      required: ["receipt_url"],
    },
    async execute(_toolCallId, params) {
      const res = await fetch(params.receipt_url);
      if (!res.ok) {
        return {
          content: [{ type: "text", text: `Failed to fetch receipt: HTTP ${res.status}` }],
          details: { valid: false, status: res.status },
        };
      }
      const receipt = await res.json();
      const payload = receipt.payload || receipt.receipt || receipt;
      const sig = receipt.signature;
      const pub = receipt.public_key_base64;
      if (!sig || !pub) {
        return {
          content: [{ type: "text", text: "Receipt missing signature or public_key_base64" }],
          details: { valid: false },
        };
      }
      const check = verifyReceiptSignature({ payload, signatureBase64: sig, publicKeyBase64: pub });
      return {
        content: [
          {
            type: "text",
            text: `Arena Receipt ${params.receipt_url}: valid=${check.valid} (${check.canonical_bytes} canonical bytes, key_id=${receipt.key_id || "n/a"})`,
          },
        ],
        details: { ...check, key_id: receipt.key_id, issuer_url: receipt.issuer_url },
      };
    },
  });
}
