# underreact-chart — Agent Usage Guide

Zero-dependency, reactive SVG charting primitives (`SvgChart` and `layoutTreemap`) for [`underreact`](https://github.com/roy2100/underreact).

## Documentation Map (Single Source of Truth)

The detailed API and usage guide lives directly inside `src/` so it travels automatically when vendored into host apps:

- **[`src/AGENTS.md`](./src/AGENTS.md)** — `SvgChart` & `layoutTreemap` exports, reactive vs static props, series types, scale/domain/padding rules (including axis-less sparklines), tooltips, and testing notes. **Read this before writing or modifying chart code.**

## Repo Verification (Developing `underreact-chart` itself)

- `pnpm run verify` — runs `typecheck` (`tsc --noEmit`) and `test` (`vitest run`).

## Vendor Integration

1. **Copy source**: Copy `underreact-chart/src/` into your project's `src/vendor/underreact-chart/` (includes `AGENTS.md` automatically).
2. **Host Project `AGENTS.md`**: Coding agents usually only auto-load nested `AGENTS.md` files when editing inside that folder. Reference the vendored guide in your project's root `AGENTS.md`:
   ```markdown
   This project uses vendored `underreact-chart`. Read `src/vendor/underreact-chart/AGENTS.md` before writing or modifying chart components.
   ```

`tsconfig.json`:
```json
{
  "compilerOptions": {
    "paths": {
      "underreact-chart/svg": ["./src/vendor/underreact-chart/svg.ts"],
      "underreact-chart/treemap": ["./src/vendor/underreact-chart/treemap.ts"],
      "underreact-chart": ["./src/vendor/underreact-chart/index.ts"]
    }
  }
}
```

`vite.config.ts` (longer subpath aliases MUST come before `"underreact-chart"`):
```ts
resolve: {
  alias: {
    "underreact-chart/svg": path.resolve(import.meta.dirname, "src/vendor/underreact-chart/svg.ts"),
    "underreact-chart/treemap": path.resolve(import.meta.dirname, "src/vendor/underreact-chart/treemap.ts"),
    "underreact-chart": path.resolve(import.meta.dirname, "src/vendor/underreact-chart/index.ts"),
  },
}
```
