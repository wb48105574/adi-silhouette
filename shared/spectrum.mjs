export const MIN_FREQ = 20;
export const MAX_FREQ = 20000;

export function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

export function mapBars(spectrogram, frameCount, binCount, params) {
  const barCount = Math.max(1, Math.round(Number(params.barCount) || 64));
  const low = clamp(Number(params.freqLow) || 40, MIN_FREQ, MAX_FREQ - 1);
  const high = clamp(Number(params.freqHigh) || 16000, low + 1, MAX_FREQ);
  const attackMs = clamp(Number(params.attackMs) || 15, 1, 500);
  const releaseMs = clamp(Number(params.releaseMs) || 220, 5, 2000);
  const attackAlpha = 1 - Math.exp(-1000 / (attackMs * 60));
  const releaseAlpha = 1 - Math.exp(-1000 / (releaseMs * 60));
  const sensitivity = clamp(Number(params.sensitivity) || 1, 0.05, 5);
  const barTransition = clamp(Number(params.barTransition) || 0, 0, 0.95);
  const highFrequencyGain = clamp(Number(params.highFrequencyGain) || 0, 0, 1.5);
  const frequencyScale = params.frequencyScale === 'linear' ? 'linear' : 'log';
  const responseTilt = clamp(
    Number.isFinite(Number(params.responseTilt)) ? Number(params.responseTilt) : 0,
    -12,
    12
  );
  const responseGamma = clamp(
    Number.isFinite(Number(params.responseGamma)) ? Number(params.responseGamma) : 1,
    0.35,
    3
  );
  const responseGate = clamp(
    Number.isFinite(Number(params.responseGate)) ? Number(params.responseGate) : 0,
    0,
    0.6
  );

  const edges = new Int32Array(barCount + 1);
  for (let i = 0; i <= barCount; i++) {
    const position = i / barCount;
    const frequency =
      frequencyScale === 'linear'
        ? low + (high - low) * position
        : low * Math.pow(high / low, position);
    const raw = (Math.log(frequency / MIN_FREQ) / Math.log(MAX_FREQ / MIN_FREQ)) * binCount;
    edges[i] = clamp(Math.round(raw), 0, binCount);
  }
  for (let i = 1; i <= barCount; i++) {
    if (edges[i] <= edges[i - 1]) {
      edges[i] = Math.min(binCount, edges[i - 1] + 1);
    }
  }

  const output = new Float32Array(frameCount * barCount);
  const previous = new Float32Array(barCount);
  const raw = new Float32Array(barCount);
  const spatial = new Float32Array(barCount);
  const bandGain = new Float32Array(barCount);
  const midFrequency = Math.sqrt(low * high);

  for (let bar = 0; bar < barCount; bar++) {
    const position = barCount > 1 ? bar / (barCount - 1) : 0;
    const centerPosition = barCount > 0 ? (bar + 0.5) / barCount : 0;
    const centerFrequency =
      frequencyScale === 'linear'
        ? low + (high - low) * centerPosition
        : low * Math.pow(high / low, centerPosition);
    const tiltGain = Math.pow(
      10,
      (responseTilt * Math.log2(centerFrequency / midFrequency)) / 20
    );
    bandGain[bar] =
      (1 + highFrequencyGain * Math.pow(position, 1.5) * 1.5) * tiltGain;
  }

  for (let frame = 0; frame < frameCount; frame++) {
    const frameOffset = frame * binCount;
    const outOffset = frame * barCount;
    for (let bar = 0; bar < barCount; bar++) {
      const start = edges[bar];
      const end = edges[bar + 1];
      let sum = 0;
      let count = 0;
      for (let bin = start; bin < end; bin++) {
        sum += spectrogram[frameOffset + bin];
        count++;
      }

      const average = count > 0 ? sum / count : 0;
      let value = clamp(average * sensitivity * bandGain[bar], 0, 1);
      if (responseGate > 0) {
        value = clamp((value - responseGate) / (1 - responseGate), 0, 1);
      }
      if (responseGamma !== 1) {
        value = Math.pow(value, responseGamma);
      }
      raw[bar] = value;
    }

    if (barTransition > 0.001) {
      for (let bar = 0; bar < barCount; bar++) {
        const left = raw[bar > 0 ? bar - 1 : bar];
        const right = raw[bar < barCount - 1 ? bar + 1 : bar];
        spatial[bar] =
          raw[bar] * (1 - barTransition) +
          (left + right) * 0.5 * barTransition;
      }
    } else {
      spatial.set(raw);
    }

    for (let bar = 0; bar < barCount; bar++) {
      const target = spatial[bar];
      const alpha = target >= previous[bar] ? attackAlpha : releaseAlpha;
      const value = previous[bar] + (target - previous[bar]) * alpha;
      previous[bar] = value;
      output[outOffset + bar] = value;
    }
  }

  return output;
}

/* ------------------------------------------------------------------ */
/* Beta 7: 音频振幅 / 鼓点缩放（audio amplitude scale）                  */
/*                                                                     */
/* 独立于柱级包络的第二条信号链：从同一份 60fps spectrogram 缓存采样      */
/* 低频（鼓点）或全频能量，经灵敏度 → 阈值 → attack/release 平滑得到      */
/* 每帧驱动 d ∈ 0..1，再由绘制层映射成缩放倍率。全部纯函数、确定性，      */
/* 预览与导出共用同一份 ampEnv 查表，保证逐帧一致。                      */
/* ------------------------------------------------------------------ */

/**
 * 纯函数：从 spectrogram 计算整轨振幅驱动缓存。
 * bin 中心频率与 analyzer-worker 一致：f(bin) = MIN_FREQ × (MAX_FREQ/MIN_FREQ)^((bin + 0.5) / binCount)。
 * 返回 Float32Array(frameCount)，每帧一个驱动 d ∈ 0..1。
 */
export function computeAmpEnvelope(spectrogram, frameCount, binCount, params, analysisFps) {
  const frames = Math.max(0, Math.round(Number(frameCount) || 0));
  const bins = Math.max(1, Math.round(Number(binCount) || 512));
  const fps = Number(analysisFps) > 0 ? Number(analysisFps) : 60;
  const env = new Float32Array(frames);
  if (!spectrogram || frames === 0) {
    return env;
  }

  const source = params && params.ampSource === 'full' ? 'full' : 'low';
  const cutoff = clamp(Number(params && params.ampLowCutoff) || 160, 40, 400);
  const sensitivity = clamp(Number(params && params.ampSensitivity) || 1, 0.1, 5);
  const threshold = clamp(
    Number.isFinite(Number(params && params.ampThreshold)) ? Number(params.ampThreshold) : 0,
    0,
    0.6
  );
  const attackMs = clamp(Number(params && params.ampAttackMs) || 20, 1, 200);
  const releaseMs = clamp(Number(params && params.ampReleaseMs) || 300, 20, 1500);
  // 与 mapBars 同一指数一阶模型，但 α 按实际 analysisFps 计算（mapBars 硬编码 60fps）。
  const attackAlpha = 1 - Math.exp(-1000 / (attackMs * fps));
  const releaseAlpha = 1 - Math.exp(-1000 / (releaseMs * fps));

  // 频段采样范围：low 只取中心频率 ≤ cutoff 的 bin（鼓点/底鼓能量），full 取全部。
  let firstBin = 0;
  let lastBin = bins;
  if (source === 'low') {
    const ratio = MAX_FREQ / MIN_FREQ;
    lastBin = 0;
    for (let bin = 0; bin < bins; bin++) {
      const center = MIN_FREQ * Math.pow(ratio, (bin + 0.5) / bins);
      if (center <= cutoff) {
        lastBin = bin + 1;
      } else {
        break;
      }
    }
    if (lastBin === 0) {
      lastBin = 1;
    }
  }

  let previous = 0;
  for (let frame = 0; frame < frames; frame++) {
    const offset = frame * bins;
    let sum = 0;
    let count = 0;
    for (let bin = firstBin; bin < lastBin; bin++) {
      sum += spectrogram[offset + bin];
      count++;
    }
    let value = count > 0 ? sum / count : 0;
    value = clamp(value * sensitivity, 0, 1);
    if (threshold > 0) {
      value = clamp((value - threshold) / (1 - threshold), 0, 1);
    }
    const alpha = value >= previous ? attackAlpha : releaseAlpha;
    previous = previous + (value - previous) * alpha;
    env[frame] = previous;
  }
  return env;
}

/**
 * 纯函数：查表得到某帧的缩放倍率。ampEnabled=false、包络缺失、帧号越界
 * 或任何数值异常时返回 1（= 旧版行为，逐位不变）。
 */
export function ampScaleForFrame(ampEnv, frameIndex, params) {
  if (!params || params.ampEnabled !== true || !ampEnv) {
    return 1;
  }
  const index = Math.floor(Number(frameIndex));
  if (!Number.isFinite(index) || index < 0 || index >= ampEnv.length) {
    return 1;
  }
  const intensity = clamp(
    Number.isFinite(Number(params.ampIntensity)) ? Number(params.ampIntensity) : 0.6,
    0,
    1
  );
  const scaleMin = Number.isFinite(Number(params.ampScaleMin)) ? Number(params.ampScaleMin) : 1;
  const scaleMax = Number.isFinite(Number(params.ampScaleMax)) ? Number(params.ampScaleMax) : 1.3;
  const drive = clamp(Number(ampEnv[index]) || 0, 0, 1);
  const mapped = clamp(drive * intensity, 0, 1);
  const scale = scaleMin + (scaleMax - scaleMin) * mapped;
  const low = Math.min(scaleMin, scaleMax);
  const high = Math.max(scaleMin, scaleMax);
  const result = clamp(scale, low, high);
  return Number.isFinite(result) ? result : 1;
}
