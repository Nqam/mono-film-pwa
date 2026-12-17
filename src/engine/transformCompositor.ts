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
 * Applies 90-degree rotation, straighten angle (with auto-zoom), flip H/V,
 * normalized crop, passepartout/border, and proportional text layers.
 */
export function compositeTransformAndText(
  sourceCanvas: HTMLCanvasElement,
  transform: TransformParams,
): HTMLCanvasElement {
  const sw = sourceCanvas.width;
  const sh = sourceCanvas.height;

  // 1. Rotate90 + Flip + Straighten into intermediate canvas
  const swapDims = transform.rotate90 === 90 || transform.rotate90 === 270;
  const rw = swapDims ? sh : sw;
  const rh = swapDims ? sw : sh;

  const rotCanvas = document.createElement('canvas');
  rotCanvas.width = rw;
  rotCanvas.height = rh;
  const rCtx = rotCanvas.getContext('2d')!;
  rCtx.save();
  rCtx.translate(rw / 2, rh / 2);
  rCtx.scale(transform.flipH ? -1 : 1, transform.flipV ? -1 : 1);

  const rad = ((transform.rotate90 + transform.straighten) * Math.PI) / 180;
  // Auto-scale so straighten angle never leaves black corners
  const sRad = (Math.abs(transform.straighten) * Math.PI) / 180;
  const autoZoom =
    sRad > 0.001 ? Math.cos(sRad) + Math.sin(sRad) * Math.max(rw / rh, rh / rw) : 1;

  rCtx.rotate(rad);
  rCtx.scale(autoZoom, autoZoom);
  rCtx.drawImage(sourceCanvas, -sw / 2, -sh / 2, sw, sh);
  rCtx.restore();

  // 2. Normalized Crop
  const cx = Math.max(0, Math.min(1, transform.crop.x));
  const cy = Math.max(0, Math.min(1, transform.crop.y));
  const cw = Math.max(0.05, Math.min(1 - cx, transform.crop.w));
  const ch = Math.max(0.05, Math.min(1 - cy, transform.crop.h));

  const cropPxX = Math.round(cx * rw);
  const cropPxY = Math.round(cy * rh);
  const cropPxW = Math.max(1, Math.round(cw * rw));
  const cropPxH = Math.max(1, Math.round(ch * rh));

  const croppedCanvas = document.createElement('canvas');
  croppedCanvas.width = cropPxW;
  croppedCanvas.height = cropPxH;
  croppedCanvas
    .getContext('2d')!
    .drawImage(rotCanvas, cropPxX, cropPxY, cropPxW, cropPxH, 0, 0, cropPxW, cropPxH);

  rotCanvas.width = 1;
  rotCanvas.height = 1;

  // 3. Optional Border / Passepartout
  let finalCanvas = croppedCanvas;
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
    const bCtx = bordered.getContext('2d')!;
    bCtx.fillStyle = transform.border.color || '#ffffff';
    bCtx.fillRect(0, 0, outW, outH);
    const dx = Math.round((outW - cropPxW) / 2);
    const dy = Math.round((outH - cropPxH) / 2);
    bCtx.drawImage(croppedCanvas, dx, dy);

    croppedCanvas.width = 1;
    croppedCanvas.height = 1;
    finalCanvas = bordered;
  }

  // 4. Text Layers (scaled proportionally to short edge so preview == 4K export)
  if (transform.textLayers.length > 0) {
    const ctx = finalCanvas.getContext('2d')!;
    const shortEdge = Math.min(finalCanvas.width, finalCanvas.height);

    for (const layer of transform.textLayers) {
      if (!layer.text.trim()) continue;
      const pxSize = Math.max(10, Math.round((layer.fontSize / 360) * shortEdge));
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

  return finalCanvas;
}
