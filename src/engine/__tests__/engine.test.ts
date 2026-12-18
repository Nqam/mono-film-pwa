import { describe, expect, it } from 'vitest';
import { BUILTIN_PRESETS } from '../../data/presets';
import { bakeCurvesTextureData, buildCurveLut } from '../curves';
import { parseCubeLut } from '../cubeParser';
import { LruCache } from '../imageLoader';
import { uniqueFileName } from '../../utils/exportHelper';
import { DEFAULT_CURVES } from '../../types/filter';

describe('MONO Filter Engine', () => {
  it('contains 91+ unique built-in presets including 7 rainbow Partial Color filters', () => {
    expect(BUILTIN_PRESETS.length).toBeGreaterThanOrEqual(91);
    const ids = new Set(BUILTIN_PRESETS.map((p) => p.id));
    expect(ids.size).toBe(BUILTIN_PRESETS.length);

    for (const preset of BUILTIN_PRESETS) {
      expect(preset.code.trim().length).toBeGreaterThan(0);
      expect(preset.name.trim().length).toBeGreaterThan(0);
      expect(Number.isFinite(preset.params.exposure)).toBe(true);
      expect(Number.isFinite(preset.params.contrast)).toBe(true);
      expect(Number.isFinite(preset.params.grain)).toBe(true);
    }

    const partialIds = ['pc-r', 'pc-o', 'pc-y', 'pc-g', 'pc-c', 'pc-b', 'pc-v'];
    for (const id of partialIds) {
      const pr = BUILTIN_PRESETS.find((p) => p.id === id);
      expect(pr).toBeDefined();
      expect(pr?.category).toBe('unusual');
      expect(pr?.params.partialColor).toBeDefined();
      expect(pr!.params.partialColor!.hue).toBeGreaterThanOrEqual(0);
      expect(pr!.params.partialColor!.range).toBeGreaterThan(0);
    }
  });

  it('bakes monotone cubic spline curves cleanly into 0..255 LUTs', () => {
    const identity = buildCurveLut([
      { x: 0, y: 0 },
      { x: 1, y: 1 },
    ]);
    expect(identity.length).toBe(256);
    expect(identity[0]).toBe(0);
    expect(identity[128]).toBe(128);
    expect(identity[255]).toBe(255);

    const sCurve = buildCurveLut([
      { x: 0, y: 0.04 },
      { x: 0.25, y: 0.19 },
      { x: 0.75, y: 0.82 },
      { x: 1, y: 0.98 },
    ]);
    for (let i = 1; i < 256; i++) {
      expect(sCurve[i]).toBeGreaterThanOrEqual(sCurve[i - 1]);
      expect(sCurve[i]).toBeLessThanOrEqual(255);
    }

    const packed = bakeCurvesTextureData(DEFAULT_CURVES);
    expect(packed.length).toBe(256 * 4);
  });

  it('parses valid .cube 3D LUT files and rejects malformed LUTs', () => {
    const cubeText = [
      'TITLE "Test Film LUT"',
      'LUT_3D_SIZE 2',
      '0.0 0.0 0.0',
      '1.0 0.0 0.0',
      '0.0 1.0 0.0',
      '1.0 1.0 0.0',
      '0.0 0.0 1.0',
      '1.0 0.0 1.0',
      '0.0 1.0 1.0',
      '1.0 1.0 1.0',
    ].join('\n');

    const parsed = parseCubeLut(cubeText);
    expect(parsed.name).toBe('Test Film LUT');
    expect(parsed.size).toBe(2);
    expect(parsed.data.length).toBe(2 * 2 * 2 * 4);

    expect(() => parseCubeLut('INVALID LUT')).toThrow();
  });

  it('evicts oldest entries in LruCache to bound memory usage', () => {
    const cache = new LruCache<string, number>(3);
    cache.set('a', 1);
    cache.set('b', 2);
    cache.set('c', 3);
    expect(cache.get('a')).toBe(1); // refresh 'a'
    cache.set('d', 4); // should evict 'b'
    expect(cache.size).toBe(3);
    expect(cache.get('b')).toBeUndefined();
    expect(cache.get('a')).toBe(1);
    expect(cache.get('d')).toBe(4);
  });

  it('rejects 1D .cube LUTs and supports case-insensitive 3D headers', () => {
    expect(() =>
      parseCubeLut(['lut_1d_size 2', '0 0 0', '1 1 1'].join('\n')),
    ).toThrow(/1D LUT/i);

    const lower = [
      'title "Lowercase LUT"',
      'lut_3d_size 2',
      '0 0 0',
      '1 0 0',
      '0 1 0',
      '1 1 0',
      '0 0 1',
      '1 0 1',
      '0 1 1',
      '1 1 1',
    ].join('\n');
    const parsed = parseCubeLut(lower);
    expect(parsed.name).toBe('Lowercase LUT');
    expect(parsed.size).toBe(2);
  });

  it('supports LruCache.deleteByPrefix without evicting unrelated keys', () => {
    const cache = new LruCache<string, string>(10);
    cache.set('ph1_a6', '1');
    cache.set('ph1_b5', '2');
    cache.set('ph2_a6', '3');
    cache.deleteByPrefix('ph1_');
    expect(cache.get('ph1_a6')).toBeUndefined();
    expect(cache.get('ph1_b5')).toBeUndefined();
    expect(cache.get('ph2_a6')).toBe('3');
  });

  it('deduplicates and sanitizes exported batch filenames', () => {
    const used = new Set<string>();
    expect(uniqueFileName('IMG_0001', 'jpg', used)).toBe('IMG_0001_MONO.jpg');
    expect(uniqueFileName('IMG_0001', 'jpg', used)).toBe('IMG_0001_MONO_2.jpg');
    expect(uniqueFileName('img_0001', 'jpg', used)).toBe('img_0001_MONO_3.jpg');
    expect(uniqueFileName('bad:name/here', 'webp', used)).toBe('bad_name_here_MONO.webp');
  });
});
