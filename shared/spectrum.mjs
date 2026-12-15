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
