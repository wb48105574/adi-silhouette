importScripts('../shared/fft.js');

const MIN_FREQ = 20;
const MAX_FREQ = 20000;

function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

self.onmessage = function (event) {
  try {
    const job = event.data;
    const pcm = job.pcm;
    const sampleRate = job.sampleRate;
    const duration = job.duration;
    const fps = job.fps || 60;
    const fftSize = job.fftSize || 2048;
    const binCount = job.binCount || 512;
    const frameCount = Math.max(1, Math.ceil(duration * fps));
    const nyquist = sampleRate / 2;

    const fft = new FFT(fftSize);
    const re = new Float32Array(fftSize);
    const im = new Float32Array(fftSize);
    const window = new Float32Array(fftSize);
    for (let i = 0; i < fftSize; i++) {
      window[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (fftSize - 1)));
    }

    const ranges = new Int32Array(binCount * 2);
    for (let bin = 0; bin < binCount; bin++) {
      const f0 = MIN_FREQ * Math.pow(MAX_FREQ / MIN_FREQ, bin / binCount);
      const f1 = MIN_FREQ * Math.pow(MAX_FREQ / MIN_FREQ, (bin + 1) / binCount);
      const k0 = clamp(Math.floor((f0 / nyquist) * (fftSize / 2)), 1, fftSize / 2 - 1);
      const k1 = clamp(Math.ceil((f1 / nyquist) * (fftSize / 2)), k0 + 1, fftSize / 2);
      ranges[bin * 2] = k0;
      ranges[bin * 2 + 1] = k1;
    }

    const spectrogram = new Float32Array(frameCount * binCount);
    const half = fftSize / 2;
    const progressStep = Math.max(1, Math.floor(frameCount / 80));

    for (let frame = 0; frame < frameCount; frame++) {
      const center = Math.round((frame / fps) * sampleRate);
      const start = center - half;
      for (let i = 0; i < fftSize; i++) {
        const index = start + i;
        const sample = index >= 0 && index < pcm.length ? pcm[index] : 0;
        re[i] = sample * window[i];
        im[i] = 0;
      }

      fft.transform(re, im);

      const offset = frame * binCount;
      for (let bin = 0; bin < binCount; bin++) {
        const k0 = ranges[bin * 2];
        const k1 = ranges[bin * 2 + 1];
        let peak = 0;
        for (let k = k0; k < k1; k++) {
          const magnitude = Math.sqrt(re[k] * re[k] + im[k] * im[k]);
          if (magnitude > peak) {
            peak = magnitude;
          }
        }
        spectrogram[offset + bin] = 20 * Math.log10(peak / half + 1e-12);
      }

      if (frame % progressStep === 0) {
        self.postMessage({
          type: 'progress',
          progress: frame / frameCount
        });
      }
    }

    // Normalize to a stable 5th-95th percentile range so quiet and loud tracks
    // both use the available visual height.
    const histogram = new Uint32Array(241);
    for (let i = 0; i < spectrogram.length; i++) {
      const db = spectrogram[i];
      const bucket = clamp(Math.round(db + 120), 0, 240);
      histogram[bucket]++;
    }

    const total = spectrogram.length;
    const lowTarget = total * 0.05;
    const highTarget = total * 0.99;
    let cumulative = 0;
    let lowBucket = 0;
    let highBucket = 240;
    for (let i = 0; i < histogram.length; i++) {
      cumulative += histogram[i];
      if (cumulative >= lowTarget) {
        lowBucket = i;
        break;
      }
    }
    cumulative = 0;
    for (let i = 0; i < histogram.length; i++) {
      cumulative += histogram[i];
      if (cumulative >= highTarget) {
        highBucket = i;
        break;
      }
    }

    let lowDb = lowBucket - 120;
    let highDb = highBucket - 120;
    if (highDb - lowDb < 8) {
      const middle = (highDb + lowDb) / 2;
      lowDb = middle - 6;
      highDb = middle + 6;
    }
    const range = highDb - lowDb;

    for (let i = 0; i < spectrogram.length; i++) {
      const value = (spectrogram[i] - lowDb) / range;
      // Leave 15% headroom so the loudest transients do not hit a hard
      // ceiling and visually flat-top like a limiter.
      spectrogram[i] = clamp(value, 0, 1) * 0.85;
    }

    const envelopeBlock = Math.max(1, Math.floor(sampleRate / 200));
    const envelopeRate = sampleRate / envelopeBlock;
    const envelopeLength = Math.max(1, Math.ceil(duration * envelopeRate));
    const envelope = new Float32Array(envelopeLength);
    let envelopeMax = 0;
    for (let i = 0; i < envelopeLength; i++) {
      const start = i * envelopeBlock;
      const end = Math.min(pcm.length, start + envelopeBlock);
      let peak = 0;
      for (let k = start; k < end; k++) {
        const value = pcm[k] < 0 ? -pcm[k] : pcm[k];
        if (value > peak) {
          peak = value;
        }
      }
      envelope[i] = peak;
      if (peak > envelopeMax) {
        envelopeMax = peak;
      }
    }
    if (envelopeMax > 1e-6) {
      for (let i = 0; i < envelopeLength; i++) {
        envelope[i] = clamp(envelope[i] / envelopeMax, 0, 1) * 0.95;
      }
    }

    self.postMessage(
      {
        type: 'done',
        spectrogram,
        envelope,
        envelopeRate,
        frameCount,
        binCount,
        duration,
        fps
      },
      [spectrogram.buffer, envelope.buffer]
    );
  } catch (error) {
    self.postMessage({
      type: 'error',
      message: error && error.message ? error.message : String(error)
    });
  }
};
