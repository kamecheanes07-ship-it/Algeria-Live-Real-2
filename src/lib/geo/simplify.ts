/**
 * Ramer–Douglas–Peucker simplification for [[lon, lat], …] polylines.
 * Used when baking a national road overlay from a PBF (millions of points would
 * otherwise be megabytes of JSON for a 640 px map).
 */
export type LonLat = [number, number];

function sqSegDist(p: LonLat, a: LonLat, b: LonLat): number {
  let x = a[0], y = a[1];
  const dx = b[0] - x, dy = b[1] - y;
  if (dx !== 0 || dy !== 0) {
    const t = ((p[0] - x) * dx + (p[1] - y) * dy) / (dx * dx + dy * dy);
    if (t > 1) { x = b[0]; y = b[1]; } else if (t > 0) { x += dx * t; y += dy * t; }
  }
  return (p[0] - x) ** 2 + (p[1] - y) ** 2;
}

/** Keep the points that matter: no point is further than `tolerance` (degrees) from the kept line. */
export function simplifyLine(points: LonLat[], tolerance: number): LonLat[] {
  if (points.length < 3) return points;
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const sqTol = tolerance * tolerance;
  const stack: [number, number][] = [[0, points.length - 1]];
  while (stack.length) {
    const [first, last] = stack.pop()!;
    let maxD = 0, index = -1;
    for (let i = first + 1; i < last; i++) {
      const d = sqSegDist(points[i], points[first], points[last]);
      if (d > maxD) { maxD = d; index = i; }
    }
    if (maxD > sqTol && index > 0) {
      keep[index] = 1;
      stack.push([first, index], [index, last]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

/** Simplify a closed ring and make sure it stays closed. */
export function simplifyRing(points: LonLat[], tolerance: number): LonLat[] {
  if (points.length < 4) return points;
  const out = simplifyLine(points, tolerance);
  const [fx, fy] = out[0], [lx, ly] = out[out.length - 1];
  if (Math.abs(fx - lx) > 1e-9 || Math.abs(fy - ly) > 1e-9) out.push(out[0]);
  return out;
}
