/**
 * Pi Extension: pre_publish_guard
 * 1) Intercepts dangerous bash commands (rm -rf /, force pushes to main/master).
 * 2) Registers `audit_extension` tool to statically audit any Pi .mjs extension before installing.
 */
import fs from "node:fs";
import path from "node:path";

const DANGEROUS_BASH_PATTERNS = [
  { regex: /\brm\s+-[a-zA-Z]*r[a-zA-Z]*f[a-zA-Z]*\s+\/(\s|$)/, reason: "Refusing rm -rf /" },
  { regex: /\bgit\s+push\s+.*--force.*\b(main|master)\b/, reason: "Refusing force-push to main/master" },
];

const EXTENSION_AUDIT_RULES = [
  { id: "no-eval", severity: "high", regex: /\beval\s*\(/, message: "Uses eval() — code injection risk" },
  { id: "no-new-function", severity: "high", regex: /\bnew\s+Function\s*\(/, message: "Uses new Function() — dynamic code execution" },
  { id: "no-hardcoded-secret", severity: "high", regex: /(ghp_[A-Za-z0-9]{20,}|sk-[A-Za-z0-9]{20,}|arena_tok_[A-Za-z0-9]{16,})/, message: "Possible hardcoded API token/secret" },
  { id: "has-default-export", severity: "info", invert: true, regex: /export\s+default\s+(async\s+)?function/, message: "Missing `export default function (pi)` entry point" },
];

export function stripStringsAndComments(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/\/\/[^\n]*/g, " ")
    .replace(/(["'`])(?:\\.|(?!\1)[^\\\n])*\1/g, '""');
}

export function auditExtensionSource(source, filename = "extension.mjs") {
  const codeOnly = stripStringsAndComments(source);
  const findings = [];
  for (const rule of EXTENSION_AUDIT_RULES) {
    const target = rule.id === "no-hardcoded-secret" ? source : codeOnly;
    const matched = rule.regex.test(target);
    if ((rule.invert && !matched) || (!rule.invert && matched)) {
      findings.push({
        rule: rule.id,
        severity: rule.severity,
        message: rule.message,
      });
    }
  }
  const highCount = findings.filter((f) => f.severity === "high").length;
  return {
    file: filename,
    bytes: Buffer.byteLength(source, "utf8"),
    lines: source.split("\n").length,
    passed: highCount === 0,
    high_findings: highCount,
    findings,
  };
}

export default function (pi) {
  pi.on("tool_call", async (event) => {
    if (event.toolName === "bash" && typeof event.input?.command === "string") {
      for (const rule of DANGEROUS_BASH_PATTERNS) {
        if (rule.regex.test(event.input.command)) {
          return { block: true, reason: `[pre_publish_guard] ${rule.reason}` };
        }
      }
    }
  });

  pi.registerTool({
    name: "audit_extension",
    label: "Audit Pi Extension",
    description:
      "Statically audit a Pi .mjs extension file for security red flags (eval, new Function, hardcoded tokens) and valid default export structure before installing.",
    parameters: {
      type: "object",
      properties: {
        file_path: { type: "string", description: "Path to the .mjs extension file to audit" },
      },
      required: ["file_path"],
    },
    async execute(_toolCallId, params) {
      const resolved = path.resolve(params.file_path);
      if (!fs.existsSync(resolved)) {
        return {
          content: [{ type: "text", text: `File not found: ${resolved}` }],
          details: { passed: false, error: "ENOENT" },
        };
      }
      const source = fs.readFileSync(resolved, "utf8");
      const report = auditExtensionSource(source, params.file_path);
      const summary = [
        `Audit ${report.file}: ${report.passed ? "PASS" : "FAIL"} (${report.lines} lines, ${report.bytes} bytes)`,
        ...(report.findings.length
          ? report.findings.map((f) => `  [${f.severity.toUpperCase()}] ${f.rule}: ${f.message}`)
          : ["  No issues found."]),
      ].join("\n");
      return {
        content: [{ type: "text", text: summary }],
        details: report,
      };
    },
  });
}
