import { afterEach, describe, expect, it } from "vitest";
import { mount, signal } from "underreact";
import { SvgChart, type ChartSeries, type RefLine } from "underreact-chart";

const origResizeObserver = globalThis.ResizeObserver;

function mockResizeObserver(initialWidth: number) {
  let callback: ResizeObserverCallback | null = null;
  let observedEl: Element | null = null;
  let width = initialWidth;
  let observeCount = 0;

  class MockResizeObserver {
    constructor(cb: ResizeObserverCallback) {
      callback = cb;
    }
    observe(el: Element) {
      observeCount += 1;
      observedEl = el;
      Object.defineProperty(el, "clientWidth", {
        configurable: true,
        get: () => width,
      });
    }
    unobserve() {}
    disconnect() {
      callback = null;
      observedEl = null;
    }
  }

  globalThis.ResizeObserver = MockResizeObserver as unknown as typeof ResizeObserver;

  return {
    get observeCount() {
      return observeCount;
    },
    resize(nextWidth: number) {
      width = nextWidth;
      if (callback && observedEl) {
        callback([], {} as ResizeObserver);
      }
    },
  };
}

afterEach(() => {
  globalThis.ResizeObserver = origResizeObserver;
});

describe("underreact-chart (SvgChart)", () => {
  it("renders a placeholder when width is 0 and mounts svg once measured", () => {
    const ro = mockResizeObserver(0);
    const container = document.createElement("div");

    const unmount = mount(
      container,
      <SvgChart
        class="chart-root"
        data={[
          { date: "01-01", score: 70 },
          { date: "01-02", score: 85 },
        ]}
        xKey="date"
        height={180}
        series={[{ kind: "line", key: "score", color: "#007AFF", areaOpacity: 0.2 }]}
        renderTooltip={(row) => <div>{String(row.score)}</div>}
      />,
    );

    expect(container.querySelector(".chart-root")).not.toBeNull();
    expect(container.querySelector("svg")).toBeNull();

    ro.resize(320);

    const svg = container.querySelector("svg")!;
    expect(svg).not.toBeNull();
    expect(svg.namespaceURI).toBe("http://www.w3.org/2000/svg");
    expect(svg.getAttribute("width")).toBe("320");
    expect(svg.getAttribute("height")).toBe("180");
    // 1 area path + 1 line path
    expect(svg.querySelectorAll("path").length).toBe(2);

    unmount();
  });

  it("updates reactively via signals without re-attaching ResizeObserver", () => {
    const ro = mockResizeObserver(400);
    const container = document.createElement("div");

    const rows = signal([
      { date: "01-01", score: 40 },
      { date: "01-02", score: 60 },
      { date: "01-03", score: 80 },
    ]);
    const series = signal<ChartSeries<{ date: string; score: number }>[]>([
      { kind: "line", key: "score", name: "Score", color: "#007AFF" },
    ]);
    const refLines = signal<RefLine[]>([]);
    const height = signal(180);
    const showLegend = signal(false);

    const unmount = mount(
      container,
      <SvgChart
        data={rows}
        xKey="date"
        height={height}
        series={series}
        refLines={refLines}
        showLegend={showLegend}
        renderTooltip={(row) => <div class="tip">{String(row.date)}:{String(row.score)}</div>}
      />,
    );

    ro.resize(400);
    expect(ro.observeCount).toBe(1);

    // Hover index 2, then shrink data to 1 row — hover clears safely
    const svg = container.querySelector("svg")!;
    svg.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: 400, height: 180, right: 400, bottom: 180, x: 0, y: 0, toJSON() {} }) as DOMRect;
    svg.dispatchEvent(new MouseEvent("mousemove", { clientX: 360, bubbles: true }));
    expect(container.querySelector(".tip")?.textContent).toBe("01-03:80");

    rows.set([
      { date: "02-01", score: 95 },
      { date: "02-02", score: 100 },
    ]);
    expect(container.querySelector(".tip")).toBeNull();
    expect(container.querySelector("svg")?.textContent).toContain("02-01");

    // Reactive height, refLines, series, and legend updates
    height.set(240);
    refLines.set([{ y: 98, stroke: "#ff0000", label: "Goal" }]);
    showLegend.set(true);
    series.set([
      { kind: "line", key: "score", name: "Score", color: "#00aa88", curve: "linear" },
    ]);

    const updatedSvg = container.querySelector("svg")!;
    expect(updatedSvg.getAttribute("height")).toBe("240");
    expect(updatedSvg.textContent).toContain("Goal");
    expect(container.textContent).toContain("Score");
    // ResizeObserver attached only once across all signal updates
    expect(ro.observeCount).toBe(1);

    unmount();
  });

  it("supports linear curves and optional renderTooltip", () => {
    const ro = mockResizeObserver(360);
    const container = document.createElement("div");

    const unmount = mount(
      container,
      <SvgChart
        data={[
          { x: "A", y: 10 },
          { x: "B", y: 50 },
          { x: "C", y: 20 },
        ]}
        xKey="x"
        series={[{ kind: "line", key: "y", color: "#007AFF", curve: "linear" }]}
      />,
    );

    ro.resize(360);
    const svg = container.querySelector("svg")!;
    const linePath = svg.querySelector("path")!;
    expect(linePath.getAttribute("d")).toContain("L");
    expect(linePath.getAttribute("d")).not.toContain("C");

    // Hovering without renderTooltip should still show crosshair without throwing
    svg.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: 360, height: 220, right: 360, bottom: 220, x: 0, y: 0, toJSON() {} }) as DOMRect;
    svg.dispatchEvent(new MouseEvent("mousemove", { clientX: 180, bubbles: true }));
    expect(svg.querySelector('g[pointer-events="none"]')).not.toBeNull();

    unmount();
  });

  it("renders stacked bars, range bands, ref lines, and legend with custom theme colors", () => {
    const ro = mockResizeObserver(400);
    const container = document.createElement("div");

    const unmount = mount(
      container,
      <SvgChart
        data={[
          { day: "Mon", deep: 90, rem: 60, band: [50, 120] },
          { day: "Tue", deep: 110, rem: 70, band: [60, 140] },
        ]}
        xKey="day"
        yDomain={[0, 200]}
        yTicks={[0, 100, 200]}
        gridColor="#eeeeee"
        tickColor="#333333"
        tickClass="tnum"
        showLegend
        refLines={[{ y: 100, stroke: "#888888", label: "Target" }]}
        series={[
          { kind: "range", key: "band", name: "Range", colorHex: "#00aa88" },
          { kind: "bar", key: "deep", name: "Deep", fill: "#2255cc" },
          { kind: "bar", key: "rem", name: "REM", fill: "#6699ff" },
        ]}
        renderTooltip={(row) => <div>{String(row.day)}</div>}
      />,
    );

    ro.resize(400);

    const svg = container.querySelector("svg")!;
    expect(svg.querySelectorAll("rect").length).toBe(4);
    expect(svg.querySelectorAll("path").length).toBe(1);
    expect(svg.querySelector('line[stroke="#eeeeee"]')).not.toBeNull();
    expect(svg.querySelector('text.tnum[fill="#333333"]')).not.toBeNull();
    expect(svg.textContent).toContain("Target");
    expect(container.textContent).toContain("Deep");
    expect(container.textContent).toContain("REM");

    unmount();
  });

  it("shows, clamps on narrow containers, and clears tooltip on pointer hover", () => {
    const ro = mockResizeObserver(400);
    const container = document.createElement("div");

    const unmount = mount(
      container,
      <SvgChart
        data={[
          { date: "01-01", value: 10 },
          { date: "01-02", value: 20 },
          { date: "01-03", value: 30 },
        ]}
        xKey="date"
        yWidth={40}
        series={[{ kind: "line", key: "value", color: "#007AFF" }]}
        renderTooltip={(row) => <div className="tip">{String(row.date)}:{String(row.value)}</div>}
      />,
    );

    ro.resize(400);

    const svg = container.querySelector("svg")!;
    svg.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: 400, height: 220, right: 400, bottom: 220, x: 0, y: 0, toJSON() {} }) as DOMRect;

    svg.dispatchEvent(new MouseEvent("mousemove", { clientX: 208, bubbles: true }));
    expect(container.querySelector(".tip")?.textContent).toBe("01-02:20");

    svg.dispatchEvent(new MouseEvent("mouseleave", { bubbles: true }));
    expect(container.querySelector(".tip")).toBeNull();

    // Narrow container (< 160px) clamps left tooltip position to >= 8px
    ro.resize(120);
    const narrowSvg = container.querySelector("svg")!;
    narrowSvg.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: 120, height: 220, right: 120, bottom: 220, x: 0, y: 0, toJSON() {} }) as DOMRect;
    narrowSvg.dispatchEvent(new MouseEvent("mousemove", { clientX: 42, bubbles: true }));
    const narrowTipWrapper = container.querySelector(".tip")!.parentElement as HTMLDivElement;
    expect(narrowTipWrapper.style.left).toBe("8px");

    unmount();
  });

  it("handles monotone curves with peaks, flats, steep slopes, null gaps, dots, xTicks, yFormatter, and extendDomain", () => {
    const ro = mockResizeObserver(400);
    const container = document.createElement("div");

    const unmount = mount(
      container,
      <SvgChart
        data={[
          { date: "01-01", v: 10, band: [5, 15] },
          { date: "01-02", v: 10, band: null },
          { date: "01-03", v: 100, band: [80, 110] },
          { date: "01-04", v: 20, band: [15, 25] },
          { date: "01-05", v: null, band: [10, 20] },
          { date: "01-06", v: 50, band: [40, 60] },
          { date: "01-07", v: 55, band: [45, 65] },
        ]}
        xKey="date"
        xTicks={["01-01", "01-04", "01-07"]}
        xFormatter={(d) => `D:${d}`}
        yFormatter={(v) => `${v}u`}
        refLines={[{ y: 120, stroke: "#f00", extendDomain: true }]}
        series={[
          { kind: "range", key: "band", colorHex: "#00aa88" },
          {
            kind: "line",
            key: "v",
            color: "#007AFF",
            areaOpacity: 0.2,
            dot: (_row, i) => (i === 5 ? { r: 3, fill: "#007AFF" } : null),
          },
          { kind: "line", key: "v", color: "none", dot: true },
        ]}
        renderTooltip={(row) => <div className="tip">{String(row.date)}</div>}
      />,
    );

    ro.resize(400);

    const svg = container.querySelector("svg")!;
    expect(svg.querySelectorAll("rect").length).toBeGreaterThanOrEqual(1);
    expect(svg.querySelectorAll("path").length).toBeGreaterThanOrEqual(4);
    expect(svg.querySelectorAll("circle").length).toBeGreaterThanOrEqual(6);
    expect(svg.textContent).toContain("D:01-01");
    expect(svg.textContent).toContain("150u");

    svg.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: 400, height: 220, right: 400, bottom: 220, x: 0, y: 0, toJSON() {} }) as DOMRect;
    svg.dispatchEvent(new MouseEvent("mousemove", { clientX: 350, bubbles: true }));
    const tipWrapper = container.querySelector(".tip")!.parentElement as HTMLDivElement;
    expect(tipWrapper.style.right).not.toBe("");

    svg.dispatchEvent(new MouseEvent("mousemove", { clientX: 2, bubbles: true }));
    expect(container.querySelector(".tip")).toBeNull();

    const touchEvt = new Event("touchstart", { bubbles: true }) as unknown as TouchEvent;
    Object.defineProperty(touchEvt, "touches", { value: [{ clientX: 200 }] });
    svg.dispatchEvent(touchEvt);
    expect(container.querySelector(".tip")).not.toBeNull();
    svg.dispatchEvent(new Event("touchend", { bubbles: true }));
    expect(container.querySelector(".tip")).toBeNull();

    unmount();
  });

  it("handles empty data, single-point charts, and bar chart hover", () => {
    const ro = mockResizeObserver(360);
    const container = document.createElement("div");

    // Empty data
    let unmount = mount(
      container,
      <SvgChart
        data={[]}
        xKey="date"
        series={[{ kind: "line", key: "v", color: "#007AFF" }]}
        renderTooltip={() => null}
      />,
    );
    ro.resize(360);
    expect(container.querySelector("svg")).not.toBeNull();
    unmount();

    // Single constant point (minV === maxV) + hover
    unmount = mount(
      container,
      <SvgChart
        data={[{ date: "01-01", v: 42 }]}
        xKey="date"
        series={[{ kind: "line", key: "v", color: "#007AFF" }]}
        renderTooltip={(row) => <div className="tip">{String(row.v)}</div>}
      />,
    );
    ro.resize(360);
    const singleSvg = container.querySelector("svg")!;
    singleSvg.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: 360, height: 220, right: 360, bottom: 220, x: 0, y: 0, toJSON() {} }) as DOMRect;
    singleSvg.dispatchEvent(new MouseEvent("mousemove", { clientX: 180, bubbles: true }));
    expect(container.querySelector(".tip")?.textContent).toBe("42");
    unmount();

    // Bar chart hover
    unmount = mount(
      container,
      <SvgChart
        data={[
          { day: "Mon", a: 10 },
          { day: "Tue", a: 20 },
        ]}
        xKey="day"
        series={[{ kind: "bar", key: "a", name: "A", fill: "#2255cc" }]}
        renderTooltip={(row) => <div className="tip">{String(row.day)}</div>}
      />,
    );
    ro.resize(360);
    const barSvg = container.querySelector("svg")!;
    barSvg.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: 360, height: 220, right: 360, bottom: 220, x: 0, y: 0, toJSON() {} }) as DOMRect;
    barSvg.dispatchEvent(new MouseEvent("mousemove", { clientX: 260, bubbles: true }));
    expect(container.querySelector(".tip")?.textContent).toBe("Tue");
    unmount();
  });

  it("renders immediately with fixed width prop without ResizeObserver", () => {
    const container = document.createElement("div");
    const unmount = mount(
      container,
      <SvgChart
        width={600}
        height={240}
        data={[
          { x: "A", v: 10 },
          { x: "B", v: 20 },
        ]}
        xKey="x"
        series={[{ kind: "line", key: "v", color: "#007AFF" }]}
      />,
    );

    const svg = container.querySelector("svg")!;
    expect(svg).not.toBeNull();
    expect(svg.getAttribute("width")).toBe("600");
    expect(svg.getAttribute("height")).toBe("240");
    unmount();
  });

  it("supports linear xScale, numeric xTicks, and nearest-point hover/click", () => {
    const container = document.createElement("div");
    const clicked: Array<{ t: number; idx: number }> = [];
    const unmount = mount(
      container,
      <SvgChart
        width={500}
        height={200}
        xScale="linear"
        xKey="t"
        xTicks={[0, 50, 100]}
        xFormatter={(v) => `T${v}`}
        data={[
          { t: 0, v: 10 },
          { t: 20, v: 30 },
          { t: 100, v: 90 },
        ]}
        series={[{ kind: "line", key: "v", color: "#007AFF", curve: "linear" }]}
        renderTooltip={(row) => <div class="tip">{String(row.t)}</div>}
        onClick={(row, idx) => clicked.push({ t: row.t, idx })}
      />,
    );

    const svg = container.querySelector("svg")!;
    const texts = [...svg.querySelectorAll("text")].map((t) => t.textContent);
    expect(texts).toContain("T0");
    expect(texts).toContain("T50");
    expect(texts).toContain("T100");

    svg.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: 500, height: 200, right: 500, bottom: 200, x: 0, y: 0, toJSON() {} }) as DOMRect;
    // Near t=20 (roughly 20% across plot)
    svg.dispatchEvent(new MouseEvent("mousemove", { clientX: 130, bubbles: true }));
    expect(container.querySelector(".tip")?.textContent).toBe("20");
    svg.dispatchEvent(new MouseEvent("click", { clientX: 460, bubbles: true }));
    expect(clicked).toEqual([{ t: 100, idx: 2 }]);
    unmount();
  });

  it("supports composed bar + line, negative bars, dynamic fill, and barProps", () => {
    const container = document.createElement("div");
    const unmount = mount(
      container,
      <SvgChart
        width={500}
        height={220}
        xKey="label"
        data={[
          { label: "Jan", pct: 4.5, blend: 6.0 },
          { label: "Feb", pct: -3.2, blend: -1.5 },
          { label: "Mar", pct: null, blend: 2.0 },
        ]}
        series={[
          {
            kind: "bar",
            key: "pct",
            name: "Net Worth",
            fill: (row) => ((row.pct ?? 0) >= 0 ? "#00aa55" : "#dd3344"),
            barProps: (row) => ({
              "data-testid": "period-bar",
              "aria-label": `${row.label}: ${row.pct}%`,
            }),
          },
          {
            kind: "line",
            key: "blend",
            name: "Blend",
            color: "#8888ff",
            strokeDasharray: "5 4",
            connectNulls: true,
          },
        ]}
      />,
    );

    const bars = container.querySelectorAll('[data-testid="period-bar"]');
    expect(bars).toHaveLength(2);
    expect(bars[0].getAttribute("fill")).toBe("#00aa55");
    expect(bars[1].getAttribute("fill")).toBe("#dd3344");
    expect(bars[1].getAttribute("aria-label")).toBe("Feb: -3.2%");
    // Negative bar starts at y(0) and extends below positive bar's bottom
    const posY = Number(bars[0].getAttribute("y"));
    const posH = Number(bars[0].getAttribute("height"));
    const negY = Number(bars[1].getAttribute("y"));
    expect(negY).toBeCloseTo(posY + posH, 2);

    const dashedPath = container.querySelector('path[stroke-dasharray="5 4"]');
    expect(dashedPath).not.toBeNull();
    unmount();
  });

  it("renders refAreas clipped to yDomain, connectNulls, and endLabel", () => {
    const container = document.createElement("div");
    const unmount = mount(
      container,
      <SvgChart
        width={500}
        height={220}
        padRight={48}
        xKey="date"
        yDomain={[0, 10]}
        data={[
          { date: "D1", v: 2 },
          { date: "D2", v: null },
          { date: "D3", v: 7 },
        ]}
        refAreas={[
          { y1: 0, y2: 4, fill: "#ff0000", opacity: 0.15 },
          { y1: 8, y2: 20, fill: "#00ff00", opacity: 0.2 },
          { y1: 12, y2: 15, fill: "#0000ff", opacity: 0.2 }, // fully outside yDomain -> omitted
        ]}
        series={[
          {
            kind: "line",
            key: "v",
            color: "#112233",
            connectNulls: true,
            endLabel: (row, i) => (i === 2 ? `${row.v}` : null),
          },
        ]}
      />,
    );

    const svg = container.querySelector("svg")!;
    // 2 visible refAreas (the 3rd is outside [0, 10])
    const areaRects = [...svg.querySelectorAll("rect")].filter(
      (r) => r.getAttribute("fill") === "#ff0000" || r.getAttribute("fill") === "#00ff00",
    );
    expect(areaRects).toHaveLength(2);
    // connectNulls bridges D1 -> D3 into a single path
    const linePaths = [...svg.querySelectorAll("path")].filter(
      (p) => p.getAttribute("stroke") === "#112233",
    );
    expect(linePaths).toHaveLength(1);
    // endLabel rendered for index 2
    const texts = [...svg.querySelectorAll("text")].map((t) => t.textContent);
    expect(texts).toContain("7");
    unmount();
  });

  it("supports dataMin/dataMax yDomain and custom padTop/padBottom for sparklines", () => {
    const el = document.createElement("div");
    const unmount = mount(
      el,
      <SvgChart
        data={[
          { d: "1", v: 12.5 },
          { d: "2", v: 18.7 },
        ]}
        xKey="d"
        width={400}
        height={64}
        yDomain={["dataMin", "dataMax"]}
        yWidth={0}
        padRight={0}
        padTop={2}
        padBottom={2}
        series={[{ kind: "line", key: "v", color: "#22c55e" }]}
      />,
    );

    const path = el.querySelector('svg path[stroke="#22c55e"]');
    expect(path).not.toBeNull();
    // height=64, padTop=2, padBottom=2 -> y runs tightly from 62.00 (dataMin) to 2.00 (dataMax)
    expect(path?.getAttribute("d")).toBe("M0.00,62.00L400.00,2.00");
    unmount();
  });

  it("centers a flat series cleanly when yDomain is dataMin/dataMax", () => {
    const el = document.createElement("div");
    const unmount = mount(
      el,
      <SvgChart
        data={[
          { d: "1", v: 10 },
          { d: "2", v: 10 },
        ]}
        xKey="d"
        width={200}
        height={64}
        yDomain={["dataMin", "dataMax"]}
        yWidth={0}
        padRight={0}
        padTop={2}
        padBottom={2}
        series={[{ kind: "line", key: "v", color: "#22c55e" }]}
      />,
    );

    const path = el.querySelector('svg path[stroke="#22c55e"]');
    expect(path?.getAttribute("d")).toBe("M0.00,32.00L200.00,32.00");
    unmount();
  });

  it("clears hover state on touchcancel", () => {
    const el = document.createElement("div");
    const unmount = mount(
      el,
      <SvgChart
        data={[
          { d: "D1", v: 10 },
          { d: "D2", v: 20 },
        ]}
        xKey="d"
        width={400}
        height={200}
        series={[{ kind: "line", key: "v", color: "#3b82f6" }]}
        renderTooltip={(row) => <span class="tip">{row.d}</span>}
      />,
    );

    const svg = el.querySelector("svg")!;
    svg.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: 400, height: 200, right: 400, bottom: 200, x: 0, y: 0, toJSON() {} }) as DOMRect;

    const startEvt = new Event("touchstart", { bubbles: true }) as unknown as TouchEvent;
    Object.defineProperty(startEvt, "touches", { value: [{ clientX: 200 }] });
    svg.dispatchEvent(startEvt);
    expect(el.querySelector(".tip")).not.toBeNull();

    svg.dispatchEvent(new Event("touchcancel", { bubbles: true }));
    expect(el.querySelector(".tip")).toBeNull();
    unmount();
  });

  it("maps pointer coordinates accurately when SVG is CSS-scaled", () => {
    const clicked: string[] = [];
    const el = document.createElement("div");
    const unmount = mount(
      el,
      <SvgChart
        data={[
          { d: "D1", v: 10 },
          { d: "D2", v: 20 },
          { d: "D3", v: 30 },
        ]}
        xKey="d"
        width={600}
        height={200}
        yWidth={40}
        padRight={20}
        series={[{ kind: "line", key: "v", color: "#3b82f6" }]}
        onClick={(row) => clicked.push(row.d)}
      />,
    );

    const svg = el.querySelector("svg")!;
    // Rendered at half CSS width (300px vs 600 viewBox units)
    svg.getBoundingClientRect = () =>
      ({ left: 10, top: 0, width: 300, height: 100, right: 310, bottom: 100, x: 10, y: 0, toJSON() {} }) as DOMRect;

    // Right edge of plot in viewBox is x=580 -> CSS offset 290 -> clientX=300
    svg.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: 300 }));
    expect(clicked).toEqual(["D3"]);
    unmount();
  });

  it("skips rows with invalid X values in linear xScale mode", () => {
    const el = document.createElement("div");
    const unmount = mount(
      el,
      <SvgChart
        data={[
          { x: 0, v: 10 },
          { x: Number.NaN, v: 99 },
          { x: 10, v: 20 },
        ]}
        xKey="x"
        xScale="linear"
        width={400}
        height={200}
        series={[{ kind: "line", key: "v", color: "#10b981", dot: true }]}
      />,
    );

    // Invalid middle row splits the line into two single-point segments (no path) and renders only 2 dots
    const dots = el.querySelectorAll('svg circle[fill="#10b981"]');
    expect(dots).toHaveLength(2);
    unmount();
  });

  it("ignores non-finite refLines and normalizes inverted yDomain bounds", () => {
    const el = document.createElement("div");
    const unmount = mount(
      el,
      <SvgChart
        data={[
          { d: "D1", v: 10 },
          { d: "D2", v: 20 },
        ]}
        xKey="d"
        width={400}
        height={200}
        yDomain={[100, "auto"]}
        refLines={[{ y: Number.POSITIVE_INFINITY, stroke: "#ef4444", extendDomain: true }]}
        series={[{ kind: "line", key: "v", color: "#3b82f6" }]}
      />,
    );

    const svg = el.querySelector("svg")!;
    // Non-finite refLine must not render
    expect(svg.querySelector('line[stroke="#ef4444"]')).toBeNull();
    // Inverted yDomain [100, auto] normalized so at least 2 finite grid ticks render
    const yTicks = [...svg.querySelectorAll('text[text-anchor="end"]')].map((t) => Number(t.textContent));
    expect(yTicks.length).toBeGreaterThanOrEqual(2);
    expect(yTicks.every((n) => Number.isFinite(n))).toBe(true);
    unmount();
  });

  it("toggling showLegend does not recreate the <svg> element", () => {
    const showLegend = signal(false);
    const el = document.createElement("div");
    const unmount = mount(
      el,
      <SvgChart
        data={[
          { d: "D1", v: 10 },
          { d: "D2", v: 20 },
        ]}
        xKey="d"
        width={400}
        height={200}
        showLegend={showLegend}
        series={[{ kind: "line", key: "v", name: "Metric", color: "#3b82f6" }]}
      />,
    );

    const svgBefore = el.querySelector("svg");
    expect(svgBefore).not.toBeNull();
    expect(el.textContent).not.toContain("Metric");

    showLegend.set(true);
    expect(el.querySelector("svg")).toBe(svgBefore);
    expect(el.textContent).toContain("Metric");
    unmount();
  });
});
