export interface TreemapRect<T> {
  item: T;
  value: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

interface WeightedItem<T> {
  item: T;
  value: number;
  area: number;
}

function worstAspectRatio(row: readonly WeightedItem<unknown>[], side: number): number {
  if (row.length === 0 || side <= 0) return Infinity;
  let sum = 0;
  let minA = Infinity;
  let maxA = 0;
  for (const r of row) {
    sum += r.area;
    if (r.area < minA) minA = r.area;
    if (r.area > maxA) maxA = r.area;
  }
  if (sum <= 0 || minA <= 0) return Infinity;
  const s2 = side * side;
  const sum2 = sum * sum;
  return Math.max((s2 * maxA) / sum2, sum2 / (s2 * minA));
}

/**
 * Pure Squarified Treemap layout (Bruls, Huizing, van Wijk).
 * Filters non-positive values, sorts descending by value, and tiles [0, 0, width, height].
 */
export function layoutTreemap<T>(
  items: readonly T[],
  getValue: (item: T) => number,
  width: number,
  height: number,
): TreemapRect<T>[] {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return [];
  }

  const positive: Array<{ item: T; value: number }> = [];
  let total = 0;
  for (const item of items) {
    const v = getValue(item);
    if (Number.isFinite(v) && v > 0) {
      positive.push({ item, value: v });
      total += v;
    }
  }
  if (positive.length === 0 || total <= 0) return [];

  positive.sort((a, b) => b.value - a.value);

  const scale = (width * height) / total;
  const remaining: WeightedItem<T>[] = positive.map((p) => ({
    item: p.item,
    value: p.value,
    area: p.value * scale,
  }));

  const out: TreemapRect<T>[] = [];
  let rx = 0;
  let ry = 0;
  let rw = width;
  let rh = height;

  const commitRow = (row: WeightedItem<T>[]) => {
    const rowArea = row.reduce((acc, r) => acc + r.area, 0);
    if (rw >= rh) {
      // Tile vertically along the left edge (fixed height = rh)
      const colW = rh > 0 ? rowArea / rh : 0;
      let cy = ry;
      for (const r of row) {
        const ch = colW > 0 ? r.area / colW : 0;
        out.push({ item: r.item, value: r.value, x: rx, y: cy, width: colW, height: ch });
        cy += ch;
      }
      rx += colW;
      rw = Math.max(0, rw - colW);
    } else {
      // Tile horizontally along the top edge (fixed width = rw)
      const rowH = rw > 0 ? rowArea / rw : 0;
      let cx = rx;
      for (const r of row) {
        const cw = rowH > 0 ? r.area / rowH : 0;
        out.push({ item: r.item, value: r.value, x: cx, y: ry, width: cw, height: rowH });
        cx += cw;
      }
      ry += rowH;
      rh = Math.max(0, rh - rowH);
    }
  };

  let row: WeightedItem<T>[] = [];
  for (const next of remaining) {
    const side = Math.min(rw, rh);
    if (row.length === 0) {
      row.push(next);
      continue;
    }
    const curWorst = worstAspectRatio(row, side);
    const nextWorst = worstAspectRatio([...row, next], side);
    if (nextWorst <= curWorst) {
      row.push(next);
    } else {
      commitRow(row);
      row = [next];
    }
  }
  if (row.length > 0) {
    commitRow(row);
  }

  return out;
}
