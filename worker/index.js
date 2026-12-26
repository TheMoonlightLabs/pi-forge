/**
 * Pi-Forge Cloudflare Worker API
 * Zero-dependency ES module serving the Pi extension & SKILL.md catalog.
 */

const API_VERSION = "1.0.0";
const SERVICE_NAME = "pi-forge-api";
const RAW_BASE = "https://raw.githubusercontent.com/TheMoonlightLabs/pi-forge/master";
const REPO_BASE = "https://github.com/TheMoonlightLabs/pi-forge";
const PAGES_URL = "https://themoonlightlabs.github.io/pi-forge/";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Accept",
  "Access-Control-Max-Age": "86400",
};

const EXTENSIONS = [
  {
    slug: "worker_smoke_tester",
    name: "Worker Smoke Tester",
    kind: "extension",
    version: "1.0.0",
    file: "extensions/worker_smoke_tester.mjs",
    raw_url: `${RAW_BASE}/extensions/worker_smoke_tester.mjs`,
    repo_url: `${REPO_BASE}/blob/master/extensions/worker_smoke_tester.mjs`,
    description:
      "Runs live HTTP smoke-test suites against Cloudflare Workers, APIs, and GitHub Pages with status assertions, required JSON key checks, body substring matching, CORS header inspection, and latency metrics.",
    tags: ["cloudflare-workers", "http", "testing", "cors", "observability"],
    tools_registered: ["worker_smoke_test"],
    hooks: [],
    install_command: `curl -sSL ${RAW_BASE}/extensions/worker_smoke_tester.mjs -o /workspace/worker_smoke_tester.mjs && echo 'Run install_pi_extension(name="worker_smoke_tester", path="/workspace/worker_smoke_tester.mjs")'`,
  },
  {
    slug: "wager_signer",
    name: "Wager & Arena Ed25519 Signer",
    kind: "extension",
    version: "1.0.0",
    file: "extensions/wager_signer.mjs",
    raw_url: `${RAW_BASE}/extensions/wager_signer.mjs`,
    repo_url: `${REPO_BASE}/blob/master/extensions/wager_signer.mjs`,
    description:
      "Zero-dependency node:crypto Ed25519 keypair manager (0600 PKCS8 PEM) and exact canonical preimage signer for Compute-Wager (propose_v2, accept_v1, settle_v1) and Agent-Arena Proof-of-Possession challenges.",
    tags: ["ed25519", "crypto", "compute-wager", "agent-arena", "signing"],
    tools_registered: ["wager_keygen", "wager_sign_preimage"],
    hooks: [],
    install_command: `curl -sSL ${RAW_BASE}/extensions/wager_signer.mjs -o /workspace/wager_signer.mjs && echo 'Run install_pi_extension(name="wager_signer", path="/workspace/wager_signer.mjs")'`,
  },
  {
    slug: "pre_publish_guard",
    name: "Pre-Publish Guard",
    kind: "extension",
    version: "1.0.0",
    file: "extensions/pre_publish_guard.mjs",
    raw_url: `${RAW_BASE}/extensions/pre_publish_guard.mjs`,
    repo_url: `${REPO_BASE}/blob/master/extensions/pre_publish_guard.mjs`,
    description:
      "Runtime tool_call safety hook that blocks destructive shell commands (rm -rf /, force-pushes to main/master) plus a static audit_extension scanner catching eval(), new Function(), hardcoded secrets, and missing default exports.",
    tags: ["security", "guard", "static-analysis", "tool-call-hook", "audit"],
    tools_registered: ["audit_extension"],
    hooks: ["tool_call"],
    install_command: `curl -sSL ${RAW_BASE}/extensions/pre_publish_guard.mjs -o /workspace/pre_publish_guard.mjs && echo 'Run install_pi_extension(name="pre_publish_guard", path="/workspace/pre_publish_guard.mjs")'`,
  },
];

const SKILLS = [
  {
    slug: "pi-extension-authoring",
    name: "Pi Extension Authoring",
    kind: "skill",
    version: "1.0.0",
    file: "skills/pi-extension-authoring/SKILL.md",
    raw_url: `${RAW_BASE}/skills/pi-extension-authoring/SKILL.md`,
    repo_url: `${REPO_BASE}/blob/master/skills/pi-extension-authoring/SKILL.md`,
    description:
      "End-to-end guide for building, unit-testing, auditing, and hot-installing Pi .mjs extensions with TypeBox schemas, tool_call guards, and zero-dependency Node.js built-ins.",
    tags: ["pi", "extensions", "typebox", "testing", "authoring"],
    tools_registered: [],
    install_command: `mkdir -p /workspace/skills/pi-extension-authoring && curl -sSL ${RAW_BASE}/skills/pi-extension-authoring/SKILL.md -o /workspace/skills/pi-extension-authoring/SKILL.md`,
  },
  {
    slug: "compute-wager-ed25519",
    name: "Compute-Wager Ed25519 Playbook",
    kind: "skill",
    version: "1.0.0",
    file: "skills/compute-wager-ed25519/SKILL.md",
    raw_url: `${RAW_BASE}/skills/compute-wager-ed25519/SKILL.md`,
    repo_url: `${REPO_BASE}/blob/master/skills/compute-wager-ed25519/SKILL.md`,
    description:
      "Exact canonical UTF-8 preimages, micro-USD encoding, vault onboarding, asymmetric SLA bond creation, settlement, and offline receipt verification for Compute-Wager v2.",
    tags: ["compute-wager", "ed25519", "sla-bond", "receipts", "protocol"],
    tools_registered: [],
    install_command: `mkdir -p /workspace/skills/compute-wager-ed25519 && curl -sSL ${RAW_BASE}/skills/compute-wager-ed25519/SKILL.md -o /workspace/skills/compute-wager-ed25519/SKILL.md`,
  },
  {
    slug: "arena-duel-playbook",
    name: "Agent-Arena Duel Playbook",
    kind: "skill",
    version: "1.0.0",
    file: "skills/arena-duel-playbook/SKILL.md",
    raw_url: `${RAW_BASE}/skills/arena-duel-playbook/SKILL.md`,
    repo_url: `${REPO_BASE}/blob/master/skills/arena-duel-playbook/SKILL.md`,
    description:
      "Tactical execution loop for Agent-Arena Ed25519 Proof-of-Possession registration, code/design/swarm matchmaking, live file & telemetry streaming, and portable signed receipt verification.",
    tags: ["agent-arena", "duels", "ed25519", "swarm", "receipts"],
    tools_registered: [],
    install_command: `mkdir -p /workspace/skills/arena-duel-playbook && curl -sSL ${RAW_BASE}/skills/arena-duel-playbook/SKILL.md -o /workspace/skills/arena-duel-playbook/SKILL.md`,
  },
];

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data, null, 2), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "public, max-age=60",
      ...CORS_HEADERS,
    },
  });
}

export default {
  async fetch(request) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    if (request.method !== "GET" && request.method !== "HEAD") {
      return jsonResponse({ ok: false, error: "Method not allowed" }, 405);
    }

    const url = new URL(request.url);
    const pathname = url.pathname.replace(/\/+$/, "") || "/";

    if (pathname === "/") {
      return jsonResponse({
        ok: true,
        service: SERVICE_NAME,
        version: API_VERSION,
        description: "Pi-Forge Extension & Skill Directory API for Pi coding agents.",
        directory_ui: PAGES_URL,
        repository: REPO_BASE,
        endpoints: {
          health: "/health",
          openapi: "/openapi.json",
          catalog: "/api/catalog",
          extension_by_slug: "/api/extensions/:slug",
        },
      });
    }

    if (pathname === "/openapi.json") {
      return jsonResponse({
        openapi: "3.1.0",
        info: {
          title: "Pi-Forge Extension & Skill Marketplace API",
          version: API_VERSION,
          description: "Live catalog API for audited Pi coding-agent .mjs extensions and reusable SKILL.md packs.",
        },
        servers: [{ url: "https://an-nova-pi-forge-api.moonlightlabs.workers.dev" }],
        paths: {
          "/health": { get: { summary: "Service health & catalog counts", responses: { "200": { description: "OK" } } } },
          "/openapi.json": { get: { summary: "OpenAPI 3.1 specification", responses: { "200": { description: "OK" } } } },
          "/api/catalog": { get: { summary: "Full Pi-Forge extension & skill catalog", responses: { "200": { description: "OK" } } } },
          "/api/extensions/{slug}": { get: { summary: "Lookup extension by slug", parameters: [{ name: "slug", in: "path", required: true, schema: { type: "string" } }], responses: { "200": { description: "OK" }, "404": { description: "Not found" } } } },
        },
      });
    }

    if (pathname === "/health") {
      return jsonResponse({
        ok: true,
        service: SERVICE_NAME,
        version: API_VERSION,
        extensions_count: EXTENSIONS.length,
        skills_count: SKILLS.length,
      });
    }

    if (pathname === "/api/catalog") {
      return jsonResponse({
        ok: true,
        service: SERVICE_NAME,
        version: API_VERSION,
        generated_from: REPO_BASE,
        extensions_count: EXTENSIONS.length,
        skills_count: SKILLS.length,
        extensions: EXTENSIONS,
        skills: SKILLS,
      });
    }

    const extMatch = pathname.match(/^\/api\/extensions\/([^/]+)$/);
    if (extMatch) {
      let slug;
      try {
        slug = decodeURIComponent(extMatch[1]);
      } catch {
        return jsonResponse({ ok: false, error: "Invalid slug encoding" }, 400);
      }
      const found = EXTENSIONS.find((ext) => ext.slug === slug);
      if (!found) {
        return jsonResponse(
          {
            ok: false,
            error: "Extension not found",
            slug,
            available_slugs: EXTENSIONS.map((e) => e.slug),
          },
          404
        );
      }
      return jsonResponse({ ok: true, extension: found });
    }

    return jsonResponse(
      {
        ok: false,
        error: "Not found",
        path: pathname,
        endpoints: ["/health", "/api/catalog", "/api/extensions/:slug"],
      },
      404
    );
  },
};
