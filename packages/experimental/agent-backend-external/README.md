---
description: "Optional Pi and ZCode session execution backends over stdio external runtimes."
kind: "package-reference"
---

# @deepseek-ai/dsh-experimental-agent-backend-external

English | [中文](README.zh.md)

## Summary

When a session binds to Pi or ZCode instead of the default DSH loop, this plugin supplies `ctx.externalAgentLoop` and drives turns through a line-delimited JSON stdio bridge. DSH sessions keep using `ReactLoopAgent`; mount this package only when Pi or ZCode backends should actually run.

## Table of Contents

- [Use this package](#use-this-package)
- [Environment](#environment)
- [Known limitations](#known-limitations)
- [Dev Note](#dev-note)

-----

<a id="use-this-package"></a>
## Use this package

1. Mount `@deepseek-ai/dsh-experimental-agent-backend-external` in the Cordis profile together with `@deepseek-ai/dsh-agent-preset-registry` (for backend selection and projections).
2. Register Pi/ZCode backends through the preset registry catalog, then call `selectBackend` before the first turn (Composer chip or `@Remote('selectBackend')`).
3. Ensure the upstream runtime command is on `PATH` (see `EXTERNAL_RUNTIME_UPSTREAMS` in `@deepseek-ai/dsh-agent-preset-registry`) or override the spawn command in plugin config when supported.

This experimental API ships with no stability promise. The current bridge accepts prompts and logs a placeholder assistant message; full Pi/ZCode protocol work lives in later milestones.

<a id="environment"></a>
## Environment

| Variable | Role |
| --- | --- |
| _(none required)_ | Upstream defaults come from the preset registry catalog. |

<a id="known-limitations"></a>
## Known limitations

- Not wired into the default `web-app` bundle; profiles must mount the plugin explicitly.
- Stdio protocol coverage is minimal (session start + `session/prompt`); no tool streaming yet.
- Switching backend after the first turn is rejected by the preset registry.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

This Dev Note is working context for maintainers and is explicitly non-authoritative.

Package path: `packages/experimental/agent-backend-external`. Run repo `pnpm run typecheck` and `packages/core/agent-loop/tests/backend-routing.spec.ts` when changing the external loop seam or `RoutedSessionLoopAgent`.

</details>