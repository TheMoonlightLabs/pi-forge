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

export function canonicalizeRawJson(raw, omitTopLevelKeys = null) {
  let i = 0;
  const n = raw.length;
  const skipWs = () => {
    while (i < n && (raw[i] === " " || raw[i] === "\n" || raw[i] === "\r" || raw[i] === "\t")) i++;
  };
  const parseString = () => {
    const start = i++;
    while (i < n) {
      if (raw[i] === "\\") i += 2;
      else if (raw[i] === '"') { i++; break; }
      else i++;
    }
    return raw.slice(start, i);
  };
  const parseValue = (depth = 0) => {
    skipWs();
    const ch = raw[i];
    if (ch === '"') return parseString();
    if (ch === "{") {
      i++;
      const entries = [];
      skipWs();
      if (raw[i] === "}") { i++; return "{}"; }
      while (i < n) {
        skipWs();
        const kRaw = parseString();
        const k = JSON.parse(kRaw);
        skipWs();
        i++; // ':'
        const vRaw = parseValue(depth + 1);
        if (!(depth === 0 && omitTopLevelKeys && omitTopLevelKeys.has(k))) {
          entries.push([k, kRaw, vRaw]);
        }
        skipWs();
        if (raw[i] === ",") { i++; continue; }
        if (raw[i] === "}") { i++; break; }
      }
      entries.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
      return "{" + entries.map((e) => e[1] + ":" + e[2]).join(",") + "}";
    }
    if (ch === "[") {
      i++;
      const items = [];
      skipWs();
      if (raw[i] === "]") { i++; return "[]"; }
      while (i < n) {
        items.push(parseValue(depth + 1));
        skipWs();
        if (raw[i] === ",") { i++; continue; }
        if (raw[i] === "]") { i++; break; }
      }
      return "[" + items.join(",") + "]";
    }
    const start = i;
    while (i < n && !/[\s,\]\}]/.test(raw[i])) i++;
    return raw.slice(start, i);
  };
  return parseValue(0);
}

export function extractRawField(raw, fieldName) {
  let i = 0;
  const n = raw.length;
  const skipWs = () => { while (i < n && /\s/.test(raw[i])) i++; };
  const parseString = () => {
    const start = i++;
    while (i < n) {
      if (raw[i] === "\\") i += 2;
      else if (raw[i] === '"') { i++; break; }
      else i++;
    }
    return raw.slice(start, i);
  };
  const skipValue = () => {
    skipWs();
    const start = i;
    const ch = raw[i];
    if (ch === '"') { parseString(); return raw.slice(start, i); }
    if (ch === "{" || ch === "[") {
      let depth = 0;
      while (i < n) {
        if (raw[i] === '"') parseString();
        else {
          if (raw[i] === "{" || raw[i] === "[") depth++;
          else if (raw[i] === "}" || raw[i] === "]") { depth--; i++; if (depth === 0) break; continue; }
          i++;
        }
      }
      return raw.slice(start, i);
    }
    while (i < n && !/[\s,\]\}]/.test(raw[i])) i++;
    return raw.slice(start, i);
  };
  skipWs();
  if (raw[i] !== "{") return null;
  i++;
  while (i < n) {
    skipWs();
    if (raw[i] === "}") break;
    const k = JSON.parse(parseString());
    skipWs();
    i++; // ':'
    const vRaw = skipValue();
    if (k === fieldName) return vRaw;
    skipWs();
    if (raw[i] === ",") i++;
  }
  return null;
}

export function verifyReceiptSignature({ payload, rawPayload, signatureBase64, publicKeyBase64, omitKeys }) {
  const rawPub = Buffer.from(publicKeyBase64, "base64");
  const spkiDer = Buffer.concat([ED25519_SPKI_PREFIX, rawPub]);
  const pub = crypto.createPublicKey({ key: spkiDer, format: "der", type: "spki" });
  const omitSet = omitKeys ? new Set(omitKeys) : new Set(["signature"]);
  const canonical = rawPayload ? canonicalizeRawJson(rawPayload, omitSet) : canonicalJson(payload);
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
      const rawText = await res.text();
      const receipt = JSON.parse(rawText);
      const rawPayload = extractRawField(rawText, "payload") || extractRawField(rawText, "receipt") || rawText;
      const payload = receipt.payload || receipt.receipt || receipt;
      const sig = receipt.signature;
      const pub = receipt.public_key_base64;
      if (!sig || !pub) {
        return {
          content: [{ type: "text", text: "Receipt missing signature or public_key_base64" }],
          details: { valid: false },
        };
      }
      const check = verifyReceiptSignature({ payload, rawPayload, signatureBase64: sig, publicKeyBase64: pub, omitKeys: ["signature"] });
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
