import {
  computed,
  read,
  signal,
  type ChildValue,
  type Context,
  type MaybeReactive,
} from "underreact";
import { jsx, type JSX } from "underreact/jsx-runtime";

export type ChartCurve = "monotone" | "linear";
export type XScaleMode = "index" | "linear";
export type YDomainBound = number | "auto" | "dataMin" | "dataMax";

export interface LineSeries<T> {
  kind: "line";
  key: string;
  name?: string;
  color: string;
  colorHex?: string;
  strokeWidth?: number;
  strokeDasharray?: string;
  connectNulls?: boolean;
  areaOpacity?: number;
  curve?: ChartCurve;
  dot?: boolean | ((row: T, index: number) => { r?: number; fill: string } | null);
  activeDot?: { r?: number; fill?: string; stroke?: string; strokeWidth?: number } | false;
  endLabel?: (row: T, index: number) => string | null;
  legend?: boolean;
}

export interface RangeAreaSeries {
  kind: "range";
  key: string;
  name?: string;
  colorHex: string;
  opacity?: number;
  curve?: ChartCurve;
  legend?: boolean;
}

export interface StackedBarSeries<T = Record<string, unknown>> {
  kind: "bar";
  key: string;
  name: string;
  fill: string | ((row: T, index: number) => string);
  barProps?: (row: T, index: number) => Record<string, unknown> | undefined;
  legend?: boolean;
}

export type ChartSeries<T> = LineSeries<T> | RangeAreaSeries | StackedBarSeries<T>;

export interface RefLine {
  y: number;
  stroke: string;
  strokeDasharray?: string;
  strokeOpacity?: number;
  label?: string;
  labelColor?: string;
  extendDomain?: boolean;
}

export interface RefArea {
  x1?: number | string;
  x2?: number | string;
  y1?: number;
  y2?: number;
  fill: string;
  opacity?: number;
  stroke?: string;
}

export interface SvgChartProps<T extends Record<string, unknown>> {
  data: MaybeReactive<readonly T[]>;
  xKey: string;
  width?: MaybeReactive<number | undefined>;
  height?: MaybeReactive<number | undefined>;
  xScale?: XScaleMode;
  xDomain?: MaybeReactive<[number | "auto", number | "auto"] | undefined>;
  xTicks?: MaybeReactive<readonly (string | number)[] | undefined>;
  xFormatter?: (val: string) => string;
  yDomain?: MaybeReactive<[YDomainBound, YDomainBound] | undefined>;
  yTicks?: MaybeReactive<readonly number[] | undefined>;
  yFormatter?: (val: number) => string;
  yUnit?: string;
  yWidth?: number;
  padRight?: number;
  padTop?: number;
  padBottom?: number;
  series: MaybeReactive<readonly ChartSeries<T>[]>;
  refLines?: MaybeReactive<readonly RefLine[] | undefined>;
  refAreas?: MaybeReactive<readonly RefArea[] | undefined>;
  showLegend?: MaybeReactive<boolean | undefined>;
  gridColor?: string;
  tickColor?: string;
  crosshairColor?: string;
  legendColor?: string;
  tickClass?: string;
  class?: MaybeReactive<string | undefined>;
  className?: MaybeReactive<string | undefined>;
  renderTooltip?: (row: T, index: number) => ChildValue | null;
  onClick?: (row: T, index: number, e: MouseEvent) => void;
}

const DEFAULT_HEIGHT = 220;
const DEFAULT_GRID_COLOR = "rgba(60,60,67,.08)";
const DEFAULT_TICK_COLOR = "#6b7280";
const DEFAULT_CROSSHAIR_COLOR = "rgba(60,60,67,.18)";

let gradCounter = 0;

function numVal(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

function niceStep(rough: number): number {
  if (rough <= 0 || !Number.isFinite(rough)) return 1;
  const exp = Math.floor(Math.log10(rough));
  const frac = rough / 10 ** exp;
  const nice = frac <= 1 ? 1 : frac <= 2 ? 2 : frac <= 5 ? 5 : 10;
  return nice * 10 ** exp;
}

function computeNiceScale(
  minV: number,
  maxV: number,
  targetTicks = 4,
): { min: number; max: number; ticks: number[] } {
  if (!Number.isFinite(minV) || !Number.isFinite(maxV)) {
    return { min: 0, max: 100, ticks: [0, 50, 100] };
  }
  if (minV > maxV) {
    const tmp = minV;
    minV = maxV;
    maxV = tmp;
  }
  if (minV === maxV) {
    const pad = Math.abs(minV) * 0.1 || 1;
    minV -= pad;
    maxV += pad;
  }
  const step = niceStep((maxV - minV) / Math.max(1, targetTicks - 1));
  const niceMin = Math.floor(minV / step) * step;
  const niceMax = Math.ceil(maxV / step) * step;
  const ticks: number[] = [];
  for (let v = niceMin; v <= niceMax + step * 0.001; v += step) {
    ticks.push(Number(v.toFixed(6)));
  }
  return { min: niceMin, max: niceMax, ticks };
}

interface Pt {
  x: number;
  y: number;
}

function linearPath(pts: Pt[]): string {
  if (pts.length === 0) return "";
  let d = `M${pts[0].x.toFixed(2)},${pts[0].y.toFixed(2)}`;
  for (let i = 1; i < pts.length; i += 1) {
    d += `L${pts[i].x.toFixed(2)},${pts[i].y.toFixed(2)}`;
  }
  return d;
}

// Monotone cubic Hermite spline (Fritsch-Carlson) for smooth, overshoot-free curves
function monotonePath(pts: Pt[]): string {
  const n = pts.length;
  if (n === 0) return "";
  if (n === 1) return `M${pts[0].x.toFixed(2)},${pts[0].y.toFixed(2)}`;
  if (n === 2) {
    return `M${pts[0].x.toFixed(2)},${pts[0].y.toFixed(2)}L${pts[1].x.toFixed(2)},${pts[1].y.toFixed(2)}`;
  }

  const dx: number[] = [];
  const dy: number[] = [];
  const m: number[] = [];
  for (let i = 0; i < n - 1; i += 1) {
    dx.push(pts[i + 1].x - pts[i].x);
    dy.push(pts[i + 1].y - pts[i].y);
    m.push(dx[i] === 0 ? 0 : dy[i] / dx[i]);
  }

  const t: number[] = [m[0]];
  for (let i = 1; i < n - 1; i += 1) {
    if (m[i - 1] * m[i] <= 0) {
      t.push(0);
    } else {
      t.push((m[i - 1] + m[i]) / 2);
    }
  }
  t.push(m[n - 2]);

  for (let i = 0; i < n - 1; i += 1) {
    if (m[i] === 0) {
      t[i] = 0;
      t[i + 1] = 0;
    } else {
      const a = t[i] / m[i];
      const b = t[i + 1] / m[i];
      const h = Math.hypot(a, b);
      if (h > 3) {
        const s = 3 / h;
        t[i] = s * a * m[i];
        t[i + 1] = s * b * m[i];
      }
    }
  }

  let d = `M${pts[0].x.toFixed(2)},${pts[0].y.toFixed(2)}`;
  for (let i = 0; i < n - 1; i += 1) {
    const h = dx[i] / 3;
    const c1x = pts[i].x + h;
    const c1y = pts[i].y + t[i] * h;
    const c2x = pts[i + 1].x - h;
    const c2y = pts[i + 1].y - t[i + 1] * h;
    d += `C${c1x.toFixed(2)},${c1y.toFixed(2)} ${c2x.toFixed(2)},${c2y.toFixed(2)} ${pts[i + 1].x.toFixed(2)},${pts[i + 1].y.toFixed(2)}`;
  }
  return d;
}

function buildPath(pts: Pt[], curve?: ChartCurve): string {
  return curve === "linear" ? linearPath(pts) : monotonePath(pts);
}

function splitSegments(pts: (Pt | null)[]): Pt[][] {
  const segs: Pt[][] = [];
  let cur: Pt[] = [];
  for (const p of pts) {
    if (p) {
      cur.push(p);
    } else if (cur.length) {
      segs.push(cur);
      cur = [];
    }
  }
  if (cur.length) segs.push(cur);
  return segs;
}

export function SvgChart<T extends Record<string, unknown>>(
  props: SvgChartProps<T>,
  ctx: Context,
): JSX.Element {
  const gridColor = props.gridColor ?? DEFAULT_GRID_COLOR;
  const tickColor = props.tickColor ?? DEFAULT_TICK_COLOR;
  const crosshairColor = props.crosshairColor ?? DEFAULT_CROSSHAIR_COLOR;
  const legendColor = props.legendColor ?? tickColor;
  const tickClass = props.tickClass;

  const widthSig = signal(0);
  const hoverIdx = signal<number | null>(null);
  const uid = ++gradCounter;

  const fmtY = (v: number) => {
    if (props.yFormatter) return props.yFormatter(v);
    return `${v}${props.yUnit ?? ""}`;
  };

  const hasStaticWidth = typeof props.width === "number" && props.width > 0;

  const attachObserver = (el: HTMLDivElement) => {
    if (hasStaticWidth) return;
    const measure = () => {
      const w = el.clientWidth;
      if (w > 0) widthSig.set(w);
    };
    measure();
    ctx.onMount(measure);
    if (typeof ResizeObserver !== "undefined") {
      const ro = new ResizeObserver(measure);
      ro.observe(el);
      ctx.defer(() => ro.disconnect());
    }
  };

  // Clear stale hover index whenever data updates
  ctx.watch(
    () => read(props.data),
    () => hoverIdx.set(null),
  );

  // Derived layout & scale state; isolated from hoverIdx so pointer movement
  // never recomputes scales, ticks, or SVG geometry.
  const chartState = computed(() => {
    const data = read(props.data);
    const series = read(props.series);
    const height = read(props.height) ?? DEFAULT_HEIGHT;
    const xScale = props.xScale ?? "index";
    const xDomain = read(props.xDomain);
    const xTicks = read(props.xTicks);
    const yDomain = read(props.yDomain);
    const propYTicks = read(props.yTicks);
    const refLines = read(props.refLines);
    const refAreas = read(props.refAreas);

    const n = data.length;
    const barSeries = series.filter((s): s is StackedBarSeries<T> => s.kind === "bar");
    const isBarChart = barSeries.length > 0;

    let dataMin = Infinity;
    let dataMax = -Infinity;
    if (isBarChart) {
      for (const row of data) {
        let posSum = 0;
        let negSum = 0;
        let hasAny = false;
        for (const s of barSeries) {
          const v = numVal(row[s.key]);
          if (v != null) {
            hasAny = true;
            if (v >= 0) posSum += v;
            else negSum += v;
          }
        }
        if (hasAny) {
          if (0 < dataMin) dataMin = 0;
          if (0 > dataMax) dataMax = 0;
          if (negSum < dataMin) dataMin = negSum;
          if (posSum > dataMax) dataMax = posSum;
        }
      }
    }
    for (const row of data) {
      for (const s of series) {
        if (s.kind === "line") {
          const v = numVal(row[s.key]);
          if (v != null) {
            if (v < dataMin) dataMin = v;
            if (v > dataMax) dataMax = v;
          }
        } else if (s.kind === "range") {
          const rng = row[s.key];
          if (Array.isArray(rng) && rng.length === 2) {
            const lo = numVal(rng[0]);
            const hi = numVal(rng[1]);
            if (lo != null && lo < dataMin) dataMin = lo;
            if (hi != null && hi > dataMax) dataMax = hi;
          }
        }
      }
    }

    if (refLines) {
      for (const rl of refLines) {
        if (rl.extendDomain && Number.isFinite(rl.y)) {
          if (rl.y < dataMin) dataMin = rl.y;
          if (rl.y > dataMax) dataMax = rl.y;
        }
      }
    }

    if (!Number.isFinite(dataMin) || !Number.isFinite(dataMax)) {
      dataMin = 0;
      dataMax = 100;
    }

    let yMin: number;
    let yMax: number;
    let yTicks: readonly number[];
    if (propYTicks && propYTicks.length >= 2) {
      yMin = typeof yDomain?.[0] === "number" ? yDomain[0] : propYTicks[0];
      yMax = typeof yDomain?.[1] === "number"
        ? yDomain[1]
        : propYTicks[propYTicks.length - 1];
      yTicks = propYTicks;
    } else {
      const d0 = yDomain?.[0];
      const d1 = yDomain?.[1];
      const resolveBound = (b: YDomainBound | undefined, fallback: number): number => {
        if (typeof b === "number") return b;
        if (b === "dataMin") return dataMin;
        if (b === "dataMax") return dataMax;
        return fallback;
      };
      let rawMin = resolveBound(d0, dataMin);
      let rawMax = resolveBound(d1, dataMax);
      if (rawMin > rawMax) {
        const tmp = rawMin;
        rawMin = rawMax;
        rawMax = tmp;
      }
      const scaled = computeNiceScale(rawMin, rawMax, 4);
      yMin = d0 === undefined || d0 === "auto" ? scaled.min : rawMin;
      yMax = d1 === undefined || d1 === "auto" ? scaled.max : rawMax;
      if (yMin > yMax) {
        const tmp = yMin;
        yMin = yMax;
        yMax = tmp;
      }
      if (yMin === yMax) {
        const pad = Math.abs(yMin) * 0.1 || 1;
        yMin -= pad;
        yMax += pad;
      }
      const filtered = scaled.ticks.filter((t) => t >= yMin - 1e-6 && t <= yMax + 1e-6);
      yTicks = filtered.length < 2 ? [yMin, yMax] : filtered;
    }

    const maxYLabelLen = Math.max(...yTicks.map((t) => fmtY(t).length), 2);
    const padLeft = props.yWidth ?? Math.min(82, Math.max(40, maxYLabelLen * 7 + 12));

    const xVals = data.map((d) => String(d[props.xKey] ?? ""));
    const xNums =
      xScale === "linear" ? data.map((d) => numVal(d[props.xKey])) : [];
    let xMin = Infinity;
    let xMax = -Infinity;
    if (xScale === "linear") {
      for (const xv of xNums) {
        if (xv != null) {
          if (xv < xMin) xMin = xv;
          if (xv > xMax) xMax = xv;
        }
      }
      if (!Number.isFinite(xMin) || !Number.isFinite(xMax)) {
        xMin = 0;
        xMax = 1;
      }
      if (typeof xDomain?.[0] === "number") xMin = xDomain[0];
      if (typeof xDomain?.[1] === "number") xMax = xDomain[1];
    }

    const tickIndices: number[] = [];
    const linearXTicks: number[] = [];
    if (xScale === "linear" && xTicks && xTicks.length > 0) {
      for (const tk of xTicks) {
        const num = typeof tk === "number" ? tk : Number(tk);
        if (Number.isFinite(num)) linearXTicks.push(num);
      }
    } else if (xTicks && xTicks.length > 0) {
      const tickSet = new Set(xTicks.map((t) => String(t)));
      const seen = new Set<string>();
      for (let i = 0; i < n; i += 1) {
        const val = xVals[i];
        if (tickSet.has(val) && !seen.has(val)) {
          seen.add(val);
          tickIndices.push(i);
        }
      }
    } else if (n > 0) {
      const count = Math.min(n, 7);
      if (count === 1) {
        tickIndices.push(0);
      } else {
        const step = (n - 1) / (count - 1);
        for (let i = 0; i < count; i += 1) {
          tickIndices.push(Math.round(i * step));
        }
      }
    }

    return {
      data,
      n,
      series,
      barSeries,
      isBarChart,
      height,
      xScale,
      xNums,
      xMin,
      xMax,
      yMin,
      yMax,
      yTicks,
      padLeft,
      xVals,
      tickIndices,
      linearXTicks,
      refLines,
      refAreas,
    };
  });

  // Decoupled from chartState so toggling showLegend never recreates the <svg>.
  const legendItems = computed(() => {
    if (!read(props.showLegend)) return [];
    const series = read(props.series);
    const data = read(props.data);
    const n = data.length;
    return series
      .filter((s) => s.legend !== false)
      .map((s) => ({
        label: s.name ?? s.key,
        color:
          s.kind === "bar"
            ? typeof s.fill === "function"
              ? (n > 0 ? s.fill(data[0], 0) : tickColor)
              : s.fill
            : s.kind === "range"
              ? s.colorHex
              : s.color,
        isBand: s.kind === "range",
      }));
  });

  const padRight = props.padRight ?? 24;
  const padTop = props.padTop ?? 10;
  const padBottom = props.padBottom ?? 26;

  return jsx("div", {
    ref: attachObserver,
    class: props.class ?? props.className,
    style: { position: "relative", width: "100%", minWidth: "0", userSelect: "none" },
    children: [
      () => {
        const fixedW = read(props.width);
        const w = typeof fixedW === "number" && fixedW > 0 ? fixedW : widthSig.get();
        const st = chartState.get();
        const {
          data,
          n,
          series,
          barSeries,
          isBarChart,
          height,
          xScale,
          xNums,
          xMin,
          xMax,
          yMin,
          yMax,
          yTicks,
          padLeft,
          xVals,
          tickIndices,
          linearXTicks,
          refLines,
          refAreas,
        } = st;

        if (w <= 0) {
          return jsx("div", { style: { height: `${height}px` } });
        }
        const plotW = Math.max(10, w - padLeft - padRight);
        const plotH = Math.max(10, height - padTop - padBottom);
        const ySpan = yMax - yMin || 1;
        const xSpan = xMax - xMin || 1;

        const xAtVal = (v: number) => {
          if (xMax === xMin) return padLeft + plotW / 2;
          return padLeft + ((v - xMin) / xSpan) * plotW;
        };

        const xAt = (i: number) => {
          if (xScale === "linear") {
            const xv = xNums[i];
            return xv != null ? xAtVal(xv) : padLeft;
          }
          if (isBarChart) {
            const slot = plotW / Math.max(1, n);
            return padLeft + slot * (i + 0.5);
          }
          if (n <= 1) return padLeft + plotW / 2;
          return padLeft + (i / (n - 1)) * plotW;
        };

        const yAt = (v: number) => padTop + (1 - (v - yMin) / ySpan) * plotH;
        const baselineY = padTop + plotH;

        const resolveIndexFromClientX = (
          svgEl: SVGSVGElement,
          clientX: number,
        ): number | null => {
          if (n === 0) return null;
          const rect = svgEl.getBoundingClientRect();
          const scaleX = rect.width > 0 ? w / rect.width : 1;
          const mx = (clientX - rect.left) * scaleX;
          if (mx < padLeft - 8 || mx > padLeft + plotW + 8) {
            return null;
          }
          if (xScale === "linear") {
            let bestIdx = -1;
            let bestDist = Infinity;
            for (let i = 0; i < n; i += 1) {
              if (xNums[i] == null) continue;
              const dist = Math.abs(xAt(i) - mx);
              if (dist < bestDist) {
                bestDist = dist;
                bestIdx = i;
              }
            }
            return bestIdx >= 0 ? bestIdx : null;
          }
          let idx: number;
          if (isBarChart) {
            const slot = plotW / n;
            idx = Math.floor((mx - padLeft) / slot);
          } else if (n === 1) {
            idx = 0;
          } else {
            idx = Math.round(((mx - padLeft) / plotW) * (n - 1));
          }
          return Math.max(0, Math.min(n - 1, idx));
        };

        const updateHoverFromClientX = (svgEl: SVGSVGElement, clientX: number) => {
          hoverIdx.set(resolveIndexFromClientX(svgEl, clientX));
        };

        const onMouseMove = (e: MouseEvent) => {
          updateHoverFromClientX(e.currentTarget as SVGSVGElement, e.clientX);
        };

        const onSvgClick = props.onClick
          ? (e: MouseEvent) => {
              const idx = resolveIndexFromClientX(e.currentTarget as SVGSVGElement, e.clientX);
              if (idx != null) {
                props.onClick!(data[idx], idx, e);
              }
            }
          : undefined;

        const onTouch = (e: TouchEvent) => {
          const touch = e.touches[0];
          if (touch) {
            updateHoverFromClientX(e.currentTarget as SVGSVGElement, touch.clientX);
          }
        };

        const barSlot = n > 0 ? plotW / n : 10;
        const barW = Math.max(2, Math.min(28, barSlot * 0.72));

        const defsChildren: ChildValue[] = series.map((s, si) => {
          if (s.kind === "line" && s.areaOpacity) {
            const stopColor = s.colorHex ?? s.color;
            return jsx("linearGradient", {
              id: `sg-${uid}-${si}`,
              x1: "0",
              y1: "0",
              x2: "0",
              y2: "1",
              children: [
                jsx("stop", { offset: "0%", "stop-color": stopColor, "stop-opacity": String(s.areaOpacity) }),
                jsx("stop", { offset: "100%", "stop-color": stopColor, "stop-opacity": "0" }),
              ],
            });
          }
          if (s.kind === "range") {
            return jsx("linearGradient", {
              id: `sg-${uid}-${si}`,
              x1: "0",
              y1: "0",
              x2: "0",
              y2: "1",
              children: [
                jsx("stop", {
                  offset: "0%",
                  "stop-color": s.colorHex,
                  "stop-opacity": String(s.opacity ?? 0.18),
                }),
                jsx("stop", { offset: "100%", "stop-color": s.colorHex, "stop-opacity": "0.03" }),
              ],
            });
          }
          return null;
        });

        const yGridNodes = yTicks.map((t) => {
          const y = yAt(t);
          return jsx("g", {
            children: [
              jsx("line", {
                x1: padLeft,
                y1: y,
                x2: padLeft + plotW,
                y2: y,
                stroke: gridColor,
                "stroke-width": "1",
              }),
              jsx("text", {
                x: padLeft - 8,
                y: y + 4,
                "text-anchor": "end",
                "font-size": "12",
                fill: tickColor,
                className: tickClass,
                style: { fontVariantNumeric: "tabular-nums" },
                children: fmtY(t),
              }),
            ],
          });
        });

        const xTickNodes =
          linearXTicks.length > 0
            ? linearXTicks
                .filter((v) => v >= xMin - 1e-6 && v <= xMax + 1e-6)
                .map((v) => {
                  const raw = String(v);
                  const label = props.xFormatter ? props.xFormatter(raw) : raw;
                  return jsx("text", {
                    x: xAtVal(v),
                    y: height - 6,
                    "text-anchor": "middle",
                    "font-size": "12",
                    fill: tickColor,
                    className: tickClass,
                    style: { fontVariantNumeric: "tabular-nums" },
                    children: label,
                  });
                })
            : tickIndices.map((i) => {
                if (xScale === "linear" && xNums[i] == null) return null;
                const label = props.xFormatter ? props.xFormatter(xVals[i]) : xVals[i];
                return jsx("text", {
                  x: xAt(i),
                  y: height - 6,
                  "text-anchor": "middle",
                  "font-size": "12",
                  fill: tickColor,
                  className: tickClass,
                  style: { fontVariantNumeric: "tabular-nums" },
                  children: label,
                });
              });

        const refAreaNodes = refAreas?.map((ra) => {
          const rawY1 = ra.y1 ?? yMin;
          const rawY2 = ra.y2 ?? yMax;
          const loY = Math.max(yMin, Math.min(rawY1, rawY2));
          const hiY = Math.min(yMax, Math.max(rawY1, rawY2));
          if (hiY <= loY) return null;

          const resolveX = (v: number | string | undefined, fallback: number): number => {
            if (v === undefined) return fallback;
            if (xScale === "linear") {
              const num = typeof v === "number" ? v : Number(v);
              return Number.isFinite(num) ? xAtVal(num) : fallback;
            }
            const idx = xVals.indexOf(String(v));
            return idx >= 0 ? xAt(idx) : fallback;
          };

          const rawX1 = resolveX(ra.x1, padLeft);
          const rawX2 = resolveX(ra.x2, padLeft + plotW);
          const left = Math.max(padLeft, Math.min(rawX1, rawX2));
          const right = Math.min(padLeft + plotW, Math.max(rawX1, rawX2));
          if (right <= left) return null;

          const top = yAt(hiY);
          const bottom = yAt(loY);
          return jsx("rect", {
            x: left,
            y: top,
            width: right - left,
            height: Math.max(0, bottom - top),
            fill: ra.fill,
            "fill-opacity": ra.opacity != null ? String(ra.opacity) : "0.2",
            stroke: ra.stroke ?? "none",
          });
        });

        const rangeNodes = series.map((s, si) => {
          if (s.kind !== "range") return null;
          const topPts: (Pt | null)[] = [];
          const botPts: (Pt | null)[] = [];
          for (let i = 0; i < n; i += 1) {
            if (xScale === "linear" && xNums[i] == null) {
              botPts.push(null);
              topPts.push(null);
              continue;
            }
            const rng = data[i][s.key];
            if (
              Array.isArray(rng) &&
              rng.length === 2 &&
              numVal(rng[0]) != null &&
              numVal(rng[1]) != null
            ) {
              const x = xAt(i);
              botPts.push({ x, y: yAt(rng[0] as number) });
              topPts.push({ x, y: yAt(rng[1] as number) });
            } else {
              botPts.push(null);
              topPts.push(null);
            }
          }
          const topSegs = splitSegments(topPts);
          const botSegs = splitSegments(botPts);
          return topSegs.map((tSeg, idx) => {
            const bSeg = botSegs[idx];
            if (!tSeg.length || !bSeg?.length) return null;
            if (tSeg.length === 1) {
              const x = tSeg[0].x;
              const yTop = Math.min(tSeg[0].y, bSeg[0].y);
              const h = Math.max(2, Math.abs(bSeg[0].y - tSeg[0].y));
              return jsx("rect", {
                x: x - 3,
                y: yTop,
                width: 6,
                height: h,
                rx: "3",
                fill: `url(#sg-${uid}-${si})`,
              });
            }
            const upper = buildPath(tSeg, s.curve);
            const lowerRev = [...bSeg].reverse();
            const lowerStr = buildPath(lowerRev, s.curve).replace(/^M/, "L");
            return jsx("path", {
              d: `${upper}${lowerStr}Z`,
              fill: `url(#sg-${uid}-${si})`,
              stroke: "none",
            });
          });
        });

        const barNodes = isBarChart
          ? data.map((row, i) => {
              if (xScale === "linear" && xNums[i] == null) return null;
              const cx = xAt(i);
              let posAcc = 0;
              let negAcc = 0;
              return jsx("g", {
                children: barSeries.map((s) => {
                  const v = numVal(row[s.key]);
                  if (v == null || v === 0) return null;
                  let rectY: number;
                  let h: number;
                  if (v > 0) {
                    const y1 = yAt(posAcc);
                    posAcc += v;
                    const y2 = yAt(posAcc);
                    rectY = y2;
                    h = Math.max(0, y1 - y2);
                  } else {
                    const y1 = yAt(negAcc);
                    negAcc += v;
                    const y2 = yAt(negAcc);
                    rectY = y1;
                    h = Math.max(0, y2 - y1);
                  }
                  const fill = typeof s.fill === "function" ? s.fill(row, i) : s.fill;
                  const extra = s.barProps ? s.barProps(row, i) : undefined;
                  return jsx("rect", {
                    x: cx - barW / 2,
                    y: rectY,
                    width: barW,
                    height: h,
                    rx: "1.5",
                    fill,
                    ...extra,
                  });
                }),
              });
            })
          : null;

        const refLineNodes = refLines?.map((rl) => {
          if (!Number.isFinite(rl.y) || rl.y < yMin - ySpan * 0.1 || rl.y > yMax + ySpan * 0.1) {
            return null;
          }
          const y = yAt(rl.y);
          return jsx("g", {
            children: [
              jsx("line", {
                x1: padLeft,
                y1: y,
                x2: padLeft + plotW,
                y2: y,
                stroke: rl.stroke,
                "stroke-width": "1",
                "stroke-dasharray": rl.strokeDasharray ?? "4 3",
                "stroke-opacity": rl.strokeOpacity != null ? String(rl.strokeOpacity) : "1",
              }),
              rl.label
                ? jsx("text", {
                    x: padLeft + plotW - 2,
                    y: y - 4,
                    "text-anchor": "end",
                    "font-size": "11",
                    fill: rl.labelColor ?? rl.stroke,
                    children: rl.label,
                  })
                : null,
            ],
          });
        });

        const lineNodes = series.map((s, si) => {
          if (s.kind !== "line") return null;
          const pts: (Pt | null)[] = data.map((row, i) => {
            if (xScale === "linear" && xNums[i] == null) return null;
            const v = numVal(row[s.key]);
            return v == null ? null : { x: xAt(i), y: yAt(v) };
          });
          const segs = s.connectNulls
            ? (() => {
                const valid = pts.filter((p): p is Pt => p !== null);
                return valid.length ? [valid] : [];
              })()
            : splitSegments(pts);
          return jsx("g", {
            children: [
              s.areaOpacity
                ? segs.map((seg) => {
                    if (seg.length < 2) return null;
                    const lineD = buildPath(seg, s.curve);
                    const last = seg[seg.length - 1];
                    const first = seg[0];
                    const areaD = `${lineD}L${last.x.toFixed(2)},${baselineY.toFixed(2)}L${first.x.toFixed(2)},${baselineY.toFixed(2)}Z`;
                    return jsx("path", {
                      d: areaD,
                      fill: `url(#sg-${uid}-${si})`,
                      stroke: "none",
                    });
                  })
                : null,
              s.color !== "none"
                ? segs.map((seg) => {
                    if (seg.length < 2) return null;
                    return jsx("path", {
                      d: buildPath(seg, s.curve),
                      fill: "none",
                      stroke: s.color,
                      "stroke-width": String(s.strokeWidth ?? 2),
                      "stroke-dasharray": s.strokeDasharray,
                      "stroke-linecap": "round",
                      "stroke-linejoin": "round",
                    });
                  })
                : null,
              s.dot
                ? pts.map((p, i) => {
                    if (!p) return null;
                    if (typeof s.dot === "function") {
                      const spec = s.dot(data[i], i);
                      if (!spec) return null;
                      return jsx("circle", {
                        cx: p.x,
                        cy: p.y,
                        r: spec.r ?? 3,
                        fill: spec.fill,
                        stroke: spec.fill,
                      });
                    }
                    const fill = s.colorHex ?? s.color;
                    return jsx("circle", { cx: p.x, cy: p.y, r: 3, fill, stroke: fill });
                  })
                : null,
              s.endLabel
                ? pts.map((p, i) => {
                    if (!p) return null;
                    const text = s.endLabel!(data[i], i);
                    if (text == null) return null;
                    return jsx("text", {
                      x: p.x + 6,
                      y: p.y + 4,
                      "font-size": "11",
                      fill: s.colorHex ?? s.color,
                      className: tickClass,
                      style: { fontVariantNumeric: "tabular-nums" },
                      children: text,
                    });
                  })
                : null,
            ],
          });
        });

        return jsx("div", {
          style: { position: "relative" },
          children: [
            jsx("svg", {
              width: w,
              height,
              viewBox: `0 0 ${w} ${height}`,
              style: { display: "block", maxWidth: "100%", overflow: "visible" },
              onMouseMove,
              onMouseLeave: () => hoverIdx.set(null),
              onTouchStart: onTouch,
              onTouchMove: onTouch,
              onTouchEnd: () => hoverIdx.set(null),
              onTouchCancel: () => hoverIdx.set(null),
              onClick: onSvgClick,
              children: [
                jsx("defs", { children: defsChildren }),
                refAreaNodes,
                yGridNodes,
                xTickNodes,
                rangeNodes,
                barNodes,
                refLineNodes,
                lineNodes,
                () => {
                  const hi = hoverIdx.get();
                  if (hi == null || hi < 0 || hi >= n) return null;
                  const cx = xAt(hi);
                  return jsx("g", {
                    "pointer-events": "none",
                    children: [
                      jsx("line", {
                        x1: cx,
                        y1: padTop,
                        x2: cx,
                        y2: baselineY,
                        stroke: crosshairColor,
                        "stroke-width": "1",
                      }),
                      series.map((s) => {
                        if (s.kind !== "line" || s.activeDot === false || s.color === "none") {
                          return null;
                        }
                        const v = numVal(data[hi][s.key]);
                        if (v == null) return null;
                        const ad = s.activeDot ?? {};
                        return jsx("circle", {
                          cx,
                          cy: yAt(v),
                          r: ad.r ?? 4.5,
                          fill: ad.fill ?? s.colorHex ?? s.color,
                          stroke: ad.stroke ?? "#fff",
                          "stroke-width": String(ad.strokeWidth ?? 1.5),
                        });
                      }),
                    ],
                  });
                },
              ],
            }),
            props.renderTooltip
              ? () => {
                  const hi = hoverIdx.get();
                  if (hi == null || hi < 0 || hi >= n) return null;
                  const content = props.renderTooltip!(data[hi], hi);
                  if (content == null) return null;
                  const cx = xAt(hi);
                  const flipLeft = cx > w * 0.62;
                  return jsx("div", {
                    style: {
                      position: "absolute",
                      top: "8px",
                      left: flipLeft ? undefined : `${Math.max(8, Math.min(w - 160, cx + 12))}px`,
                      right: flipLeft ? `${Math.max(8, w - cx + 12)}px` : undefined,
                      pointerEvents: "none",
                      zIndex: "20",
                    },
                    children: content,
                  });
                }
              : null,
          ],
        });
      },
      () => {
        const items = legendItems.get();
        if (items.length === 0) return null;
        return jsx("div", {
          style: {
            display: "flex",
            justifyContent: "center",
            gap: "16px",
            marginTop: "4px",
            fontSize: "12px",
            color: legendColor,
            flexWrap: "wrap",
          },
          children: items.map((item) =>
            jsx("span", {
              style: { display: "inline-flex", alignItems: "center", gap: "6px" },
              children: [
                jsx("span", {
                  style: {
                    display: "inline-block",
                    width: "10px",
                    height: item.isBand ? "8px" : "3px",
                    borderRadius: "2px",
                    background: item.color,
                    opacity: item.isBand ? "0.45" : "1",
                  },
                }),
                item.label,
              ],
            }),
          ),
        });
      },
    ],
  });
}
