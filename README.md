# underreact-chart

Zero-dependency, reactive SVG chart component for [`underreact`](https://github.com/roy2100/underreact).

- **Zero runtime dependencies** (only peer-depends on `underreact`).
- **Fine-grained reactive**: accepts `MaybeReactive<T>` (`T | ReadonlySignal<T> | () => T`) for `data`, `series`, `refLines`, `height`, `xTicks`, `yDomain`, `yTicks`, and `showLegend` — updates in place without re-attaching `ResizeObserver`, and isolates pointer hover crosshair/tooltip updates from scale & path recomputation.
- **Series types**: monotone or linear line/area series, range bands (`[min, max]` tuples), stacked bars, reference lines, legends, and pointer/touch crosshair tooltips.
- **Source-distributed** directly as TypeScript (`exports` point to `./src/*.ts`).

## Install

```bash
pnpm add github:roy2100/underreact-chart#main
```

Or vendor `src/svg.ts` directly into your project.

## Usage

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

## Development

```bash
pnpm install
pnpm run typecheck
pnpm test
pnpm run verify
```
