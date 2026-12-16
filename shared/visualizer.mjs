export function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

function numberOr(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

export function roundedRect(ctx, x, y, width, height, radius) {
  const r = Math.max(0, Math.min(radius, width / 2, height / 2));
  ctx.beginPath();
  if (r <= 0.01) {
    ctx.rect(x, y, width, height);
  } else {
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + width, y, x + width, y + height, r);
    ctx.arcTo(x + width, y + height, x, y + height, r);
    ctx.arcTo(x, y + height, x, y, r);
    ctx.arcTo(x, y, x + width, y, r);
    ctx.closePath();
  }
}

function hexToRgb(hex) {
  const value = String(hex || '#ffffff').replace('#', '');
  if (value.length !== 6) {
    return { r: 255, g: 255, b: 255 };
  }
  return {
    r: parseInt(value.slice(0, 2), 16),
    g: parseInt(value.slice(2, 4), 16),
    b: parseInt(value.slice(4, 6), 16)
  };
}

function mixColor(first, second, amount) {
  const a = hexToRgb(first);
  const b = hexToRgb(second);
  const t = clamp(amount, 0, 1);
  return `rgb(${Math.round(a.r + (b.r - a.r) * t)}, ${Math.round(
    a.g + (b.g - a.g) * t
  )}, ${Math.round(a.b + (b.b - a.b) * t)})`;
}

export function computeLayout(width, height, barCount, params) {
  const designScale = height / 1080;
  const count = Math.max(1, Math.round(barCount));
  let spectrumWidth;

  if (params.layoutMode === 'expand') {
    const desiredSlot = clamp(Number(params.slotWidthPx) || 8, 2, 24) * designScale;
    spectrumWidth = Math.min(count * desiredSlot, width * 0.94);
  } else {
    const widthScale = clamp(Number(params.widthScale) || 0.9, 0.05, 1);
    spectrumWidth = width * widthScale;
  }

  const slot = spectrumWidth / count;
  const free = Math.max(0, width - spectrumWidth);
  // horizontalMargin is a share of the free gap, i.e. 0.08 means "8% of the
  // empty space, measured in from the aligned edge". It used to be measured
  // against the canvas, which is not the same thing once the block is wide:
  // for the default 90% width the inset (102.4px) exceeded half the gap
  // (64px), so 左 landed right of 中 and 右 landed left of it — the two
  // buttons moved the block to the opposite side. Capping at 45% of the gap
  // keeps 左 < 中 < 右 distinct for every preset and width.
  const horizontalMargin =
    free * clamp(numberOr(params.horizontalMargin, 0.08), 0, 0.45);
  let marginX;
  if (params.horizontalAlign === 'left') {
    marginX = horizontalMargin;
  } else if (params.horizontalAlign === 'right') {
    marginX = free - horizontalMargin;
  } else {
    marginX = free / 2;
  }
  marginX = clamp(marginX, 0, free);

  const fixedBarWidth = params.fixedBarWidth === true;
  const barWidth = fixedBarWidth
    ? Math.max(
        1,
        Math.min(
          slot * 0.92,
          clamp(Number(params.fixedBarWidthPx) || 2.5, 0.5, 12) * designScale
        )
      )
    : Math.max(1, Math.min(slot, slot * clamp(Number(params.barWidth) || 0.65, 0.05, 1)));

  return {
    designScale,
    spectrumWidth,
    slot,
    barWidth,
    gap: slot - barWidth,
    marginX,
    horizontalMargin
  };
}

function gradientStyle(params, width, height, x, y, w, h) {
  if (params.colorMode !== 'gradient') {
    return params.color1;
  }
  const angle = ((Number(params.gradientAngle) || 0) * Math.PI) / 180;
  const axisX = Math.cos(angle);
  const axisY = Math.sin(angle);
  const axisLength = Math.abs(width * axisX) + Math.abs(height * axisY);
  const startX = width / 2 - (axisX * axisLength) / 2;
  const startY = height / 2 - (axisY * axisLength) / 2;
  const axisDenominator =
    (axisX * axisLength) * (axisX * axisLength) +
      (axisY * axisLength) * (axisY * axisLength) || 1;
  const centerX = x + w / 2;
  const centerY = y + h / 2;
  const amount =
    ((centerX - startX) * (axisX * axisLength) +
      (centerY - startY) * (axisY * axisLength)) /
    axisDenominator;
  return mixColor(params.color1, params.color2, amount);
}

function smoothValues(values, strength) {
  if (strength <= 0.001 || values.length < 2) {
    return values;
  }
  const output = new Float32Array(values.length);
  for (let i = 0; i < values.length; i++) {
    const left = values[i > 0 ? i - 1 : i];
    const right = values[i < values.length - 1 ? i + 1 : i];
    output[i] = values[i] * (1 - strength) + (left + right) * 0.5 * strength;
  }
  return output;
}

function drawBaseline(ctx, width, height, params, layout, baselineY, opacity) {
  if (!params.showBaseline) {
    return;
  }
  const dash = Math.max(1, 2.5 * layout.designScale);
  const gap = Math.max(1.5, 3.5 * layout.designScale);
  const lineHeight = Math.max(1, 1.1 * layout.designScale);
  const extension = width * clamp(Number(params.baselineExtension) || 0, 0, 0.35);
  ctx.globalAlpha = opacity * 0.38;
  ctx.fillStyle = params.color1;
  const endX = Math.min(width, layout.marginX + layout.spectrumWidth + extension);
  for (let x = layout.marginX; x < endX; x += dash + gap) {
    ctx.fillRect(x, baselineY - lineHeight / 2, Math.min(dash, endX - x), lineHeight);
  }
}

/**
 * Beta 7 鼓点缩放：返回按帧算好的缩放倍率。ampEnabled=false 或数值异常
 * 时返回 1 —— 变换退化为恒等，渲染与旧版逐位一致。
 * 锚点：'bottom' = height × (1 − verticalPosition)（shape A 底线），
 * 'center' = height × verticalPosition；波形/shape B 自动取中心。
 * 锚点 X 一律取画面水平中心，水平对齐不参与缩放锚定。
 */
function ampScaleTransform(params, width, height) {
  if (!params || params.ampEnabled !== true) {
    return null;
  }
  const scale = Number(params.ampScale);
  if (!Number.isFinite(scale) || scale === 1) {
    return null;
  }
  const symmetric =
    params.visualMode === 'waveform' || (params.shape !== undefined ? params.shape !== 'A' : false);
  const anchor = symmetric ? 'center' : params.ampAnchor === 'center' ? 'center' : 'bottom';
  const position = clamp(
    Number.isFinite(Number(params.verticalPosition))
      ? Number(params.verticalPosition)
      : symmetric ? 0.5 : 0.12,
    0,
    1
  );
  const anchorX = width / 2;
  const anchorY = anchor === 'bottom' ? height * (1 - position) : height * position;
  return { scale, anchorX, anchorY, inside: params.ampScaleBaseline === true };
}

function applyAmpScale(ctx, transform) {
  if (!transform) return false;
  ctx.translate(transform.anchorX, transform.anchorY);
  ctx.scale(transform.scale, transform.scale);
  ctx.translate(-transform.anchorX, -transform.anchorY);
  return true;
}

export function drawSpectrum(ctx, width, height, bars, frameIndex, barCount, params) {
  ctx.clearRect(0, 0, width, height);
  if (!bars || !barCount || width <= 0 || height <= 0) {
    return;
  }

  const totalFrames = Math.max(1, Math.floor(bars.length / barCount));
  const frame = Math.max(0, Math.min(totalFrames - 1, Math.round(frameIndex)));
  const frameOffset = frame * barCount;
  const layout = computeLayout(width, height, barCount, params);
  const { designScale } = layout;
  const minHeight = height * clamp(Number(params.minHeight) || 0, 0, 0.5);
  const baseRadius = clamp(Number(params.cornerRadius) || 0, 0, 240) * designScale;
  const shape = params.shape === 'B' ? 'B' : 'A';
  const verticalPosition = clamp(
    numberOr(params.verticalPosition, shape === 'A' ? 0.12 : 0.5),
    shape === 'A' ? 0 : 0.01,
    shape === 'A' ? 0.94 : 0.99
  );
  const availableHeight =
    shape === 'A'
      ? height * (1 - verticalPosition)
      : 2 * Math.min(height * verticalPosition, height * (1 - verticalPosition));
  const maxHeight = Math.min(
    availableHeight,
    params.heightLimit === false
      ? availableHeight
      : height * clamp(Number(params.maxHeight) || 0.8, 0.01, 1)
  );
  const opacity = clamp(Number(params.opacity) || 1, 0, 1);

  const values = new Float32Array(barCount);
  for (let i = 0; i < barCount; i++) {
    values[i] = clamp(bars[frameOffset + i], 0, 1);
  }

  const amp = ampScaleTransform(params, width, height);
  // ampScaleBaseline=true 时基线画在缩放变换内；false（默认）时基线
  // 不随图形缩放，在 restore 后按原坐标绘制。
  const baselineInsideScale = Boolean(amp) && params.showBaseline && params.ampScaleBaseline === true;

  ctx.save();
  ctx.globalAlpha = opacity;
  // 鼓点缩放：变换在 save 区间内、画柱前应用。amp 关闭或 scale=1 时
  // applyAmpScale 不执行任何操作，路径与旧版逐位一致。
  applyAmpScale(ctx, amp);

  for (let i = 0; i < barCount; i++) {
    const value = values[i];
    if (value < 0.0025) {
      continue;
    }
    const barHeight = Math.max(1, minHeight + value * (maxHeight - minHeight));
    const x = layout.marginX + i * layout.slot + layout.gap / 2;
    let y;
    if (shape === 'A') {
      const bottom = height * (1 - verticalPosition);
      y = bottom - barHeight;
    } else {
      const center = height * verticalPosition;
      y = center - barHeight / 2;
    }

    ctx.fillStyle = gradientStyle(params, width, height, x, y, layout.barWidth, barHeight);
    const radius = Math.min(baseRadius, layout.barWidth / 2, barHeight / 2);
    roundedRect(ctx, x, y, layout.barWidth, barHeight, radius);
    ctx.fill();
  }

  if (baselineInsideScale) {
    const baselineY =
      shape === 'A'
        ? height * (1 - verticalPosition)
        : height * verticalPosition;
    drawBaseline(ctx, width, height, params, layout, baselineY, opacity);
  }

  ctx.restore();

  if (params.showBaseline && !baselineInsideScale) {
    const baselineY =
      shape === 'A'
        ? height * (1 - verticalPosition)
        : height * verticalPosition;
    drawBaseline(ctx, width, height, params, layout, baselineY, opacity);
  }
}

export function drawWaveform(
  ctx,
  width,
  height,
  envelope,
  envelopeRate,
  time,
  params,
  pointCount
) {
  ctx.clearRect(0, 0, width, height);
  if (!envelope || !envelopeRate || width <= 0 || height <= 0) {
    return;
  }

  const count = Math.max(1, Math.round(pointCount || params.barCount || 128));
  const layout = computeLayout(width, height, count, params);
  const center = height * clamp(numberOr(params.verticalPosition, 0.5), 0.01, 0.99);
  const availableHeight = 2 * Math.min(center, height - center);
  const maxHeight = Math.min(
    availableHeight,
    params.heightLimit === false
      ? availableHeight
      : height * clamp(Number(params.maxHeight) || 0.05, 0.01, 1)
  );
  const windowSeconds = clamp(Number(params.waveformWindow) || 2.4, 0.5, 8);
  const start = time - windowSeconds / 2;
  const sensitivity = clamp(Number(params.sensitivity) || 1, 0.05, 5);
  const transition = clamp(Number(params.barTransition) || 0, 0, 0.95);
  const envLength = envelope.length;
  const rate = clamp(Number(envelopeRate) || 200, 20, 1000);
  const raw = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    const from = start + (i / count) * windowSeconds;
    const to = start + ((i + 1) / count) * windowSeconds;
    let first = Math.floor(from * rate);
    let last = Math.ceil(to * rate);
    if (last <= 0 || first >= envLength) {
      raw[i] = 0;
      continue;
    }
    first = clamp(first, 0, envLength - 1);
    last = clamp(last, first + 1, envLength);
    let peak = 0;
    for (let k = first; k < last; k++) {
      if (envelope[k] > peak) {
        peak = envelope[k];
      }
    }
    raw[i] = clamp(peak * sensitivity, 0, 1);
  }

  const values = smoothValues(raw, transition);
  const opacity = clamp(Number(params.opacity) || 1, 0, 1);
  const baseRadius = clamp(Number(params.cornerRadius) || 0, 0, 240) * layout.designScale;
  // 波形模式锚点固定为中心（ampScaleTransform 内部对 waveform 强制 center）。
  const amp = ampScaleTransform(params, width, height);
  const baselineInsideScale = Boolean(amp) && params.showBaseline && params.ampScaleBaseline === true;

  ctx.save();
  ctx.globalAlpha = opacity;
  applyAmpScale(ctx, amp);

  for (let i = 0; i < count; i++) {
    const value = values[i];
    if (value < 0.0025) {
      continue;
    }
    const barHeight = Math.max(1, value * maxHeight);
    const x = layout.marginX + i * layout.slot + layout.gap / 2;
    const y = center - barHeight / 2;
    ctx.fillStyle = gradientStyle(params, width, height, x, y, layout.barWidth, barHeight);
    const radius = Math.min(baseRadius, layout.barWidth / 2, barHeight / 2);
    roundedRect(ctx, x, y, layout.barWidth, barHeight, radius);
    ctx.fill();
  }

  if (baselineInsideScale) {
    drawBaseline(ctx, width, height, params, layout, center, opacity);
  }

  ctx.restore();

  if (params.showBaseline && !baselineInsideScale) {
    drawBaseline(ctx, width, height, params, layout, center, opacity);
  }
}
