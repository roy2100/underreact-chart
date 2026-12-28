# underreact-chart — Agent Guide

Zero-dependency, reactive SVG charting primitives for `underreact`.

## Exports

- **`SvgChart<T>`** (`svg.ts`): reactive SVG chart supporting line/area series, range bands, stacked bars, reference lines/areas, legends, click handlers, and pointer/touch crosshair tooltips.
- **`layoutTreemap<T>(items, getValue, width, height)`** (`treemap.ts`): pure squarified treemap layout returning `TreemapRect<T>[]`. Filters non-positive / non-finite values and sorts descending by value.

## Reactive vs Static Props (`SvgChartProps<T>`)

- **Reactive (`MaybeReactive<T>` — plain value, `ReadonlySignal<T>`, or `() => T`)**: `data`, `width`, `height`, `xDomain`, `xTicks`, `yDomain`, `yTicks`, `series`, `refLines`, `refAreas`, `showLegend`, `class` / `className`.
  - Hover state is isolated from `chartState`, so pointer moves do not recompute scales or SVG paths.
  - Changing `data` clears the active hover index automatically.
- **Static (read once on mount)**: `xKey`, `xScale`, `xFormatter`, `yFormatter`, `yUnit`, `yWidth`, `padRight`, `padTop`, `padBottom`, `gridColor`, `tickColor`, `crosshairColor`, `legendColor`, `tickClass`, `renderTooltip`, `onClick`.

## Series Types (`ChartSeries<T>`)

- `kind: "line"`: smooth `"monotone"` (default) or `"linear"` path; optional `areaOpacity` (vertical gradient fill to baseline), `strokeDasharray`, `connectNulls`, `dot` (`boolean | fn`), `activeDot` (`false` to hide), `endLabel`.
- `kind: "range"`: shaded band from `[min, max]` tuple values at `row[key]`.
- `kind: "bar"`: stacked bars centered on each x-slot (positive values stack upward from 0, negative downward); supports per-bar `fill` and `barProps` callbacks.

## Scales, Domains & Padding (IMPORTANT)

- **Default margins**: `padTop = 10`, `padBottom = 26` (reserves space for X-axis tick labels), `padRight = 24`, `yWidth` auto-sized from formatted Y ticks (`40..82px`).
- **Y-axis domain (`yDomain`)**: `[YDomainBound, YDomainBound]` where each bound is `number | "auto" | "dataMin" | "dataMax"`.
  - `"auto"` / omitted expands to nice rounded tick multiples (`computeNiceScale`).
  - `"dataMin"` / `"dataMax"` pins tightly to the actual data extremes (with automatic symmetric padding when all points are equal).
  - If `yTicks` (>= 2 ticks) is passed without numeric `yDomain` bounds, `yTicks[0]` and `yTicks[last]` define the domain.
- **Sparklines / axis-less charts**: ALWAYS pass `padTop={2} padBottom={2}` (or `0`) together with `yWidth={0} padRight={0}` and `gridColor="transparent" tickColor="transparent" xFormatter={() => ""} yFormatter={() => ""}`. Otherwise the default `padTop = 10` and `padBottom = 26` consume 36px of height and flatten short charts. Add `yDomain={["dataMin", "dataMax"]}` when tight vertical scaling is desired.
- **X-axis scale (`xScale`)**: `"index"` (default, evenly spaced) or `"linear"` (numeric `xKey` with optional `xDomain` and `xTicks`).
- **Reference overlays**: `refLines` only expand the Y domain when `extendDomain: true` (default `false`); lines outside `[yMin - 10%, yMax + 10%]` are omitted. `refAreas` clamp to the visible plot box.

## Tooltips & Testing Notes

- `renderTooltip(row, index)` renders inside a `position: absolute; pointer-events: none` container that flips left past 62% width. Return `null` to suppress.
- Width is measured via `clientWidth` + `ResizeObserver` unless a positive `width` prop is provided. In JSDOM / Happy-DOM tests, pass `width={...}` or mock `HTMLElement.prototype.clientWidth` so the `<svg>` renders.
