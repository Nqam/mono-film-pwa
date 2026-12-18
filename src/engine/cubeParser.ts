import type { ImportedLut } from '../types/filter';

/**
 * Parses an Adobe/DaVinci .cube 3D LUT file into a packed 2D strip (size*size x size RGBA8)
 * ready for WebGL2 texture upload.
 */
export function parseCubeLut(text: string, fallbackName = 'Custom LUT'): ImportedLut {
  const lines = text.split(/\r?\n/);
  let title = fallbackName;
  let size = 0;
  const values: number[] = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const upper = line.toUpperCase();
    if (upper.startsWith('TITLE')) {
      const match = line.match(/TITLE\s+"?([^"]+)"?/i);
      if (match?.[1]) title = match[1].trim();
      continue;
    }
    if (upper.startsWith('LUT_1D_SIZE')) {
      throw new Error('1D LUT (.cube) пока не поддерживается — загрузите 3D LUT (LUT_3D_SIZE)');
    }
    if (upper.startsWith('LUT_3D_SIZE')) {
      size = parseInt(line.split(/\s+/)[1] ?? '0', 10);
      continue;
    }
    if (upper.startsWith('DOMAIN_MIN') || upper.startsWith('DOMAIN_MAX')) {
      continue;
    }

    const parts = line.split(/\s+/);
    if (parts.length >= 3) {
      const r = Number(parts[0]);
      const g = Number(parts[1]);
      const b = Number(parts[2]);
      if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
        values.push(r, g, b);
      }
    }
  }

  if (size < 2 || size > 65) {
    throw new Error('Некорректный или неподдерживаемый размер 3D LUT (ожидается LUT_3D_SIZE 2..65)');
  }

  const expectedCount = size * size * size * 3;
  if (values.length < expectedCount) {
    throw new Error(`Недостаточно точек в .cube файле (${values.length / 3} из ${size * size * size})`);
  }

  // Pack as 2D texture strip: width = size * size, height = size
  // Standard .cube order: R fastest, then G, then B.
  // Strip coordinates: x = r + b * size, y = g
  const width = size * size;
  const height = size;
  const data = new Uint8Array(width * height * 4);

  let idx = 0;
  for (let b = 0; b < size; b++) {
    for (let g = 0; g < size; g++) {
      for (let r = 0; r < size; r++) {
        const px = r + b * size;
        const py = g;
        const out = (py * width + px) * 4;
        data[out] = Math.max(0, Math.min(255, Math.round(values[idx] * 255)));
        data[out + 1] = Math.max(0, Math.min(255, Math.round(values[idx + 1] * 255)));
        data[out + 2] = Math.max(0, Math.min(255, Math.round(values[idx + 2] * 255)));
        data[out + 3] = 255;
        idx += 3;
      }
    }
  }

  return {
    id: `lut_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    name: title,
    size,
    data,
  };
}
