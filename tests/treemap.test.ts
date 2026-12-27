import { describe, expect, it } from "vitest";
import { layoutTreemap } from "underreact-chart";

describe("layoutTreemap", () => {
  it("returns empty array for empty, non-positive, or invalid dimensions", () => {
    expect(layoutTreemap([], (x: number) => x, 400, 300)).toEqual([]);
    expect(layoutTreemap([0, -5, Number.NaN], (x) => x, 400, 300)).toEqual([]);
    expect(layoutTreemap([10, 20], (x) => x, 0, 300)).toEqual([]);
    expect(layoutTreemap([10, 20], (x) => x, 400, -10)).toEqual([]);
  });

  it("tiles container cleanly with proportional areas and no overlaps", () => {
    const items = [
      { name: "VOO", value: 500 },
      { name: "BTC", value: 250 },
      { name: "QQQ", value: 150 },
      { name: "SGOV", value: 75 },
      { name: "GLD", value: 25 },
    ];
    const W = 800;
    const H = 400;
    const rects = layoutTreemap(items, (it) => it.value, W, H);

    expect(rects).toHaveLength(items.length);
    const totalValue = items.reduce((s, it) => s + it.value, 0);
    const totalArea = rects.reduce((s, r) => s + r.width * r.height, 0);
    expect(totalArea).toBeCloseTo(W * H, 4);

    for (const r of rects) {
      expect(r.x).toBeGreaterThanOrEqual(-1e-6);
      expect(r.y).toBeGreaterThanOrEqual(-1e-6);
      expect(r.x + r.width).toBeLessThanOrEqual(W + 1e-6);
      expect(r.y + r.height).toBeLessThanOrEqual(H + 1e-6);
      expect(r.width * r.height).toBeCloseTo((r.value / totalValue) * W * H, 4);
    }

    // Verify pairwise non-overlap
    for (let i = 0; i < rects.length; i += 1) {
      for (let j = i + 1; j < rects.length; j += 1) {
        const a = rects[i];
        const b = rects[j];
        const overlapX = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
        const overlapY = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
        expect(Math.min(overlapX, overlapY)).toBeLessThanOrEqual(1e-6);
      }
    }
  });
});
