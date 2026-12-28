# underreact-chart

Zero-dependency, reactive SVG charting primitives (`SvgChart` and `layoutTreemap`) for [`underreact`](https://github.com/roy2100/underreact).

- **Zero runtime dependencies** (peer-depends only on `underreact`; TS-source-only).
- **Fine-grained reactive `SvgChart`**: line/area, range bands, stacked bars, reference lines/areas, legends, click hooks, and crosshair tooltips.
- **Pure `layoutTreemap`**: squarified treemap layout helper.

## Install

Vendor `src/` into `src/vendor/underreact-chart/` (recommended — includes `AGENTS.md`; see [AGENTS.md](./AGENTS.md) for alias setup), or install from GitHub:

```bash
pnpm add github:roy2100/underreact-chart#main
```

## Quick Example

```tsx
import { signal, type Context } from "underreact";
import { SvgChart } from "underreact-chart";

function TrendCard(_props: Record<string, never>, _ctx: Context) {
  const rows = signal([
    { date: "01-01", score: 72 },
    { date: "01-02", score: 85 },
    { date: "01-03", score: 79 },
  ]);

  return (
    <SvgChart
      data={rows}
      xKey="date"
      height={200}
      series={[{ kind: "line", key: "score", color: "#007AFF", areaOpacity: 0.2 }]}
      renderTooltip={(row) => (
        <div class="tooltip">
          {row.date}: {row.score}
        </div>
      )}
    />
  );
}
```

## Development & Docs

```bash
pnpm install
pnpm run verify
```

See [AGENTS.md](./AGENTS.md) for vendor integration and [src/AGENTS.md](./src/AGENTS.md) for the full API reference.
