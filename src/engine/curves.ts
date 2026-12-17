import type { CurvePoint, ToneCurves } from '../types/filter';

/**
 * Fritsch–Carlson monotone cubic spline interpolation baked into a 256-entry LUT (0..255).
 * Prevents overshoot/ringing and guarantees smooth tonal transitions.
 */
export function buildCurveLut(rawPoints: CurvePoint[]): Uint8Array {
  const lut = new Uint8Array(256);
  const sorted = [...rawPoints]
    .filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y))
    .sort((a, b) => a.x - b.x)
    .map((p) => ({
      x: Math.max(0, Math.min(1, p.x)),
      y: Math.max(0, Math.min(1, p.y)),
    }));

  // Deduplicate near-identical x values
  const pts: CurvePoint[] = [];
  for (const p of sorted) {
    if (pts.length === 0 || p.x - pts[pts.length - 1].x > 1e-4) {
      pts.push(p);
    } else {
      pts[pts.length - 1] = p;
    }
  }

  if (pts.length === 0) {
    for (let i = 0; i < 256; i++) lut[i] = i;
    return lut;
  }

  if (pts.length === 1) {
    const val = Math.round(pts[0].y * 255);
    lut.fill(val);
    return lut;
  }

  const n = pts.length;
  const dx = new Float64Array(n - 1);
  const dy = new Float64Array(n - 1);
  const m = new Float64Array(n);

  for (let i = 0; i < n - 1; i++) {
    dx[i] = pts[i + 1].x - pts[i].x;
    dy[i] = pts[i + 1].y - pts[i].y;
  }

  const d = new Float64Array(n - 1);
  for (let i = 0; i < n - 1; i++) {
    d[i] = dx[i] > 0 ? dy[i] / dx[i] : 0;
  }

  m[0] = d[0];
  m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) {
    if (d[i - 1] * d[i] <= 0) {
      m[i] = 0;
    } else {
      const w1 = 2 * dx[i] + dx[i - 1];
      const w2 = dx[i] + 2 * dx[i - 1];
      m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i]);
    }
  }

  // Fritsch-Carlson overshoot guard
  for (let i = 0; i < n - 1; i++) {
    if (Math.abs(d[i]) < 1e-8) {
      m[i] = 0;
      m[i + 1] = 0;
    } else {
      const alpha = m[i] / d[i];
      const beta = m[i + 1] / d[i];
      const s = alpha * alpha + beta * beta;
      if (s > 9) {
        const tau = 3 / Math.sqrt(s);
        m[i] = tau * alpha * d[i];
        m[i + 1] = tau * beta * d[i];
      }
    }
  }

  let seg = 0;
  for (let i = 0; i < 256; i++) {
    const x = i / 255;
    if (x <= pts[0].x) {
      lut[i] = Math.round(pts[0].y * 255);
      continue;
    }
    if (x >= pts[n - 1].x) {
      lut[i] = Math.round(pts[n - 1].y * 255);
      continue;
    }
    while (seg < n - 2 && x > pts[seg + 1].x) seg++;
    const h = dx[seg];
    const t = h > 0 ? (x - pts[seg].x) / h : 0;
    const t2 = t * t;
    const t3 = t2 * t;
    const h00 = 2 * t3 - 3 * t2 + 1;
    const h10 = t3 - 2 * t2 + t;
    const h01 = -2 * t3 + 3 * t2;
    const h11 = t3 - t2;
    const y =
      h00 * pts[seg].y +
      h10 * h * m[seg] +
      h01 * pts[seg + 1].y +
      h11 * h * m[seg + 1];
    lut[i] = Math.max(0, Math.min(255, Math.round(y * 255)));
  }

  return lut;
}

/**
 * Packs R, G, B, and Master RGB curves into a 256x1 RGBA8 texture buffer.
 */
export function bakeCurvesTextureData(curves: ToneCurves): Uint8Array {
  const rLut = buildCurveLut(curves.r);
  const gLut = buildCurveLut(curves.g);
  const bLut = buildCurveLut(curves.b);
  const rgbLut = buildCurveLut(curves.rgb);

  const rgba = new Uint8Array(256 * 4);
  for (let i = 0; i < 256; i++) {
    rgba[i * 4] = rLut[i];
    rgba[i * 4 + 1] = gLut[i];
    rgba[i * 4 + 2] = bLut[i];
    rgba[i * 4 + 3] = rgbLut[i];
  }
  return rgba;
}
