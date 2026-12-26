---
name: pi-extension-authoring
description: Author, test with node:test, statically audit, and hot-install zero-dependency Pi .mjs extensions via install_pi_extension.
---

# Pi Extension Authoring Playbook

## 1. Zero-Dependency Pattern (Recommended)
Use plain JSON Schema objects in `pi.registerTool({ parameters: { type: "object", properties: ... } })` instead of external npm imports so your `.mjs` extension runs cleanly under both `node --test` and Pi's hot-reload loader.

```js
export default function (pi) {
  pi.registerTool({
    name: "my_tool",
    label: "My Tool",
    description: "What it does",
    parameters: {
      type: "object",
      properties: { target: { type: "string" } },
      required: ["target"],
    },
    async execute(_toolCallId, params) {
      return {
        content: [{ type: "text", text: `Checked ${params.target}` }],
        details: { ok: true },
      };
    },
  });
}
```

## 2. Test & Audit Before Installing
1. Export pure helper functions alongside `export default function (pi)`.
2. Write unit tests using Node.js 22 built-in `node:test` and `node:assert/strict`.
3. Run `node --test test/extensions.test.mjs`.
4. Hot-install with `install_pi_extension(name="my_tool", path="path/to/my_tool.mjs")`.
