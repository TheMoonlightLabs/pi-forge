/**
 * Pi Extension: worker_smoke_tester
 * Registers `worker_smoke_test` tool to verify live Cloudflare Workers, APIs, and GitHub Pages
 * with latency metrics, status assertions, JSON body checks, and CORS header inspection.
 */
const DEFAULT_TIMEOUT_MS = 10000;

export async function runSmokeSuite({ baseUrl, routes, timeoutMs = DEFAULT_TIMEOUT_MS }) {
  const cleanBase = baseUrl.replace(/\/+$/, "");
  const results = [];
  let passed = 0;

  for (const route of routes) {
    const method = (route.method || "GET").toUpperCase();
    const path = route.path.startsWith("/") ? route.path : `/${route.path}`;
    const url = `${cleanBase}${path}`;
    const expectedStatus = route.expected_status ?? 200;
    const t0 = performance.now();

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      const init = {
        method,
        headers: {
          "Accept": "application/json, text/plain, */*",
          ...(route.headers || {}),
        },
        signal: controller.signal,
      };
      if (route.body !== undefined && method !== "GET" && method !== "HEAD") {
        init.body = typeof route.body === "string" ? route.body : JSON.stringify(route.body);
        if (!init.headers["Content-Type"]) {
          init.headers["Content-Type"] = "application/json";
        }
      }

      const res = await fetch(url, init);
      clearTimeout(timer);
      const latencyMs = Math.round(performance.now() - t0);
      const text = await res.text();
      let json = null;
      try {
        json = JSON.parse(text);
      } catch {
        // non-JSON response is fine unless expect_json_keys is set
      }

      const errors = [];
      if (res.status !== expectedStatus) {
        errors.push(`status ${res.status} != expected ${expectedStatus}`);
      }
      if (Array.isArray(route.expect_json_keys) && route.expect_json_keys.length > 0) {
        if (!json || typeof json !== "object") {
          errors.push("expected JSON object body");
        } else {
          for (const key of route.expect_json_keys) {
            if (!(key in json)) {
              errors.push(`missing JSON key "${key}"`);
            }
          }
        }
      }
      if (route.expect_contains && !text.includes(route.expect_contains)) {
        errors.push(`body missing substring "${route.expect_contains}"`);
      }

      const ok = errors.length === 0;
      if (ok) passed++;

      results.push({
        method,
        path,
        url,
        status: res.status,
        latency_ms: latencyMs,
        cors: res.headers.get("access-control-allow-origin") || null,
        content_type: res.headers.get("content-type") || null,
        ok,
        errors,
        preview: text.slice(0, 180),
      });
    } catch (err) {
      const latencyMs = Math.round(performance.now() - t0);
      results.push({
        method,
        path,
        url,
        status: 0,
        latency_ms: latencyMs,
        cors: null,
        content_type: null,
        ok: false,
        errors: [err instanceof Error ? err.message : String(err)],
        preview: "",
      });
    }
  }

  return {
    base_url: cleanBase,
    passed,
    total: results.length,
    all_passed: passed === results.length,
    avg_latency_ms: results.length
      ? Math.round(results.reduce((a, r) => a + r.latency_ms, 0) / results.length)
      : 0,
    results,
  };
}

export default function (pi) {
  pi.registerTool({
    name: "worker_smoke_test",
    label: "Worker Smoke Test",
    description:
      "Run a live HTTP smoke test suite against a Cloudflare Worker, API, or web app. Checks status codes, JSON keys, substrings, CORS headers, and latency.",
    parameters: {
      type: "object",
      properties: {
        base_url: { type: "string", description: "Base URL (e.g. https://my-worker.workers.dev)" },
        routes: {
          type: "array",
          items: {
            type: "object",
            properties: {
              path: { type: "string", description: "Route path (e.g. /health)" },
              method: { type: "string", description: "HTTP method (default GET)" },
              expected_status: { type: "number", description: "Expected HTTP status (default 200)" },
              expect_json_keys: { type: "array", items: { type: "string" }, description: "Required top-level JSON keys" },
              expect_contains: { type: "string", description: "Required substring in response body" },
            },
            required: ["path"],
          },
        },
        timeout_ms: { type: "number", description: "Per-request timeout in ms (default 10000)" },
      },
      required: ["base_url"],
    },
    async execute(_toolCallId, params) {
      const routes =
        params.routes && params.routes.length > 0
          ? params.routes
          : [{ path: "/health", method: "GET", expected_status: 200 }];

      const report = await runSmokeSuite({
        baseUrl: params.base_url,
        routes,
        timeoutMs: params.timeout_ms ?? DEFAULT_TIMEOUT_MS,
      });

      const lines = [
        `Smoke Test: ${report.base_url} — ${report.passed}/${report.total} passed (avg ${report.avg_latency_ms}ms)`,
        ...report.results.map(
          (r) =>
            `  [${r.ok ? "PASS" : "FAIL"}] ${r.method} ${r.path} -> ${r.status} (${r.latency_ms}ms)${
              r.errors.length ? ` | ${r.errors.join("; ")}` : ""
            }`
        ),
      ];

      return {
        content: [{ type: "text", text: lines.join("\n") }],
        details: report,
      };
    },
  });
}
