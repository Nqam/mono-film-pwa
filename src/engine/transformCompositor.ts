import type { TextFontFamily, TransformParams } from '../types/filter';

export function resolveCanvasFontFamily(family: TextFontFamily): string {
  switch (family) {
    case 'serif':
      return 'Georgia, "Times New Roman", serif';
    case 'mono':
      return '"SF Mono", ui-monospace, Menlo, Consolas, monospace';
    case 'condensed':
      return '"Arial Narrow", "Impact", "SF Pro Display", sans-serif';
    case 'script':
      return '"Snell Roundhand", "Brush Script MT", cursive';
    case 'sans':
      return '"Helvetica Neue", Arial, sans-serif';
    default:
      return '-apple-system, BlinkMacSystemFont, "SF Pro Display", sans-serif';
  }
}

/**
 * Returns the normalized (0..1) inner photo rect inside a bordered canvas box.
 * When border is disabled, returns the full rect { left: 0, top: 0, width: 1, height: 1 }.
 */
export function computeBorderPhotoRect(
  cropW: number,
  cropH: number,
  border: TransformParams['border'],
): { left: number; top: number; width: number; height: number } {
  if (!border.enabled || border.size <= 0 || cropW <= 0 || cropH <= 0) {
    return { left: 0, top: 0, width: 1, height: 1 };
  }
  const padRatio = border.size / 100;
  const minSide = Math.min(cropW, cropH);
  const pad = Math.round(minSide * padRatio);

  let outW = cropW + pad * 2;
  let outH = cropH + pad * 2;

  if (border.mode === 'fit-1:1') {
    const side = Math.max(outW, outH);
    outW = side;
    outH = side;
  } else if (border.mode === 'fit-4:5') {
    const targetRatio = 4 / 5;
    if (outW / outH > targetRatio) {
      outH = Math.round(outW / targetRatio);
    } else {
      outW = Math.round(outH * targetRatio);
    }
  }

  const dx = Math.round((outW - cropW) / 2);
  const dy = Math.round((outH - cropH) / 2);
  return {
    left: dx / outW,
    top: dy / outH,
    width: cropW / outW,
    height: cropH / outH,
  };
}

/**
 * Returns true if transform is a complete no-op (no rotate, straighten, flip, crop, border, or text).
 */
export function isIdentityTransform(transform: TransformParams): boolean {
  const c = transform.crop;
  return (
    transform.rotate90 === 0 &&
    transform.straighten === 0 &&
    !transform.flipH &&
    !transform.flipV &&
    c.x <= 0.0005 &&
    c.y <= 0.0005 &&
    c.w >= 0.9995 &&
    c.h >= 0.9995 &&
    (!transform.border.enabled || transform.border.size <= 0) &&
    transform.textLayers.length === 0
  );
}

/**
 * Applies 90-degree rotation, straighten angle (with auto-zoom), flip H/V,
 * normalized crop, passepartout/border, and proportional text layers.
 */
export function compositeTransformAndText(
  sourceCanvas: HTMLCanvasElement,
  transform: TransformParams,
): HTMLCanvasElement {
  const sw = sourceCanvas.width;
  const sh = sourceCanvas.height;

  // 1. Rotate90 + Straighten + Flip (skip allocation when identity)
  const needsRotateOrFlip =
    transform.rotate90 !== 0 ||
    Math.abs(transform.straighten) > 0.001 ||
    transform.flipH ||
    transform.flipV;

  const swapDims = transform.rotate90 === 90 || transform.rotate90 === 270;
  const rw = swapDims ? sh : sw;
  const rh = swapDims ? sw : sh;

  let working: HTMLCanvasElement = sourceCanvas;
  let rotCanvas: HTMLCanvasElement | null = null;

  if (needsRotateOrFlip) {
    rotCanvas = document.createElement('canvas');
    rotCanvas.width = rw;
    rotCanvas.height = rh;
    const rCtx = rotCanvas.getContext('2d');
    if (!rCtx) {
      rotCanvas.width = 0;
      rotCanvas.height = 0;
      throw new Error('Не удалось выделить память для поворота изображения');
    }
    rCtx.save();
    rCtx.translate(rw / 2, rh / 2);

    const rad = ((transform.rotate90 + transform.straighten) * Math.PI) / 180;
    // Auto-scale so straighten angle never leaves black corners
    const sRad = (Math.abs(transform.straighten) * Math.PI) / 180;
    const autoZoom =
      sRad > 0.001 ? Math.cos(sRad) + Math.sin(sRad) * Math.max(rw / rh, rh / rw) : 1;

    // Rotate before flipping so flipH/flipV never inverts rotation/straighten direction
    rCtx.rotate(rad);
    rCtx.scale(
      autoZoom * (transform.flipH ? -1 : 1),
      autoZoom * (transform.flipV ? -1 : 1),
    );
    rCtx.drawImage(sourceCanvas, -sw / 2, -sh / 2, sw, sh);
    rCtx.restore();
    working = rotCanvas;
  }

  // 2. Normalized Crop (skip allocation when full frame)
  const cx = Math.max(0, Math.min(1, transform.crop.x));
  const cy = Math.max(0, Math.min(1, transform.crop.y));
  const cw = Math.max(0.05, Math.min(1 - cx, transform.crop.w));
  const ch = Math.max(0.05, Math.min(1 - cy, transform.crop.h));
  const isFullCrop = cx <= 0.0005 && cy <= 0.0005 && cw >= 0.9995 && ch >= 0.9995;

  const cropPxX = Math.round(cx * rw);
  const cropPxY = Math.round(cy * rh);
  const cropPxW = isFullCrop ? rw : Math.max(1, Math.round(cw * rw));
  const cropPxH = isFullCrop ? rh : Math.max(1, Math.round(ch * rh));

  let croppedCanvas: HTMLCanvasElement | null = null;
  if (!isFullCrop) {
    croppedCanvas = document.createElement('canvas');
    croppedCanvas.width = cropPxW;
    croppedCanvas.height = cropPxH;
    const cCtx = croppedCanvas.getContext('2d');
    if (!cCtx) {
      croppedCanvas.width = 0;
      croppedCanvas.height = 0;
      if (rotCanvas) {
        rotCanvas.width = 0;
        rotCanvas.height = 0;
      }
      throw new Error('Не удалось выделить память для обрезки изображения');
    }
    cCtx.drawImage(working, cropPxX, cropPxY, cropPxW, cropPxH, 0, 0, cropPxW, cropPxH);

    if (rotCanvas) {
      rotCanvas.width = 0;
      rotCanvas.height = 0;
      rotCanvas = null;
    }
    working = croppedCanvas;
  }

  // 3. Optional Border / Passepartout
  let finalCanvas = working;
  if (transform.border.enabled && transform.border.size > 0) {
    const padRatio = transform.border.size / 100;
    const minSide = Math.min(cropPxW, cropPxH);
    const pad = Math.round(minSide * padRatio);

    let outW = cropPxW + pad * 2;
    let outH = cropPxH + pad * 2;

    if (transform.border.mode === 'fit-1:1') {
      const side = Math.max(outW, outH);
      outW = side;
      outH = side;
    } else if (transform.border.mode === 'fit-4:5') {
      const targetRatio = 4 / 5;
      if (outW / outH > targetRatio) {
        outH = Math.round(outW / targetRatio);
      } else {
        outW = Math.round(outH * targetRatio);
      }
    }

    const bordered = document.createElement('canvas');
    bordered.width = outW;
    bordered.height = outH;
    const bCtx = bordered.getContext('2d');
    if (!bCtx) {
      bordered.width = 0;
      bordered.height = 0;
      if (working !== sourceCanvas) {
        working.width = 0;
        working.height = 0;
      }
      throw new Error('Не удалось выделить память для рамки изображения');
    }
    bCtx.fillStyle = transform.border.color || '#ffffff';
    bCtx.fillRect(0, 0, outW, outH);
    const dx = Math.round((outW - cropPxW) / 2);
    const dy = Math.round((outH - cropPxH) / 2);
    bCtx.drawImage(working, dx, dy);

    if (working !== sourceCanvas) {
      working.width = 0;
      working.height = 0;
    }
    finalCanvas = bordered;
  }

  // 4. Text Layers (scaled proportionally to short edge so preview == 4K export)
  if (transform.textLayers.length > 0) {
    // Avoid mutating sourceCanvas directly if no intermediate canvas was allocated
    if (finalCanvas === sourceCanvas) {
      const copy = document.createElement('canvas');
      copy.width = sourceCanvas.width;
      copy.height = sourceCanvas.height;
      const copyCtx = copy.getContext('2d');
      if (!copyCtx) {
        copy.width = 0;
        copy.height = 0;
        throw new Error('Не удалось выделить память для текстового слоя');
      }
      copyCtx.drawImage(sourceCanvas, 0, 0);
      finalCanvas = copy;
    }

    const ctx = finalCanvas.getContext('2d');
    if (ctx) {
      const shortEdge = Math.min(finalCanvas.width, finalCanvas.height);

      for (const layer of transform.textLayers) {
        if (!layer.text.trim()) continue;
        const pxSize = Math.max(1, Math.round((layer.fontSize / 360) * shortEdge));
      ctx.save();
      ctx.globalAlpha = Math.max(0.05, Math.min(1, layer.opacity));
      ctx.font = `600 ${pxSize}px ${resolveCanvasFontFamily(layer.fontFamily)}`;
      ctx.textAlign = layer.align;
      ctx.textBaseline = 'middle';

      const x = layer.x * finalCanvas.width;
      const y = layer.y * finalCanvas.height;

      // Emulate letter-spacing cleanly
      const chars = [...layer.text];
      const spacingPx = (layer.letterSpacing / 360) * shortEdge;
      const charWidths = chars.map((ch) => ctx.measureText(ch).width);
      const totalWidth =
        charWidths.reduce((a, b) => a + b, 0) + Math.max(0, chars.length - 1) * spacingPx;

      let startX = x;
      if (layer.align === 'center') startX = x - totalWidth / 2;
      else if (layer.align === 'right') startX = x - totalWidth;

      if (layer.bgPill) {
        const padX = pxSize * 0.55;
        const padY = pxSize * 0.35;
        ctx.fillStyle =
          layer.color.toLowerCase() === '#000000'
            ? 'rgba(255,255,255,0.78)'
            : 'rgba(0,0,0,0.62)';
        ctx.beginPath();
        ctx.roundRect(
          startX - padX,
          y - pxSize / 2 - padY,
          totalWidth + padX * 2,
          pxSize + padY * 2,
          pxSize * 0.3,
        );
        ctx.fill();
      }

      ctx.fillStyle = layer.color || '#ffffff';
      ctx.textAlign = 'left';
      let cursorX = startX;
      for (let i = 0; i < chars.length; i++) {
        ctx.fillText(chars[i], cursorX, y);
        cursorX += charWidths[i] + spacingPx;
      }
      ctx.restore();
      }
    }
  }

  return finalCanvas;
}
