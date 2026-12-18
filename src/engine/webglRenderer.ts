import type {
  FilterParams,
  HSLBandKey,
  ImportedLut,
  TransformParams,
} from '../types/filter';
import { bakeCurvesTextureData } from './curves';
import { compositeTransformAndText } from './transformCompositor';

const VERTEX_SHADER = `#version 300 es
in vec2 aPosition;
out vec2 vUv;
void main() {
  vUv = aPosition * 0.5 + 0.5;
  gl_Position = vec4(aPosition, 0.0, 1.0);
}
`;

const FRAGMENT_SHADER = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uImage;
uniform sampler2D uCurves;
uniform sampler2D uLut;

uniform vec2 uResolution;
uniform float uIntensity;
uniform float uHasLut;
uniform float uLutSize;

// Light
uniform float uExposure;
uniform float uContrast;
uniform float uHighlights;
uniform float uShadows;
uniform float uWhites;
uniform float uBlacks;
uniform float uFade;

// Color
uniform float uTemperature;
uniform float uTint;
uniform float uVibrance;
uniform float uSaturation;
uniform float uSkinTone;
uniform float uBw;
uniform vec3 uBwMix;

// Split Toning
uniform float uShadowHue;
uniform float uShadowSat;
uniform float uHighlightHue;
uniform float uHighlightSat;
uniform float uSplitBalance;

// 8-band HSL (x=hue, y=sat, z=lum)
uniform vec3 uHsl[8];

// Film & Optics
uniform float uGrain;
uniform float uGrainSize;
uniform float uHalation;
uniform float uVignette;
uniform float uVignetteFeather;
uniform float uSharpen;
uniform float uClarity;
uniform float uChromatic;
uniform float uInvert;

// Color Matrix & Duotone
uniform float uHasMatrix;
uniform mat3 uColorMatrix;
uniform float uDuotoneAmount;
uniform vec3 uDuotoneShadow;
uniform vec3 uDuotoneHighlight;

// Fujifilm-style Partial Color
uniform float uHasPartialColor;
uniform float uPartialHue;
uniform float uPartialRange;
uniform float uPartialSatBoost;

vec3 rgb2hsl(vec3 c) {
  float maxC = max(max(c.r, c.g), c.b);
  float minC = min(min(c.r, c.g), c.b);
  float l = (maxC + minC) * 0.5;
  float s = 0.0;
  float h = 0.0;
  if (maxC != minC) {
    float d = maxC - minC;
    s = l > 0.5 ? d / (2.0 - maxC - minC) : d / (maxC + minC);
    if (maxC == c.r) h = (c.g - c.b) / d + (c.g < c.b ? 6.0 : 0.0);
    else if (maxC == c.g) h = (c.b - c.r) / d + 2.0;
    else h = (c.r - c.g) / d + 4.0;
    h /= 6.0;
  }
  return vec3(h, s, l);
}

float hue2rgb(float p, float q, float t) {
  if (t < 0.0) t += 1.0;
  if (t > 1.0) t -= 1.0;
  if (t < 1.0 / 6.0) return p + (q - p) * 6.0 * t;
  if (t < 0.5) return q;
  if (t < 2.0 / 3.0) return p + (q - p) * (2.0 / 3.0 - t) * 6.0;
  return p;
}

vec3 hsl2rgb(vec3 hsl) {
  float h = hsl.x;
  float s = hsl.y;
  float l = hsl.z;
  if (s <= 0.0001) return vec3(l);
  float q = l < 0.5 ? l * (1.0 + s) : l + s - l * s;
  float p = 2.0 * l - q;
  return vec3(
    hue2rgb(p, q, h + 1.0 / 3.0),
    hue2rgb(p, q, h),
    hue2rgb(p, q, h - 1.0 / 3.0)
  );
}

float hueDistance(float h1, float h2) {
  float d = abs(h1 - h2);
  return min(d, 1.0 - d);
}

vec3 sampleLut3D(vec3 c, float sz) {
  vec3 scaled = clamp(c, 0.0, 1.0) * (sz - 1.0);
  float b0 = floor(scaled.b);
  float b1 = min(sz - 1.0, b0 + 1.0);
  float fb = scaled.b - b0;

  float texW = sz * sz;
  float texH = sz;

  vec2 uv0 = vec2((scaled.r + 0.5 + b0 * sz) / texW, (scaled.g + 0.5) / texH);
  vec2 uv1 = vec2((scaled.r + 0.5 + b1 * sz) / texW, (scaled.g + 0.5) / texH);

  vec3 c0 = texture(uLut, uv0).rgb;
  vec3 c1 = texture(uLut, uv1).rgb;
  return mix(c0, c1, fb);
}

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

void main() {
  vec2 uv = vec2(vUv.x, 1.0 - vUv.y);
  vec4 origSample = texture(uImage, uv);
  vec3 orig = origSample.rgb;
  vec3 col = orig;

  // 1. Radial Chromatic Aberration (resolution-independent)
  if (uChromatic > 0.001) {
    vec2 dir = uv - 0.5;
    float shift = uChromatic * 0.0085 * dot(dir, dir);
    col.r = texture(uImage, clamp(uv + dir * shift, 0.0, 1.0)).r;
    col.b = texture(uImage, clamp(uv - dir * shift, 0.0, 1.0)).b;
  }

  // 2. Sharpen & Local Clarity (isotropic normalized radius so thumbnails match 4K on any aspect ratio)
  float minDim = max(1.0, min(uResolution.x, uResolution.y));
  vec2 uvIso = vec2(minDim / max(1.0, uResolution.x), minDim / max(1.0, uResolution.y)) / 1000.0;
  if (uSharpen > 0.001 || abs(uClarity) > 0.001) {
    vec2 stepSharp = uvIso * 1.4;
    vec2 stepClar = uvIso * 6.0;

    if (uSharpen > 0.001) {
      vec3 blurS = (
        texture(uImage, clamp(uv + vec2(stepSharp.x, 0.0), 0.0, 1.0)).rgb +
        texture(uImage, clamp(uv - vec2(stepSharp.x, 0.0), 0.0, 1.0)).rgb +
        texture(uImage, clamp(uv + vec2(0.0, stepSharp.y), 0.0, 1.0)).rgb +
        texture(uImage, clamp(uv - vec2(0.0, stepSharp.y), 0.0, 1.0)).rgb
      ) * 0.25;
      col += (col - blurS) * (uSharpen * 1.35);
    }

    if (abs(uClarity) > 0.001) {
      vec3 blurC = (
        texture(uImage, clamp(uv + vec2(stepClar.x, stepClar.y), 0.0, 1.0)).rgb +
        texture(uImage, clamp(uv + vec2(-stepClar.x, stepClar.y), 0.0, 1.0)).rgb +
        texture(uImage, clamp(uv + vec2(stepClar.x, -stepClar.y), 0.0, 1.0)).rgb +
        texture(uImage, clamp(uv + vec2(-stepClar.x, -stepClar.y), 0.0, 1.0)).rgb
      ) * 0.25;
      float lumC = dot(col, vec3(0.299, 0.587, 0.114));
      float midMask = 1.0 - abs(lumC - 0.5) * 2.0;
      col += (col - blurC) * (uClarity * 0.65 * clamp(midMask, 0.15, 1.0));
    }
  }

  col = clamp(col, 0.0, 1.0);

  // 3. Exposure
  if (abs(uExposure) > 0.001) {
    col *= pow(2.0, uExposure * 1.85);
  }

  // 4. White Balance (Temperature & Tint)
  col.r += uTemperature * 0.16;
  col.b -= uTemperature * 0.16;
  col.g += uTint * 0.12;
  col.r -= uTint * 0.06;
  col.b -= uTint * 0.06;
  col = clamp(col, 0.0, 1.0);

  // 5. Highlights / Shadows / Whites / Blacks
  float lum = dot(col, vec3(0.299, 0.587, 0.114));
  if (abs(uHighlights) > 0.001) {
    float hiMask = smoothstep(0.45, 1.0, lum);
    col += uHighlights * 0.36 * hiMask;
  }
  if (abs(uShadows) > 0.001) {
    float shMask = 1.0 - smoothstep(0.0, 0.55, lum);
    col += uShadows * 0.36 * shMask;
  }
  if (abs(uWhites) > 0.001) {
    float whMask = smoothstep(0.68, 1.0, lum);
    col += uWhites * 0.28 * whMask;
  }
  if (abs(uBlacks) > 0.001) {
    float blMask = 1.0 - smoothstep(0.0, 0.32, lum);
    col += uBlacks * 0.28 * blMask;
  }
  col = clamp(col, 0.0, 1.0);

  // 6. Contrast
  if (abs(uContrast) > 0.001) {
    float cFactor = 1.0 + uContrast * 0.85;
    col = clamp((col - 0.5) * cFactor + 0.5, 0.0, 1.0);
  }

  // 7. Tone Curves (R, G, B then Master RGB) with exact texel-center remapping
  col.r = texture(uCurves, vec2((col.r * 255.0 + 0.5) / 256.0, 0.5)).r;
  col.g = texture(uCurves, vec2((col.g * 255.0 + 0.5) / 256.0, 0.5)).g;
  col.b = texture(uCurves, vec2((col.b * 255.0 + 0.5) / 256.0, 0.5)).b;
  col.r = texture(uCurves, vec2((col.r * 255.0 + 0.5) / 256.0, 0.5)).a;
  col.g = texture(uCurves, vec2((col.g * 255.0 + 0.5) / 256.0, 0.5)).a;
  col.b = texture(uCurves, vec2((col.b * 255.0 + 0.5) / 256.0, 0.5)).a;

  // 8. Optional 3x3 Color Matrix (Infrared / LomoChrome / Cross-Process)
  if (uHasMatrix > 0.5) {
    col = clamp(uColorMatrix * col, 0.0, 1.0);
  }

  // 9. Optional 3D LUT (.cube)
  if (uHasLut > 0.5) {
    col = sampleLut3D(col, uLutSize);
  }

  // 10. 8-Band HSL & Skin Tone
  bool hasHsl = abs(uSkinTone) > 0.001;
  for (int i = 0; i < 8; i++) {
    if (dot(abs(uHsl[i]), vec3(1.0)) > 0.001) {
      hasHsl = true;
      break;
    }
  }
  if (hasHsl) {
    vec3 hsl = rgb2hsl(col);
    float centers[8] = float[8](0.0, 0.083, 0.167, 0.333, 0.5, 0.639, 0.778, 0.889);
    float widths[8] = float[8](0.09, 0.09, 0.10, 0.14, 0.12, 0.13, 0.12, 0.11);
    float hueShift = 0.0;
    float satShift = 0.0;
    float lumShift = 0.0;
    for (int i = 0; i < 8; i++) {
      float w = smoothstep(widths[i], 0.0, hueDistance(hsl.x, centers[i]));
      hueShift += w * uHsl[i].x * 0.14;
      satShift += w * uHsl[i].y * 0.85;
      lumShift += w * uHsl[i].z * 0.32;
    }
    // Skin tone targets warm orange-red hues (~25 deg = 0.07)
    float skinW = smoothstep(0.11, 0.0, hueDistance(hsl.x, 0.07)) * smoothstep(0.05, 0.3, hsl.y);
    hueShift += skinW * uSkinTone * 0.06;

    hsl.x = fract(hsl.x + hueShift + 1.0);
    hsl.y = clamp(hsl.y * (1.0 + satShift), 0.0, 1.0);
    hsl.z = clamp(hsl.z + lumShift * hsl.y, 0.0, 1.0);
    col = hsl2rgb(hsl);
  }

  // 11. Vibrance & Saturation
  float luma = dot(col, vec3(0.299, 0.587, 0.114));
  if (abs(uVibrance) > 0.001) {
    float maxCh = max(max(col.r, col.g), col.b);
    float minCh = min(min(col.r, col.g), col.b);
    float satCur = maxCh - minCh;
    float vibAmt = uVibrance * (1.0 - satCur) * 0.9;
    col = mix(vec3(luma), col, clamp(1.0 + vibAmt, 0.0, 2.5));
  }
  if (abs(uSaturation) > 0.001) {
    col = mix(vec3(luma), col, clamp(1.0 + uSaturation, 0.0, 2.5));
  }
  col = clamp(col, 0.0, 1.0);

  // 12. Monochrome B&W Mix & Optional Duotone
  if (uBw > 0.001) {
    vec3 normMix = uBwMix / max(0.001, (uBwMix.r + uBwMix.g + uBwMix.b));
    float mono = clamp(dot(col, normMix), 0.0, 1.0);
    col = mix(col, vec3(mono), uBw);
  }
  if (uDuotoneAmount > 0.001) {
    float monoD = dot(col, vec3(0.299, 0.587, 0.114));
    vec3 duo = mix(uDuotoneShadow, uDuotoneHighlight, smoothstep(0.05, 0.95, monoD));
    col = mix(col, duo, uDuotoneAmount);
  }

  // 12b. Fujifilm-style Partial Color (keep target rainbow hue, desaturate all else)
  if (uHasPartialColor > 0.5) {
    vec3 pHsl = rgb2hsl(col);
    float dHue = hueDistance(pHsl.x, uPartialHue / 360.0);
    float halfWidth = uPartialRange / 360.0;
    float hueKeep = smoothstep(halfWidth * 1.45, halfWidth * 0.55, dHue);
    float satKeep = smoothstep(0.08, 0.24, pHsl.y);
    float lumKeep = smoothstep(0.04, 0.14, pHsl.z) * (1.0 - smoothstep(0.90, 0.99, pHsl.z));
    float keepMask = clamp(hueKeep * satKeep * lumKeep, 0.0, 1.0);
    float monoP = dot(col, vec3(0.299, 0.587, 0.114));
    vec3 boosted = mix(vec3(monoP), col, 1.0 + uPartialSatBoost);
    col = mix(vec3(monoP), clamp(boosted, 0.0, 1.0), keepMask);
  }

  // 13. Split Toning (luminance-preserving photographic tinting)
  if (uShadowSat > 0.001 || uHighlightSat > 0.001) {
    float lumS = dot(col, vec3(0.299, 0.587, 0.114));
    float pivot = clamp(0.5 - uSplitBalance * 0.35, 0.1, 0.9);
    if (uShadowSat > 0.001) {
      vec3 shTint = hsl2rgb(vec3(uShadowHue / 360.0, 0.75, 0.52));
      float wSh = (1.0 - smoothstep(0.0, pivot + 0.16, lumS)) * uShadowSat;
      col = clamp(col + (shTint - 0.5) * wSh * 0.38, 0.0, 1.0);
    }
    if (uHighlightSat > 0.001) {
      vec3 hiTint = hsl2rgb(vec3(uHighlightHue / 360.0, 0.75, 0.55));
      float wHi = smoothstep(pivot - 0.16, 1.0, lumS) * uHighlightSat;
      col = mix(col, clamp(col * mix(vec3(1.0), hiTint * 1.3, 0.55) + (hiTint - 0.5) * 0.14, 0.0, 1.0), wHi * 0.65);
    }
  }

  // 14. Halation (CineStill red-orange bloom around bright highlights, isotropic)
  if (uHalation > 0.001) {
    vec2 hStep = uvIso * 9.5;
    vec3 hBloom = vec3(0.0);
    hBloom += max(vec3(0.0), texture(uImage, clamp(uv + vec2(hStep.x, 0.0), 0.0, 1.0)).rgb - 0.74);
    hBloom += max(vec3(0.0), texture(uImage, clamp(uv - vec2(hStep.x, 0.0), 0.0, 1.0)).rgb - 0.74);
    hBloom += max(vec3(0.0), texture(uImage, clamp(uv + vec2(0.0, hStep.y), 0.0, 1.0)).rgb - 0.74);
    hBloom += max(vec3(0.0), texture(uImage, clamp(uv - vec2(0.0, hStep.y), 0.0, 1.0)).rgb - 0.74);
    float hLum = dot(hBloom * 0.25, vec3(0.333));
    col += vec3(1.0, 0.24, 0.06) * hLum * uHalation * 1.65;
  }

  // 15. Fade (matte black floor lift)
  if (uFade > 0.001) {
    float lift = uFade * 0.22;
    col = col * (1.0 - lift) + lift;
  }

  // 16. Resolution- & orientation-independent Organic Film Grain
  if (uGrain > 0.001) {
    float minDim = max(1.0, min(uResolution.x, uResolution.y));
    float cell = mix(1400.0, 480.0, uGrainSize);
    vec2 gCoord = floor(uv * (uResolution / minDim) * cell);
    float n = hash12(gCoord) - 0.5;
    float lumG = dot(col, vec3(0.299, 0.587, 0.114));
    float grainWeight = 1.0 - abs(lumG - 0.42) * 0.7;
    col += n * uGrain * 0.36 * grainWeight;
  }

  // 17. Vignette
  if (abs(uVignette) > 0.001) {
    vec2 d = (uv - 0.5) * 1.4142;
    float dist = length(d);
    float inner = mix(0.28, 0.62, uVignetteFeather);
    float vig = smoothstep(inner, 1.15, dist);
    col = mix(col, col * (1.0 + uVignette * 0.85), vig);
  }

  col = clamp(col, 0.0, 1.0);

  // 18. Optional Negative Invert
  if (uInvert > 0.5) {
    col = 1.0 - col;
  }

  // 19. Master Filter Intensity Blend
  col = mix(orig, col, clamp(uIntensity, 0.0, 1.0));
  fragColor = vec4(clamp(col, 0.0, 1.0), origSample.a);
}
`;

const HSL_ORDER: HSLBandKey[] = [
  'red',
  'orange',
  'yellow',
  'green',
  'aqua',
  'blue',
  'purple',
  'magenta',
];

function compileShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new Error('Failed to create WebGL2 shader');
  gl.shaderSource(shader, src);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const err = gl.getShaderInfoLog(shader) || 'Unknown shader compile error';
    gl.deleteShader(shader);
    throw new Error(err);
  }
  return shader;
}

class MonoWebGLRenderer {
  private canvas: HTMLCanvasElement | null = null;
  private gl: WebGL2RenderingContext | null = null;
  private program: WebGLProgram | null = null;
  private vao: WebGLVertexArrayObject | null = null;
  private curvesTex: WebGLTexture | null = null;
  private lutTex: WebGLTexture | null = null;
  private defaultLutTex: WebGLTexture | null = null;
  private activeLutId: string | null = null;
  private sourceCache = new Map<string, WebGLTexture>();
  private uniformLocs = new Map<string, WebGLUniformLocation | null>();
  private hslBuf = new Float32Array(24);
  private matBuf = new Float32Array(9);
  private lastCurvesRef: FilterParams['curves'] | null = null;
  private histCanvas: HTMLCanvasElement | null = null;
  private maxCacheSize = 24;
  private maxTextureSize = 4096;
  private isWebGLAvailable = true;

  private getU(name: string): WebGLUniformLocation | null {
    if (!this.gl || !this.program) return null;
    if (this.uniformLocs.has(name)) return this.uniformLocs.get(name)!;
    const loc = this.gl.getUniformLocation(this.program, name);
    this.uniformLocs.set(name, loc);
    return loc;
  }

  private resetContextState(): void {
    this.gl = null;
    this.program = null;
    this.vao = null;
    this.curvesTex = null;
    this.lutTex = null;
    this.defaultLutTex = null;
    this.activeLutId = null;
    this.lastCurvesRef = null;
    this.uniformLocs.clear();
    this.sourceCache.clear();
  }

  public clearActiveLut(): void {
    if (this.lutTex && this.gl) {
      this.gl.deleteTexture(this.lutTex);
    }
    this.lutTex = null;
    this.activeLutId = null;
  }

  private downsampleLutStrip(lut: ImportedLut, targetSize: number): { size: number; data: Uint8Array } {
    const srcS = lut.size;
    const srcW = srcS * srcS;
    const dstW = targetSize * targetSize;
    const out = new Uint8Array(dstW * targetSize * 4);
    for (let b = 0; b < targetSize; b++) {
      const sb = Math.min(srcS - 1, Math.round((b / (targetSize - 1)) * (srcS - 1)));
      for (let g = 0; g < targetSize; g++) {
        const sg = Math.min(srcS - 1, Math.round((g / (targetSize - 1)) * (srcS - 1)));
        for (let r = 0; r < targetSize; r++) {
          const sr = Math.min(srcS - 1, Math.round((r / (targetSize - 1)) * (srcS - 1)));
          const sIdx = (sg * srcW + (sr + sb * srcS)) * 4;
          const dIdx = (g * dstW + (r + b * targetSize)) * 4;
          out[dIdx] = lut.data[sIdx];
          out[dIdx + 1] = lut.data[sIdx + 1];
          out[dIdx + 2] = lut.data[sIdx + 2];
          out[dIdx + 3] = 255;
        }
      }
    }
    return { size: targetSize, data: out };
  }

  private ensureInit(): boolean {
    if (!this.isWebGLAvailable) return false;
    if (this.gl && this.program && !this.gl.isContextLost()) return true;

    try {
      const canvas = this.canvas ?? document.createElement('canvas');
      if (!this.canvas) {
        this.canvas = canvas;
        canvas.addEventListener('webglcontextlost', (e) => {
          e.preventDefault();
          this.resetContextState();
        });
        canvas.addEventListener('webglcontextrestored', () => {
          this.ensureInit();
        });
      }

      const gl = canvas.getContext('webgl2', {
        alpha: true,
        antialias: false,
        depth: false,
        stencil: false,
        preserveDrawingBuffer: true,
        powerPreference: 'default',
      });
      if (!gl) {
        this.isWebGLAvailable = false;
        return false;
      }
      // Transient context loss: wait for webglcontextrestored instead of disabling WebGL2 permanently
      if (gl.isContextLost()) {
        return false;
      }

      const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
      const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
      const prog = gl.createProgram();
      if (!prog) throw new Error('Failed to create WebGL2 program');
      gl.attachShader(prog, vs);
      gl.attachShader(prog, fs);
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        throw new Error(gl.getProgramInfoLog(prog) || 'Shader link error');
      }
      gl.deleteShader(vs);
      gl.deleteShader(fs);

      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
        gl.STATIC_DRAW,
      );
      const loc = gl.getAttribLocation(prog, 'aPosition');
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

      // Curves 256x1 texture
      const curvesTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, curvesTex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

      // Default 1x1 LUT texture
      const defLut = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, defLut);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        1,
        1,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        new Uint8Array([0, 0, 0, 255]),
      );

      this.gl = gl;
      this.program = prog;
      this.vao = vao;
      this.curvesTex = curvesTex;
      this.defaultLutTex = defLut;
      this.uniformLocs.clear();
      this.lastCurvesRef = null;
      this.maxTextureSize = Math.min(
        16384,
        Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 8192,
      );
      return true;
    } catch {
      this.isWebGLAvailable = false;
      return false;
    }
  }

  private getOrUploadTexture(cacheKey: string, source: TexImageSource): WebGLTexture | null {
    if (!this.gl) return null;
    const gl = this.gl;
    const existing = this.sourceCache.get(cacheKey);
    if (existing) {
      // Refresh LRU order
      this.sourceCache.delete(cacheKey);
      this.sourceCache.set(cacheKey, existing);
      return existing;
    }

    if (this.sourceCache.size >= this.maxCacheSize) {
      const oldestKey = this.sourceCache.keys().next().value;
      if (oldestKey) {
        const oldTex = this.sourceCache.get(oldestKey);
        if (oldTex) gl.deleteTexture(oldTex);
        this.sourceCache.delete(oldestKey);
      }
    }

    const tex = gl.createTexture();
    if (!tex) return null;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    this.sourceCache.set(cacheKey, tex);
    return tex;
  }

  public invalidateCacheKey(cacheKeyPrefix: string): void {
    if (!this.gl) return;
    for (const [key, tex] of this.sourceCache.entries()) {
      if (key.startsWith(cacheKeyPrefix)) {
        this.gl.deleteTexture(tex);
        this.sourceCache.delete(key);
      }
    }
  }

  public clearAllSourceTextures(): void {
    if (this.gl) {
      for (const tex of this.sourceCache.values()) {
        this.gl.deleteTexture(tex);
      }
    }
    this.sourceCache.clear();
  }

  private drawWithTexture(
    srcTex: WebGLTexture,
    width: number,
    height: number,
    params: FilterParams,
    intensity: number,
    lut?: ImportedLut,
  ): void {
    const gl = this.gl!;
    const prog = this.program!;
    const canvas = this.canvas!;

    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }

    gl.viewport(0, 0, width, height);
    gl.useProgram(prog);
    gl.bindVertexArray(this.vao);

    // Source image -> unit 0
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, srcTex);
    gl.uniform1i(this.getU('uImage'), 0);

    // Curves -> unit 1 (only rebake & upload when curves reference changes)
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.curvesTex);
    if (this.lastCurvesRef !== params.curves) {
      const curveData = bakeCurvesTextureData(params.curves);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, curveData);
      this.lastCurvesRef = params.curves;
    }
    gl.uniform1i(this.getU('uCurves'), 1);

    // Optional 3D LUT -> unit 2
    gl.activeTexture(gl.TEXTURE2);
    if (lut) {
      let uploadSize = lut.size;
      if (this.activeLutId !== lut.id) {
        const needsDownsample = lut.size * lut.size > this.maxTextureSize;
        const prepared = needsDownsample
          ? this.downsampleLutStrip(lut, 33)
          : { size: lut.size, data: lut.data };
        uploadSize = prepared.size;
        if (!this.lutTex) this.lutTex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, this.lutTex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texImage2D(
          gl.TEXTURE_2D,
          0,
          gl.RGBA,
          prepared.size * prepared.size,
          prepared.size,
          0,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          prepared.data,
        );
        this.activeLutId = lut.id;
      } else {
        gl.bindTexture(gl.TEXTURE_2D, this.lutTex);
        if (lut.size * lut.size > this.maxTextureSize) uploadSize = 33;
      }
      gl.uniform1f(this.getU('uHasLut'), 1.0);
      gl.uniform1f(this.getU('uLutSize'), uploadSize);
    } else {
      gl.bindTexture(gl.TEXTURE_2D, this.defaultLutTex);
      gl.uniform1f(this.getU('uHasLut'), 0.0);
      gl.uniform1f(this.getU('uLutSize'), 2.0);
    }
    gl.uniform1i(this.getU('uLut'), 2);

    const set1f = (name: string, val: number) =>
      gl.uniform1f(this.getU(name), val);

    gl.uniform2f(this.getU('uResolution'), width, height);
    set1f('uIntensity', Math.max(0, Math.min(1, intensity / 100)));

    set1f('uExposure', params.exposure / 100);
    set1f('uContrast', params.contrast / 100);
    set1f('uHighlights', params.highlights / 100);
    set1f('uShadows', params.shadows / 100);
    set1f('uWhites', params.whites / 100);
    set1f('uBlacks', params.blacks / 100);
    set1f('uFade', params.fade / 100);

    set1f('uTemperature', params.temperature / 100);
    set1f('uTint', params.tint / 100);
    set1f('uVibrance', params.vibrance / 100);
    set1f('uSaturation', params.saturation / 100);
    set1f('uSkinTone', params.skinTone / 100);
    set1f('uBw', params.bw / 100);
    gl.uniform3fv(this.getU('uBwMix'), params.bwMix);

    set1f('uShadowHue', params.shadowHue);
    set1f('uShadowSat', params.shadowSat / 100);
    set1f('uHighlightHue', params.highlightHue);
    set1f('uHighlightSat', params.highlightSat / 100);
    set1f('uSplitBalance', params.splitBalance / 100);

    HSL_ORDER.forEach((k, i) => {
      this.hslBuf[i * 3] = params.hsl[k].hue / 100;
      this.hslBuf[i * 3 + 1] = params.hsl[k].sat / 100;
      this.hslBuf[i * 3 + 2] = params.hsl[k].lum / 100;
    });
    gl.uniform3fv(this.getU('uHsl'), this.hslBuf);

    set1f('uGrain', params.grain / 100);
    set1f('uGrainSize', params.grainSize / 100);
    set1f('uHalation', params.halation / 100);
    set1f('uVignette', params.vignette / 100);
    set1f('uVignetteFeather', params.vignetteFeather / 100);
    set1f('uSharpen', params.sharpen / 100);
    set1f('uClarity', params.clarity / 100);
    set1f('uChromatic', params.chromaticAberration / 100);
    set1f('uInvert', params.invert ? 1.0 : 0.0);

    if (params.colorMatrix && params.colorMatrix.length === 9) {
      set1f('uHasMatrix', 1.0);
      const m = params.colorMatrix;
      this.matBuf[0] = m[0]; this.matBuf[1] = m[3]; this.matBuf[2] = m[6];
      this.matBuf[3] = m[1]; this.matBuf[4] = m[4]; this.matBuf[5] = m[7];
      this.matBuf[6] = m[2]; this.matBuf[7] = m[5]; this.matBuf[8] = m[8];
      gl.uniformMatrix3fv(this.getU('uColorMatrix'), false, this.matBuf);
    } else {
      set1f('uHasMatrix', 0.0);
    }

    if (params.duotone && params.duotone.amount > 0) {
      set1f('uDuotoneAmount', params.duotone.amount);
      gl.uniform3fv(this.getU('uDuotoneShadow'), params.duotone.shadow);
      gl.uniform3fv(this.getU('uDuotoneHighlight'), params.duotone.highlight);
    } else {
      set1f('uDuotoneAmount', 0.0);
    }

    if (params.partialColor) {
      set1f('uHasPartialColor', 1.0);
      set1f('uPartialHue', params.partialColor.hue);
      set1f('uPartialRange', params.partialColor.range);
      set1f('uPartialSatBoost', params.partialColor.satBoost ?? 0.28);
    } else {
      set1f('uHasPartialColor', 0.0);
    }

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  public renderTo2DCanvas(
    cacheKey: string,
    source: HTMLCanvasElement,
    targetCanvas: HTMLCanvasElement,
    params: FilterParams,
    intensity: number,
    lut?: ImportedLut,
  ): void {
    const w = source.width;
    const h = source.height;
    if (targetCanvas.width !== w || targetCanvas.height !== h) {
      targetCanvas.width = w;
      targetCanvas.height = h;
    }

    if (this.ensureInit() && this.gl && this.canvas) {
      const tex = this.getOrUploadTexture(cacheKey, source);
      if (tex) {
        this.drawWithTexture(tex, w, h, params, intensity, lut);
        const ctx = targetCanvas.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, w, h);
          ctx.drawImage(this.canvas, 0, 0, w, h);
          return;
        }
      }
    }

    // Fallback Canvas2D if WebGL2 is unavailable
    const ctx = targetCanvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(source, 0, 0, w, h);
    }
  }

  public async renderFullResExport(
    blob: Blob,
    params: FilterParams,
    intensity: number,
    transform: TransformParams,
    format: 'image/jpeg' | 'image/webp' | 'image/png' | 'image/avif',
    quality: number,
    lut?: ImportedLut,
    maxResolution: 'original' | '4k' | '2k' = 'original',
  ): Promise<{ blob: Blob; width: number; height: number }> {
    const isIOS =
      typeof navigator !== 'undefined' &&
      (/iP(hone|ad|od)/.test(navigator.userAgent) ||
        (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

    // Ensure WebGL2 is initialized before reading maxTextureSize
    this.ensureInit();

    const decodeSource = async (
      resizeW?: number,
      resizeH?: number,
    ): Promise<{
      source: TexImageSource;
      width: number;
      height: number;
      cleanup: () => void;
    }> => {
      if (typeof createImageBitmap === 'function') {
        try {
          const opts: ImageBitmapOptions = { imageOrientation: 'from-image' };
          if (resizeW && resizeH) {
            opts.resizeWidth = resizeW;
            opts.resizeHeight = resizeH;
            opts.resizeQuality = 'high';
          }
          const bmp = await createImageBitmap(blob, opts);
          return {
            source: bmp,
            width: bmp.width,
            height: bmp.height,
            cleanup: () => bmp.close(),
          };
        } catch {
          // Fall back to HTMLImageElement
        }
      }
      const objectUrl = URL.createObjectURL(blob);
      try {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const el = new Image();
          el.onload = () => resolve(el);
          el.onerror = () => reject(new Error('Не удалось декодировать изображение'));
          el.src = objectUrl;
        });
        if (resizeW && resizeH && (img.naturalWidth > resizeW || img.naturalHeight > resizeH)) {
          const scaled = document.createElement('canvas');
          scaled.width = resizeW;
          scaled.height = resizeH;
          const sCtx = scaled.getContext('2d');
          if (sCtx) {
            sCtx.imageSmoothingEnabled = true;
            sCtx.imageSmoothingQuality = 'high';
            sCtx.drawImage(img, 0, 0, resizeW, resizeH);
            URL.revokeObjectURL(objectUrl);
            return {
              source: scaled,
              width: resizeW,
              height: resizeH,
              cleanup: () => {
                scaled.width = 0;
                scaled.height = 0;
              },
            };
          }
        }
        return {
          source: img,
          width: img.naturalWidth,
          height: img.naturalHeight,
          cleanup: () => URL.revokeObjectURL(objectUrl),
        };
      } catch (e) {
        URL.revokeObjectURL(objectUrl);
        throw e;
      }
    };

    const probe = await decodeSource();
    const srcW = probe.width;
    const srcH = probe.height;
    probe.cleanup();

    const maxEdgeBySetting =
      maxResolution === '2k'
        ? 2048
        : maxResolution === '4k'
          ? 4096
          : Math.min(this.maxTextureSize, 10000);

    // Cap iOS Safari original export safely to avoid Jetsam canvas memory kills
    const maxPixels = isIOS && maxResolution === 'original' ? 16_700_000 : Number.POSITIVE_INFINITY;
    const areaScale = srcW * srcH > maxPixels ? Math.sqrt(maxPixels / (srcW * srcH)) : 1;
    const edgeScale = Math.min(1, maxEdgeBySetting / Math.max(srcW, srcH));
    const targetMaxEdge = Math.max(
      1,
      Math.round(Math.max(srcW, srcH) * Math.min(edgeScale, areaScale)),
    );

    const encodeAtEdge = async (edgeLimit: number) => {
      const scale = Math.min(1, edgeLimit / Math.max(srcW, srcH));
      const w = Math.max(1, Math.round(srcW * scale));
      const h = Math.max(1, Math.round(srcH * scale));

      let decoded: Awaited<ReturnType<typeof decodeSource>> | null = null;
      let tempTex: WebGLTexture | null = null;
      let gradedCanvas: HTMLCanvasElement | null = null;
      let finalCanvas: HTMLCanvasElement | null = null;

      try {
        decoded =
          srcW > w || srcH > h ? await decodeSource(w, h) : await decodeSource();

        gradedCanvas = document.createElement('canvas');
        gradedCanvas.width = w;
        gradedCanvas.height = h;
        const gCtx = gradedCanvas.getContext('2d');
        if (!gCtx) throw new Error('Не удалось выделить память для рендера');

        if (this.ensureInit() && this.gl && this.canvas) {
          const gl = this.gl;
          tempTex = gl.createTexture();
          if (tempTex) {
            gl.bindTexture(gl.TEXTURE_2D, tempTex);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, decoded.source);
            this.drawWithTexture(tempTex, w, h, params, intensity, lut);
            gCtx.drawImage(this.canvas, 0, 0, w, h);

            // Immediately release GPU texture & oversized WebGL backing store before transform step
            gl.deleteTexture(tempTex);
            tempTex = null;
            this.canvas.width = 1;
            this.canvas.height = 1;
          } else {
            gCtx.drawImage(decoded.source as CanvasImageSource, 0, 0, w, h);
          }
        } else {
          gCtx.drawImage(decoded.source as CanvasImageSource, 0, 0, w, h);
        }

        // Release decoded source bitmap before allocating transform/border canvases
        decoded.cleanup();
        decoded = null;

        finalCanvas = compositeTransformAndText(gradedCanvas, transform);
        if (finalCanvas !== gradedCanvas) {
          gradedCanvas.width = 0;
          gradedCanvas.height = 0;
          gradedCanvas = null;
        }
        const outW = finalCanvas.width;
        const outH = finalCanvas.height;

        const targetCanvas = finalCanvas;
        const tryToBlob = (mime: string) =>
          new Promise<Blob | null>((resolve) => {
            try {
              targetCanvas.toBlob((b) => resolve(b), mime, quality);
            } catch {
              resolve(null);
            }
          });

        let outBlob = await tryToBlob(format);
        // Browsers return image/png for unsupported MIME types instead of null, so check blob.type
        if (format === 'image/avif' && (!outBlob || outBlob.type !== 'image/avif')) {
          outBlob = await tryToBlob('image/webp');
        }
        if (
          (format === 'image/webp' || format === 'image/avif') &&
          (!outBlob || outBlob.type !== 'image/webp')
        ) {
          outBlob = await tryToBlob('image/jpeg');
        }
        if (!outBlob) {
          outBlob = await tryToBlob('image/jpeg');
        }

        if (!outBlob) throw new Error('Ошибка кодирования изображения');
        return { blob: outBlob, width: outW, height: outH };
      } finally {
        if (tempTex && this.gl) {
          this.gl.deleteTexture(tempTex);
        }
        if (decoded) {
          decoded.cleanup();
        }
        if (gradedCanvas) {
          gradedCanvas.width = 0;
          gradedCanvas.height = 0;
        }
        if (finalCanvas) {
          finalCanvas.width = 0;
          finalCanvas.height = 0;
        }
      }
    };

    try {
      return await encodeAtEdge(targetMaxEdge);
    } catch (err) {
      // Progressive memory-safe fallback for constrained mobile RAM on high-MP photos
      if (targetMaxEdge > 4096) {
        try {
          return await encodeAtEdge(4096);
        } catch {
          return await encodeAtEdge(2048);
        }
      }
      if (targetMaxEdge > 2048) {
        return await encodeAtEdge(2048);
      }
      throw err;
    }
  }

  public computeHistogram(source: HTMLCanvasElement): {
    r: number[];
    g: number[];
    b: number[];
  } {
    const bins = 48;
    const r = new Array(bins).fill(0);
    const g = new Array(bins).fill(0);
    const b = new Array(bins).fill(0);

    const tiny = this.histCanvas ?? document.createElement('canvas');
    if (!this.histCanvas) {
      tiny.width = 64;
      tiny.height = 64;
      this.histCanvas = tiny;
    }
    const ctx = tiny.getContext('2d', { willReadFrequently: true });
    if (!ctx) return { r, g, b };
    ctx.clearRect(0, 0, 64, 64);
    ctx.drawImage(source, 0, 0, 64, 64);
    const data = ctx.getImageData(0, 0, 64, 64).data;
    const factor = bins / 256;
    for (let i = 0; i < data.length; i += 4) {
      r[Math.min(bins - 1, (data[i] * factor) | 0)]++;
      g[Math.min(bins - 1, (data[i + 1] * factor) | 0)]++;
      b[Math.min(bins - 1, (data[i + 2] * factor) | 0)]++;
    }
    const maxVal = Math.max(1, ...r, ...g, ...b);
    return {
      r: r.map((v) => v / maxVal),
      g: g.map((v) => v / maxVal),
      b: b.map((v) => v / maxVal),
    };
  }

  public getDiagnostics() {
    this.ensureInit();
    let rendererName = 'Canvas2D Fallback';
    if (this.gl) {
      const dbg = this.gl.getExtension('WEBGL_debug_renderer_info');
      rendererName = dbg
        ? String(this.gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL))
        : 'WebGL2 GPU';
    }
    return {
      renderer: rendererName,
      webgl2: this.isWebGLAvailable,
      maxTextureSize: this.maxTextureSize,
      cachedTextures: this.sourceCache.size,
    };
  }
}

export const webglRenderer = new MonoWebGLRenderer();
