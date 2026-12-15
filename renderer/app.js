import { mapBars } from '../shared/spectrum.mjs';
import { computeLayout, drawSpectrum, drawWaveform } from '../shared/visualizer.mjs';

const $ = (id) => document.getElementById(id);

const DEFAULT_PARAMS = {
  visualMode: 'spectrum',
  shape: 'A',
  barCount: 64,
  freqLow: 40,
  freqHigh: 16000,
  sensitivity: 1,
  smoothing: 0.75,
  attackMs: 15,
  releaseMs: 220,
  barTransition: 0.35,
  highFrequencyGain: 0.35,
  frequencyScale: 'log',
  responseTilt: 0,
  responseGamma: 1,
  responseGate: 0,
  layoutMode: 'fit',
  slotWidthPx: 8,
  widthScale: 0.9,
  horizontalAlign: 'center',
  horizontalMargin: 0.08,
  barWidth: 0.65,
  fixedBarWidth: false,
  fixedBarWidthPx: 2.5,
  cornerRadius: 10,
  maxHeight: 0.8,
  verticalPosition: 0.12,
  minHeight: 0,
  heightLimit: true,
  showBaseline: false,
  waveformWindow: 2.4,
  syncOffsetMs: 0,
  colorMode: 'gradient',
  color1: '#A8D8EA',
  color2: '#F4C2D7',
  gradientAngle: 0,
  opacity: 1
};

const COLOR_PALETTES = [
  { name: '雾蓝', colors: ['#A8D8EA', '#5B8FB9'] },
  { name: '樱粉', colors: ['#F4C2D7', '#C97B9B'] },
  { name: '薄荷', colors: ['#BFE8D8', '#6FB7A0'] },
  { name: '落日', colors: ['#F3C9A8', '#C97C6A'] },
  { name: '紫雾', colors: ['#D5C3E8', '#8C79B8'] },
  { name: '奶白', colors: ['#F4F6F8', '#B7C2CC'] },
  { name: '青橙', colors: ['#A8D8D0', '#D9A06B'] },
  { name: 'B站粉', colors: ['#F7A8C0', '#FB7299'] },
  { name: '青柠', colors: ['#A8E6B8', '#07C160'] },
  { name: '暖沙', colors: ['#E8D5B7', '#B98C68'] }
];

const THEMES = ['graphite', 'bili', 'wechat', 'amber', 'paper'];

const BUILTIN_PRESETS = [
  {
    id: 'builtin-minimal',
    name: '极简 · 单色',
    builtin: true,
    params: {
      shape: 'A',
      colorMode: 'solid',
      color1: '#BFE8D8',
      color2: '#F4C2D7',
      barCount: 64,
      widthScale: 0.86,
      barWidth: 0.5,
      cornerRadius: 6,
      maxHeight: 0.55,
      verticalPosition: 0.12,
      sensitivity: 1,
      smoothing: 0.72
    }
  },
  {
    id: 'builtin-ambient',
    name: '氛围 · 渐变',
    builtin: true,
    params: {
      shape: 'A',
      colorMode: 'gradient',
      color1: '#A8D8EA',
      color2: '#F4C2D7',
      barCount: 64,
      widthScale: 0.9,
      barWidth: 0.65,
      cornerRadius: 10,
      maxHeight: 0.8,
      verticalPosition: 0.12,
      sensitivity: 1,
      smoothing: 0.75
    }
  },
  {
    id: 'builtin-mirror',
    name: '镜像 · 渐变',
    builtin: true,
    params: {
      shape: 'B',
      colorMode: 'gradient',
      color1: '#A8D8EA',
      color2: '#F4C2D7',
      barCount: 72,
      widthScale: 0.92,
      barWidth: 0.62,
      cornerRadius: 14,
      maxHeight: 0.82,
      verticalPosition: 0.5,
      sensitivity: 1.05,
      smoothing: 0.76
    }
  },
  {
    id: 'builtin-player-strip',
    name: '播放器 · 细条',
    builtin: true,
    params: {
      visualMode: 'spectrum',
      shape: 'A',
      colorMode: 'solid',
      color1: '#ffffff',
      color2: '#ff3d8b',
      barCount: 96,
      freqLow: 55,
      freqHigh: 14000,
      sensitivity: 1.15,
      attackMs: 12,
      releaseMs: 180,
      barTransition: 0.55,
      highFrequencyGain: 0.5,
      layoutMode: 'expand',
      slotWidthPx: 8,
      widthScale: 0.4,
      horizontalAlign: 'left',
      horizontalMargin: 0.08,
      barWidth: 0.28,
      fixedBarWidth: true,
      fixedBarWidthPx: 2.5,
      cornerRadius: 1,
      maxHeight: 0.055,
      verticalPosition: 0.1,
      minHeight: 0,
      showBaseline: true,
      baselineExtension: 0.12,
      heightLimit: true,
      opacity: 0.88
    }
  },
  {
    id: 'builtin-dynamic',
    name: '动态 · 无上限（测试）',
    builtin: true,
    params: {
      visualMode: 'spectrum',
      shape: 'A',
      colorMode: 'solid',
      color1: '#ffffff',
      color2: '#ff3d8b',
      barCount: 96,
      freqLow: 55,
      freqHigh: 14000,
      sensitivity: 1.15,
      attackMs: 10,
      releaseMs: 160,
      barTransition: 0.55,
      highFrequencyGain: 0.5,
      layoutMode: 'expand',
      slotWidthPx: 8,
      widthScale: 0.4,
      horizontalAlign: 'left',
      horizontalMargin: 0.08,
      barWidth: 0.28,
      fixedBarWidth: true,
      fixedBarWidthPx: 2.5,
      cornerRadius: 1,
      maxHeight: 1,
      verticalPosition: 0.1,
      minHeight: 0,
      showBaseline: true,
      baselineExtension: 0.12,
      heightLimit: false,
      opacity: 0.9
    }
  },
  {
    id: 'builtin-waveform',
    name: '播放器 · 波形',
    builtin: true,
    params: {
      visualMode: 'waveform',
      shape: 'A',
      colorMode: 'solid',
      color1: '#ffffff',
      color2: '#ff3d8b',
      barCount: 128,
      freqLow: 55,
      freqHigh: 14000,
      sensitivity: 1.2,
      attackMs: 8,
      releaseMs: 140,
      barTransition: 0.38,
      highFrequencyGain: 0,
      layoutMode: 'expand',
      slotWidthPx: 7.5,
      widthScale: 0.4,
      horizontalAlign: 'left',
      horizontalMargin: 0.08,
      barWidth: 0.28,
      fixedBarWidth: true,
      fixedBarWidthPx: 1.8,
      cornerRadius: 1,
      maxHeight: 0.06,
      verticalPosition: 0.84,
      minHeight: 0,
      showBaseline: true,
      baselineExtension: 0.12,
      heightLimit: true,
      waveformWindow: 2.4,
      syncOffsetMs: 0,
      opacity: 0.9
    }
  },
  {
    id: 'builtin-reference-white',
    name: '参考 · 白柱频谱',
    builtin: true,
    params: {
      visualMode: 'spectrum',
      shape: 'A',
      colorMode: 'solid',
      color1: '#ffffff',
      color2: '#ff3d8b',
      barCount: 84,
      freqLow: 20,
      freqHigh: 3800,
      frequencyScale: 'linear',
      sensitivity: 0.58,
      attackMs: 5,
      releaseMs: 110,
      smoothing: 0.28,
      barTransition: 0,
      highFrequencyGain: 0,
      responseTilt: -2.2,
      responseGamma: 1.15,
      responseGate: 0.02,
      layoutMode: 'expand',
      slotWidthPx: 16.5,
      widthScale: 0.74,
      horizontalAlign: 'left',
      horizontalMargin: 0.23,
      barWidth: 0.65,
      fixedBarWidth: true,
      fixedBarWidthPx: 9.5,
      cornerRadius: 0.5,
      maxHeight: 0.34,
      verticalPosition: 0.12,
      minHeight: 0,
      showBaseline: true,
      baselineExtension: 0,
      heightLimit: true,
      waveformWindow: 2.4,
      syncOffsetMs: 0,
      opacity: 1
    }
  }
];

const state = {
  params: { ...DEFAULT_PARAMS },
  audio: {
    name: '',
    path: '',
    duration: 0,
    sampleRate: 0,
    buffer: null,
    blobUrl: ''
  },
  spectrogram: null,
  envelope: null,
  envelopeRate: 200,
  analysis: {
    frameCount: 0,
    binCount: 512,
    fps: 60,
    duration: 0
  },
  bars: null,
  barCount: 64,
  analysisWorker: null,
  analysisToken: 0,
  analyzing: false,
  playing: false,
  loop: false,
  userPresets: [],
  currentPresetId: 'builtin-ambient',
  exportPath: null,
  exportBusy: false,
  exportFormat: 'qtrle',
  compatWarning: '',
  lastExportPath: '',
  deriveScheduled: false,
  saveTimer: null,
  toastTimer: null,
  toastHideTimer: null,
  analysisHideTimer: null
};

let audioContext = null;
let previewContext = null;
let demoStart = performance.now();
let controlScrollMemory = { panel: 0, sidebar: 0 };
let previewDrag = null;
let previewHoverMode = null;
let previewPan = null;
// M8c: a fading copy of the snap guides, drawn read-only after the pointer is
// released. It never writes back to the box or any parameter.
let previewSnapPulse = null;
let previewView = { zoom: 1, panX: 0, panY: 0 };
const PREVIEW_SNAP_DISTANCE = 10;
const PREVIEW_ZOOM_MIN = 1;
const PREVIEW_ZOOM_MAX = 8;
const PREVIEW_ZOOM_STEP = 1.12;
// Export/render artwork is always 1280x720. The preview canvas is a viewport
// whose backing pixels follow the visible stage, so zooming never leaves an
// unreachable ring of checkerboard around the artwork.
const ART_WIDTH = 1280;
const ART_HEIGHT = 720;
const SPECTRUM_VERTICAL_MAX = 0.94;
const SYMMETRIC_VERTICAL_MIN = 0.01;
const SYMMETRIC_VERTICAL_MAX = 0.99;

function previewBase() {
  const canvas = $('previewCanvas');
  const scale = Math.min(canvas.width / ART_WIDTH, canvas.height / ART_HEIGHT);
  return {
    scale,
    ox: (canvas.width - ART_WIDTH * scale) / 2,
    oy: (canvas.height - ART_HEIGHT * scale) / 2
  };
}

function previewTotalScale() {
  return previewBase().scale * previewView.zoom;
}

/** Zoom at which the artwork covers the whole viewport in both axes. */
function previewCoverZoom() {
  const canvas = $('previewCanvas');
  const base = previewBase();
  if (!canvas.width || !canvas.height || !base.scale) return 1;
  const cover = Math.max(
    canvas.width / (ART_WIDTH * base.scale),
    canvas.height / (ART_HEIGHT * base.scale)
  );
  return Math.min(PREVIEW_ZOOM_MAX, Math.max(1, cover));
}

function getAudioContext() {
  if (!audioContext) {
    audioContext = new AudioContext({ sampleRate: 48000 });
  }
  return audioContext;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function numberOr(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function formatTime(seconds) {
  const safe = Math.max(0, Number(seconds) || 0);
  const minutes = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const centis = Math.floor((safe % 1) * 100);
  return `${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(
    centis
  ).padStart(2, '0')}`;
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return '—';
  }
  if (bytes >= 1024 ** 3) {
    return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
  }
  if (bytes >= 1024 ** 2) {
    return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  }
  return `${(bytes / 1024).toFixed(0)} KB`;
}

/**
 * Toggle .is-active on a segmented group and mirror it to aria-pressed so the
 * selected state is exposed to assistive tech, not just painted by CSS.
 */
function syncPressed(selector, dataKey, activeValue) {
  let container = null;
  document.querySelectorAll(selector).forEach((button) => {
    const active = button.dataset[dataKey] === activeValue;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', active ? 'true' : 'false');
    container = button.parentElement;
  });
  // M4: keep the sliding indicator glued to the new active button.
  if (container && container.classList.contains('segmented')) syncSegThumb(container);
}

/* ------------------------------------------------------------------ */
/* M4 segmented sliding indicator                                       */
/* ------------------------------------------------------------------ */

// Thumb geometry cache: one entry per .segmented container. The thumb is
// an absolutely-positioned span moved/scaled via transform only, so no
// layout is ever animated.
const segThumbState = new WeakMap();

function syncSegThumb(container) {
  const thumb = container.querySelector(':scope > .seg-thumb');
  if (!thumb) return;
  const active = container.querySelector(':scope > .seg-btn.is-active');
  if (!active) {
    thumb.style.opacity = '0';
    return;
  }
  let base = segThumbState.get(container);
  const trackWidth = container.clientWidth;
  if (!base || base.width <= 0 || base.trackWidth !== trackWidth) {
    base = { width: active.offsetWidth, trackWidth };
    segThumbState.set(container, base);
    // The CSS thumb has width:0 so it can be moved with transform alone.
    // Give it a real width before scaling; otherwise scaleX() scales zero.
    thumb.style.width = `${base.width}px`;
  }
  const width = active.offsetWidth;
  if (width <= 0) return;
  thumb.style.transform = `translateX(${active.offsetLeft}px) scaleX(${width / base.width})`;
  thumb.style.opacity = '1';
}

function syncAllSegThumbs() {
  document.querySelectorAll('.segmented').forEach(syncSegThumb);
}

function initSegThumbs() {
  document.querySelectorAll('.segmented').forEach((container) => {
    if (!container.querySelector(':scope > .seg-thumb')) return;
    container.classList.add('has-thumb');
    const thumb = container.querySelector(':scope > .seg-thumb');
    // First paint: place immediately (no glide from 0).
    thumb.style.transition = 'none';
    syncSegThumb(container);
    requestAnimationFrame(() => {
      thumb.style.transition = '';
    });
  });
  syncAllSegThumbs();
  // Re-measure when fonts finish loading or the panel layout changes.
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => syncAllSegThumbs()).catch(() => {});
  }
  if (typeof ResizeObserver === 'function') {
    const ro = new ResizeObserver(() => syncAllSegThumbs());
    document.querySelectorAll('.segmented').forEach((container) => ro.observe(container));
  } else {
    window.addEventListener('resize', syncAllSegThumbs);
  }
}

/* ------------------------------------------------------------------ */
/* M5 collapsible parameter sections                                    */
/* ------------------------------------------------------------------ */

function initSectionFolds() {
  document.querySelectorAll('.control-section > button.section-heading').forEach((heading) => {
    heading.addEventListener('click', () => {
      const section = heading.closest('.control-section');
      const collapsed = section.classList.toggle('is-collapsed');
      heading.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
    });
  });
}

/* ------------------------------------------------------------------ */
/* M2 slider release pulse (WAAPI, pointer-driven only)                 */
/* ------------------------------------------------------------------ */

function pulseRangeRelease(input) {
  if (!input || input.type !== 'range') return;
  // prefers-reduced-motion: the value is already real; skip the pulse.
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  if (reduce.matches) return;
  const accent = getComputedStyle(document.documentElement)
    .getPropertyValue('--accent-rgb')
    .trim();
  if (!accent) return;
  // Interrupt: cancel any unfinished pulse before replaying.
  input.getAnimations().forEach((animation) => animation.cancel());
  input.animate(
    [
      { boxShadow: `0 0 0 0 rgba(${accent}, 0.45)` },
      { boxShadow: `0 0 0 6px rgba(${accent}, 0)` }
    ],
    { duration: 180, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' }
  );
}

function initSliderPulses() {
  // pointerup only: keyboard steps commit via 'change' but must never
  // pulse (M2 keyboard rule). Drag is 1:1 during 'input'; this fires once
  // on release as the single "settled" confirmation.
  document.querySelectorAll('input[type="range"]').forEach((input) => {
    input.addEventListener('pointerup', () => pulseRangeRelease(input));
    // A pointerdown cancels any still-running pulse immediately.
    input.addEventListener('pointerdown', () => {
      input.getAnimations().forEach((animation) => animation.cancel());
    });
  });
}

function debounceSaveState() {
  clearTimeout(state.saveTimer);
  state.saveTimer = setTimeout(() => {
    window.api
      .savePresets({
        userPresets: state.userPresets,
        lastState: persistedState()
      })
      .catch(() => {});
  }, 450);
}

function persistedState() {
  return { ...state.params, __presetId: state.currentPresetId };
}

function showToast(message, type = 'info', duration = 3200) {
  const toast = $('toast');
  clearTimeout(state.toastTimer);
  clearTimeout(state.toastHideTimer);
  const wasVisible = toast.classList.contains('is-visible');
  toast.textContent = message;
  toast.className = `toast ${type === 'error' ? 'is-error' : type === 'success' ? 'is-success' : ''}`;
  toast.classList.remove('hidden');
  if (wasVisible) {
    toast.classList.add('is-visible');
  } else {
    requestAnimationFrame(() => toast.classList.add('is-visible'));
  }
  state.toastTimer = setTimeout(() => {
    hideToast();
  }, duration);
}

function hideToast() {
  const toast = $('toast');
  toast.classList.remove('is-visible');
  clearTimeout(state.toastHideTimer);
  state.toastHideTimer = setTimeout(() => {
    toast.classList.add('hidden');
    // M7b: must match --duration-exit (140ms) so the exit fade never
    // reveals a flash of unstyled toast underneath.
  }, 140);
}

const modalCloseTimers = new WeakMap();
const modalReturnFocus = new WeakMap();
const FOCUSABLE =
  'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

function openModalElement(modal) {
  if (!modal) return;
  clearTimeout(modalCloseTimers.get(modal));
  // M7a: reopening mid-close restores click handling on the first frame.
  modal.classList.remove('is-closing');
  modalReturnFocus.set(modal, document.activeElement);
  modal.classList.remove('hidden');
  modal.classList.remove('is-open');
  requestAnimationFrame(() => {
    modal.classList.add('is-open');
    const first = modal.querySelector(FOCUSABLE);
    if (first) first.focus({ preventScroll: true });
  });
}

function closeModalElement(modal) {
  if (!modal || modal.classList.contains('hidden')) return;
  // M7a: from the first closing frame the backdrop must not swallow
  // clicks aimed at controls behind it (exit fade is 220ms).
  modal.classList.add('is-closing');
  modal.classList.remove('is-open');
  clearTimeout(modalCloseTimers.get(modal));
  const timer = setTimeout(() => {
    modal.classList.add('hidden');
    modal.classList.remove('is-closing');
    modalCloseTimers.delete(modal);
  }, 220);
  modalCloseTimers.set(modal, timer);
  const previous = modalReturnFocus.get(modal);
  modalReturnFocus.delete(modal);
  if (previous && typeof previous.focus === 'function') {
    previous.focus({ preventScroll: true });
  }
}

function setStatus(text) {
  $('statusText').textContent = text;
}

function guessMime(name) {
  const lower = String(name).toLowerCase();
  if (lower.endsWith('.wav')) return 'audio/wav';
  if (lower.endsWith('.flac')) return 'audio/flac';
  if (lower.endsWith('.m4a') || lower.endsWith('.aac')) return 'audio/mp4';
  if (lower.endsWith('.ogg') || lower.endsWith('.opus')) return 'audio/ogg';
  if (lower.endsWith('.aiff') || lower.endsWith('.aif')) return 'audio/aiff';
  return 'audio/mpeg';
}

function isAudioFile(file) {
  if (!file) return false;
  if (file.type && file.type.startsWith('audio/')) return true;
  return /\.(mp3|wav|flac|m4a|aac|ogg|opus|aiff|aif)$/i.test(file.name || '');
}

/* ------------------------------------------------------------------ */
/* Audio loading and analysis                                          */
/* ------------------------------------------------------------------ */

async function importAudioFromDialog() {
  try {
    const result = await window.api.openAudio();
    if (!result) return;
    await loadAudio({
      name: result.name,
      path: result.path,
      data: result.data
    });
  } catch (error) {
    showToast(`无法打开音频：${error.message || error}`, 'error', 4200);
  }
}

async function loadAudio({ name, path, data }) {
  stopPlayback();
  closeAnalysisWorker();
  state.spectrogram = null;
  state.envelope = null;
  state.bars = null;
  state.analysis.frameCount = 0;
  resetPreviewView();
  $('exportBtn').disabled = true;
  showAnalysis('正在读取音频', 0);
  setStatus(`正在读取 ${name}`);

  try {
    const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
    const blob = new Blob([bytes], { type: guessMime(name) });
    const url = URL.createObjectURL(blob);
    const arrayBuffer = await blob.arrayBuffer();

    let audioBuffer;
    try {
      audioBuffer = await getAudioContext().decodeAudioData(arrayBuffer.slice(0));
    } catch (decodeError) {
      if (!path) {
        throw decodeError;
      }
      updateAnalysis(3, '正在转换音频格式');
      const transcoded = await window.api.transcodeAudio(path);
      const wavBytes =
        transcoded.data instanceof Uint8Array
          ? transcoded.data
          : new Uint8Array(transcoded.data);
      const wavBuffer = wavBytes.buffer.slice(
        wavBytes.byteOffset,
        wavBytes.byteOffset + wavBytes.byteLength
      );
      audioBuffer = await getAudioContext().decodeAudioData(wavBuffer);
    }

    if (state.audio.blobUrl) {
      URL.revokeObjectURL(state.audio.blobUrl);
    }

    state.audio = {
      name,
      path: path || '',
      duration: audioBuffer.duration,
      sampleRate: audioBuffer.sampleRate,
      buffer: audioBuffer,
      blobUrl: url
    };

    const audioEl = $('audioEl');
    audioEl.src = url;
    audioEl.load();
    audioEl.currentTime = 0;
    audioEl.loop = state.loop;

    $('audioEmpty').classList.add('hidden');
    $('audioInfo').classList.remove('hidden');
    $('audioPill').classList.remove('hidden');
    $('audioPillName').textContent = name;
    $('audioStatus').textContent = '已导入';
    $('audioName').textContent = name;
    $('audioSub').textContent = `${formatTime(audioBuffer.duration)} · ${(
      audioBuffer.sampleRate / 1000
    ).toFixed(1)} kHz · 60fps 分析`;

    $('playBtn').disabled = false;
    $('seek').disabled = false;
    $('seek').value = '0';
    $('timeNow').textContent = '00:00.00';
    $('timeTotal').textContent = formatTime(audioBuffer.duration);
    $('emptyState').classList.add('hidden');

    await analyzeAudio(audioBuffer);
  } catch (error) {
    hideAnalysis();
    $('audioStatus').textContent = '读取失败';
    setStatus('音频读取失败');
    showToast(`音频读取失败：${error.message || error}`, 'error', 5200);
  }
}

function closeAnalysisWorker() {
  if (state.analysisWorker) {
    state.analysisWorker.terminate();
    state.analysisWorker = null;
  }
}

function analyzeAudio(audioBuffer) {
  closeAnalysisWorker();
  const token = ++state.analysisToken;
  state.analyzing = true;
  showAnalysis('正在混合声道', 2);

  const channels = audioBuffer.numberOfChannels;
  const length = audioBuffer.length;
  const mono = new Float32Array(length);
  for (let channel = 0; channel < channels; channel++) {
    const data = audioBuffer.getChannelData(channel);
    for (let i = 0; i < length; i++) {
      mono[i] += data[i] / channels;
    }
  }

  const worker = new Worker('analyzer-worker.js');
  state.analysisWorker = worker;

  worker.onmessage = (event) => {
    if (token !== state.analysisToken) {
      return;
    }
    const message = event.data;
    if (message.type === 'progress') {
      updateAnalysis(5 + message.progress * 88, '正在计算频谱');
      return;
    }
    if (message.type === 'done') {
      state.spectrogram = message.spectrogram;
      state.envelope = message.envelope;
      state.envelopeRate = message.envelopeRate || 200;
      state.analysis.frameCount = message.frameCount;
      state.analysis.binCount = message.binCount;
      state.analysis.duration = message.duration;
      state.analysis.fps = message.fps || 60;
      state.analyzing = false;
      closeAnalysisWorker();
      deriveBars(true);
      hideAnalysis();
      $('exportBtn').disabled = false;
      $('audioStatus').textContent = '已分析';
      setStatus(`已就绪 · ${state.analysis.frameCount} 帧频谱`);
      showToast('音频分析完成，可以开始调参和导出。', 'success', 2600);
      return;
    }
    if (message.type === 'error') {
      state.analyzing = false;
      closeAnalysisWorker();
      hideAnalysis();
      setStatus('频谱分析失败');
      showToast(`频谱分析失败：${message.message}`, 'error', 5200);
    }
  };

  worker.onerror = (error) => {
    if (token !== state.analysisToken) {
      return;
    }
    state.analyzing = false;
    closeAnalysisWorker();
    hideAnalysis();
    setStatus('频谱分析失败');
    showToast(`频谱分析失败：${error.message || '未知错误'}`, 'error', 5200);
  };

  worker.postMessage(
    {
      pcm: mono,
      sampleRate: audioBuffer.sampleRate,
      duration: audioBuffer.duration,
      fps: 60,
      fftSize: 2048,
      binCount: 512
    },
    [mono.buffer]
  );
}

function showAnalysis(title, progress) {
  clearTimeout(state.analysisHideTimer);
  const overlay = $('analysisOverlay');
  overlay.classList.remove('hidden');
  // Force a reflow so the hidden → visible change animates instead of being
  // collapsed into a single style computation.
  void overlay.offsetWidth;
  overlay.classList.add('is-visible');
  $('analysisText').textContent = `${Math.round(progress)}%`;
  $('analysisBar').style.transform = `scaleX(${clamp(progress, 0, 100) / 100})`;
  const titleEl = overlay.querySelector('.analysis-title');
  if (titleEl) titleEl.textContent = title;
}

function updateAnalysis(progress, title) {
  const value = clamp(progress, 0, 100);
  $('analysisText').textContent = `${Math.round(value)}%`;
  $('analysisBar').style.transform = `scaleX(${value / 100})`;
  syncAnalysisSteps(value);
  if (title) {
    const titleEl = $('analysisOverlay').querySelector('.analysis-title');
    if (titleEl) titleEl.textContent = title;
  }
}

/* M8a: step dots advance at the same thresholds the worker messages use
   (read 0–33, analyze 34–66, render 67–100); numbers stay real, dots snap
   with --duration-fast. */
const ANALYSIS_STEP_IDS = ['analysisStepRead', 'analysisStepAnalyze', 'analysisStepRender'];

function syncAnalysisSteps(progress) {
  const stage = progress >= 67 ? 2 : progress >= 34 ? 1 : 0;
  ANALYSIS_STEP_IDS.forEach((id, index) => {
    const item = document.getElementById(id);
    if (!item) return;
    item.classList.toggle('is-done', index < stage);
    item.classList.toggle('is-current', index === stage);
    if (index === stage) {
      item.setAttribute('aria-current', 'step');
    } else {
      item.removeAttribute('aria-current');
    }
  });
}

// Fade out via opacity/visibility, then drop .hidden once the transition ends
// so the overlay stops intercepting (it is pointer-events:none while fading).
function hideAnalysis() {
  const overlay = $('analysisOverlay');
  overlay.classList.remove('is-visible');
  clearTimeout(state.analysisHideTimer);
  state.analysisHideTimer = setTimeout(() => {
    if (!overlay.classList.contains('is-visible')) {
      overlay.classList.add('hidden');
    }
  }, 220);
}

function scheduleDerive() {
  if (state.deriveScheduled) return;
  state.deriveScheduled = true;
  requestAnimationFrame(() => {
    state.deriveScheduled = false;
    deriveBars();
  });
}

function deriveBars(immediate = false) {
  if (!state.spectrogram) {
    return;
  }
  const params = state.params;
  state.bars = mapBars(
    state.spectrogram,
    state.analysis.frameCount,
    state.analysis.binCount,
    params
  );
  state.barCount = Math.max(1, Math.round(params.barCount));
  $('emptyState').classList.add('hidden');

  if (state.analysis.frameCount > 0) {
    const current = Math.floor($('audioEl').currentTime * state.analysis.fps);
    if (current >= state.analysis.frameCount) {
      $('audioEl').currentTime = Math.max(0, state.analysis.duration - 0.01);
    }
  }

  if (!$('exportModal').classList.contains('hidden')) {
    updateExportSummary();
  }

  if (immediate) {
    drawPreview();
  }
}

/* ------------------------------------------------------------------ */
/* Playback and preview                                                */
/* ------------------------------------------------------------------ */

async function togglePlay() {
  if (!state.audio.buffer) return;
  const audioEl = $('audioEl');
  if (audioEl.paused) {
    try {
      await getAudioContext().resume();
      await audioEl.play();
      state.playing = true;
    } catch (error) {
      showToast(`无法播放：${error.message || error}`, 'error');
    }
  } else {
    audioEl.pause();
    state.playing = false;
  }
  updatePlayButton();
}

function stopPlayback() {
  const audioEl = $('audioEl');
  audioEl.pause();
  audioEl.currentTime = 0;
  state.playing = false;
  updatePlayButton();
}

function updatePlayButton() {
  $('playIcon').innerHTML = state.playing
    ? '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5h3v14H8zM13 5h3v14h-3z"/></svg>'
    : '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13l11-6.5z"/></svg>';
  $('playBtn').title = state.playing ? '暂停（空格）' : '播放（空格）';
  $('playBtn').setAttribute('aria-label', state.playing ? '暂停' : '播放');
}

function updateTransport() {
  if (!state.audio.buffer) return;
  const audioEl = $('audioEl');
  const duration = state.audio.duration || 0;
  const current = Math.min(duration, Math.max(0, audioEl.currentTime));
  const percent = duration > 0 ? (current / duration) * 100 : 0;

  $('timeNow').textContent = formatTime(current);
  $('timeTotal').textContent = formatTime(duration);
  $('seek').value = String(Math.round(percent * 10));
  // Solid accent fill only — the old accent→accent-2 gradient is gone.
  $('seek').style.background = `linear-gradient(90deg, var(--accent-strong) 0%, var(--accent-strong) ${percent}%, var(--track) ${percent}%)`;
}

function drawPreview() {
  const canvas = $('previewCanvas');
  if (!previewContext) {
    previewContext = canvas.getContext('2d');
  }
  if (!previewContext) return;

  const ctx = previewContext;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const base = previewBase();
  const totalScale = base.scale * previewView.zoom;
  ctx.translate(base.ox + previewView.panX, base.oy + previewView.panY);
  ctx.scale(totalScale, totalScale);

  const offset = (Number(state.params.syncOffsetMs) || 0) / 1000;
  if (state.params.visualMode === 'waveform' && state.envelope) {
    drawWaveform(
      ctx,
      ART_WIDTH,
      ART_HEIGHT,
      state.envelope,
      state.envelopeRate,
      $('audioEl').currentTime + offset,
      state.params,
      state.params.barCount
    );
    ctx.restore();
    return;
  }

  if (!state.bars) {
    drawDemo();
    ctx.restore();
    return;
  }

  const fps = state.analysis.fps || 60;
  const frame = Math.floor(($('audioEl').currentTime + offset) * fps);
  drawSpectrum(
    ctx,
    ART_WIDTH,
    ART_HEIGHT,
    state.bars,
    frame,
    state.barCount,
    state.params
  );
  ctx.restore();
}

function drawDemo() {
  const bars = new Float32Array(64);
  const t = (performance.now() - demoStart) / 1000;
  const moving = (t * 14) % 64;

  for (let i = 0; i < bars.length; i++) {
    const base = 0.16 + 0.1 * Math.sin(t * 1.7 + i * 0.37);
    const ripple = 0.38 * Math.exp(-Math.pow((i - moving) / 8, 2));
    const counter = 0.14 * Math.sin(t * 0.9 + i * 0.13);
    bars[i] = clamp(base + ripple + counter, 0.05, 0.95);
  }

  drawSpectrum(previewContext, ART_WIDTH, ART_HEIGHT, bars, 0, 64, state.params);
}

function previewBox() {
  const params = state.params;
  const count = Math.max(1, Math.round(Number(params.barCount) || 64));
  const layout = computeLayout(ART_WIDTH, ART_HEIGHT, count, params);
  const symmetric = params.visualMode === 'waveform' || params.shape === 'B';
  const vertical = symmetric
    ? clamp(numberOr(params.verticalPosition, 0.5), SYMMETRIC_VERTICAL_MIN, SYMMETRIC_VERTICAL_MAX)
    : clamp(numberOr(params.verticalPosition, 0.12), 0, SPECTRUM_VERTICAL_MAX);
  const center = ART_HEIGHT * vertical;
  const available = symmetric
    ? 2 * Math.min(center, ART_HEIGHT - center)
    : ART_HEIGHT * (1 - vertical);
  const maxHeight = Math.min(
    available,
    params.heightLimit === false
      ? available
      : ART_HEIGHT * clamp(Number(params.maxHeight) || 0.8, 0.01, 1)
  );
  const y = symmetric ? center - maxHeight / 2 : ART_HEIGHT * (1 - vertical) - maxHeight;
  return {
    x: layout.marginX,
    y,
    width: layout.spectrumWidth,
    height: Math.max(1, maxHeight),
    center,
    available,
    symmetric
  };
}

function canvasPoint(event) {
  const canvas = $('previewCanvas');
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((event.clientX - rect.left) / rect.width) * canvas.width,
    y: ((event.clientY - rect.top) / rect.height) * canvas.height
  };
}

/**
 * Convert a pointer position from the visible preview into the logical
 * 1280x720 artwork space. The preview camera only affects what we see; it
 * never changes the exported layout or the saved parameters.
 */
function previewWorldPoint(event) {
  const point = canvasPoint(event);
  const base = previewBase();
  const totalScale = base.scale * previewView.zoom;
  return {
    x: (point.x - base.ox - previewView.panX) / totalScale,
    y: (point.y - base.oy - previewView.panY) / totalScale
  };
}

function viewPoint(x, y) {
  const base = previewBase();
  const totalScale = base.scale * previewView.zoom;
  return {
    x: base.ox + previewView.panX + x * totalScale,
    y: base.oy + previewView.panY + y * totalScale
  };
}

function viewBox(box) {
  const base = previewBase();
  const totalScale = base.scale * previewView.zoom;
  const topLeft = viewPoint(box.x, box.y);
  return {
    x: topLeft.x,
    y: topLeft.y,
    width: box.width * totalScale,
    height: box.height * totalScale
  };
}

function clampPreviewPan() {
  const canvas = $('previewCanvas');
  if (previewView.zoom <= 1) {
    previewView.zoom = 1;
    previewView.panX = 0;
    previewView.panY = 0;
    return;
  }
  const base = previewBase();
  const totalScale = base.scale * previewView.zoom;
  const viewWidth = ART_WIDTH * totalScale;
  const viewHeight = ART_HEIGHT * totalScale;
  // panX/panY are offsets on top of the fitted artwork origin (base.ox/oy),
  // not absolute top-left coordinates. When the zoomed artwork is larger
  // than the viewport its screen origin may range from (viewport - artwork)
  // to 0; on an axis that still fits, it is simply centred.
  if (viewWidth <= canvas.width) {
    previewView.panX = (canvas.width - viewWidth) / 2 - base.ox;
  } else {
    previewView.panX = clamp(
      previewView.panX,
      canvas.width - viewWidth - base.ox,
      -base.ox
    );
  }
  if (viewHeight <= canvas.height) {
    previewView.panY = (canvas.height - viewHeight) / 2 - base.oy;
  } else {
    previewView.panY = clamp(
      previewView.panY,
      canvas.height - viewHeight - base.oy,
      -base.oy
    );
  }
}

function updatePreviewViewUI() {
  const canvas = $('previewCanvas');
  const zoom = previewView.zoom;
  const zoomed = zoom > 1.001;
  if ($('zoomPercent')) {
    $('zoomPercent').textContent = `${Math.round(zoom * 100)}%`;
  }
  if ($('viewHud')) {
    $('viewHud').classList.toggle('is-zoomed', zoomed);
  }
  if ($('zoomOutBtn')) {
    $('zoomOutBtn').disabled = zoom <= PREVIEW_ZOOM_MIN + 0.001;
  }
  if ($('zoomInBtn')) {
    $('zoomInBtn').disabled = zoom >= PREVIEW_ZOOM_MAX - 0.001;
  }
  if ($('zoomResetBtn')) {
    $('zoomResetBtn').disabled = !zoomed;
  }
  canvas.dataset.zoom = zoom.toFixed(3);
}

/** Zoom around a point in canvas coordinates (the mouse pointer by default). */
function applyPreviewZoom(nextZoom, anchor) {
  const canvas = $('previewCanvas');
  const base = previewBase();
  const previousZoom = previewView.zoom;
  const coverZoom = previewCoverZoom();
  let zoom = clamp(nextZoom, PREVIEW_ZOOM_MIN, PREVIEW_ZOOM_MAX);
  // 100% fits the whole artwork. Anything between that and "covers every
  // pixel of the viewport" would be a half-zoomed state with dead margins,
  // so the first wheel step / plus click jumps straight to cover.
  if (zoom > 1.001 && zoom < coverZoom - 0.0005) {
    zoom = nextZoom >= previousZoom ? coverZoom : 1;
  }
  zoom = clamp(zoom, PREVIEW_ZOOM_MIN, PREVIEW_ZOOM_MAX);
  const target = anchor || { x: canvas.width / 2, y: canvas.height / 2 };
  const previousScale = base.scale * previousZoom;
  const worldX = (target.x - base.ox - previewView.panX) / previousScale;
  const worldY = (target.y - base.oy - previewView.panY) / previousScale;
  const nextScale = base.scale * zoom;
  previewView.zoom = zoom;
  previewView.panX = target.x - base.ox - worldX * nextScale;
  previewView.panY = target.y - base.oy - worldY * nextScale;
  clampPreviewPan();
  previewHoverMode = null;
  updatePreviewViewUI();
  canvas.style.cursor = zoom > 1.001 ? 'grab' : 'default';
  drawPreview();
  drawManipulationOverlay();
}

function zoomPreviewBy(factor, anchor) {
  if (previewDrag || previewPan) return;
  applyPreviewZoom(previewView.zoom * factor, anchor);
}

function resetPreviewView() {
  previewView = { zoom: 1, panX: 0, panY: 0 };
  previewHoverMode = null;
  const canvas = $('previewCanvas');
  canvas.style.cursor = 'default';
  updatePreviewViewUI();
  drawPreview();
  drawManipulationOverlay();
}

/**
 * The canvas is a viewport, not the artwork. Keep its backing pixels equal to
 * its visible stage so zooming can reach every edge; the 1280x720 artwork is
 * fitted inside it by previewBase().
 */
function resizePreviewViewport() {
  const canvas = $('previewCanvas');
  const width = Math.max(1, Math.round(canvas.clientWidth));
  const height = Math.max(1, Math.round(canvas.clientHeight));
  if (canvas.width === width && canvas.height === height) return;
  canvas.width = width;
  canvas.height = height;
  if (previewView.zoom > 1.001) {
    const coverZoom = previewCoverZoom();
    if (previewView.zoom < coverZoom) previewView.zoom = coverZoom;
  }
  clampPreviewPan();
  updatePreviewViewUI();
  drawPreview();
  drawManipulationOverlay();
}

function initPreviewViewport() {
  resizePreviewViewport();
  if (typeof ResizeObserver === 'function') {
    const observer = new ResizeObserver(() => resizePreviewViewport());
    observer.observe($('previewWrap'));
  }
  window.addEventListener('resize', resizePreviewViewport);
}

/**
 * Snap any of a box's three horizontal anchors (left / center / right) to
 * the canvas edges or center line. Returns the chosen position and guide.
 */
function snapBoxPosition(rawPosition, size, extent, threshold) {
  const anchors = [0, size / 2, size];
  const lines = [0, extent / 2, extent];
  let best = null;
  for (const anchor of anchors) {
    for (const line of lines) {
      const candidate = line - anchor;
      if (candidate < -0.01 || candidate > extent - size + 0.01) continue;
      const distance = Math.abs(rawPosition - candidate);
      if (distance > threshold) continue;
      if (!best || distance < best.distance) {
        best = {
          position: clamp(candidate, 0, Math.max(0, extent - size)),
          line,
          distance
        };
      }
    }
  }
  return best;
}

/** Snap a single dragged edge to the canvas edge or center line. */
function snapEdgeToLine(rawValue, extent, threshold) {
  let best = null;
  for (const line of [0, extent / 2, extent]) {
    const distance = Math.abs(rawValue - line);
    if (distance <= threshold && (!best || distance < best.distance)) {
      best = { line, distance };
    }
  }
  return best;
}

function previewVerticalRange(params) {
  const symmetric = params.visualMode === 'waveform' || params.shape === 'B';
  return symmetric
    ? { min: SYMMETRIC_VERTICAL_MIN, max: SYMMETRIC_VERTICAL_MAX }
    : { min: 0, max: SPECTRUM_VERTICAL_MAX };
}

function previewHitMode(x, y, box, zoom = 1) {
  const edge = Math.max(4, Math.min(12, box.width / 3, box.height / 3)) / Math.max(1, zoom);
  const nearLeft = Math.abs(x - box.x) <= edge;
  const nearRight = Math.abs(x - (box.x + box.width)) <= edge;
  const nearTop = Math.abs(y - box.y) <= edge;
  const nearBottom = Math.abs(y - (box.y + box.height)) <= edge;
  const inside =
    x >= box.x - edge &&
    x <= box.x + box.width + edge &&
    y >= box.y - edge &&
    y <= box.y + box.height + edge;
  if (!inside) return null;
  if (nearTop && nearLeft) return 'nw';
  if (nearTop && nearRight) return 'ne';
  if (nearBottom && nearLeft) return 'sw';
  if (nearBottom && nearRight) return 'se';
  if (nearTop) return 'n';
  if (nearBottom) return 's';
  if (nearLeft) return 'w';
  if (nearRight) return 'e';
  if (
    x >= box.x &&
    x <= box.x + box.width &&
    y >= box.y &&
    y <= box.y + box.height
  ) {
    return 'move';
  }
  return null;
}

function cursorForMode(mode) {
  if (mode === 'move') return 'grab';
  if (mode === 'nw' || mode === 'se') return 'nwse-resize';
  if (mode === 'ne' || mode === 'sw') return 'nesw-resize';
  if (mode === 'n' || mode === 's') return 'ns-resize';
  if (mode === 'e' || mode === 'w') return 'ew-resize';
  return 'default';
}

function previewCursor(mode) {
  if (mode) return cursorForMode(mode);
  return previewView.zoom > 1.001 ? 'grab' : 'default';
}

function traceRoundedRect(ctx, x, y, width, height, radius) {
  const r = Math.max(0, Math.min(radius, width / 2, height / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
}

function drawManipulationOverlay() {
  if (!previewContext || !state.audio.buffer || (!state.bars && !state.envelope)) {
    return;
  }
  const canvas = $('previewCanvas');
  const box = previewBox();
  if (box.width < 2 || box.height < 2) return;
  // M8c: after release the box is no longer active, but a fading snap guide
  // can briefly keep this overlay alive for 180ms.
  let snapPulseProgress = 0;
  if (previewSnapPulse && !previewDrag) {
    snapPulseProgress = (performance.now() - previewSnapPulse.startedAt) / 180;
    if (snapPulseProgress >= 1) {
      previewSnapPulse = null;
    }
  }
  if (!previewDrag && !previewHoverMode && !previewSnapPulse) return;
  const screenBox = viewBox(box);
  const ctx = previewContext;
  const active = Boolean(previewDrag || previewHoverMode);
  const accentRgb =
    getComputedStyle(document.documentElement).getPropertyValue('--accent-rgb').trim() ||
    '255, 255, 255';
  const lightStage = document.documentElement.dataset.theme === 'paper';
  ctx.save();

  const guides = previewDrag
    ? previewDrag.guides
    : previewSnapPulse
      ? previewSnapPulse.guides
      : null;
  const guideAlpha =
    previewDrag || !previewSnapPulse
      ? 0.92
      : 0.92 * (1 - (1 - Math.pow(1 - clamp(snapPulseProgress, 0, 1), 3)));
  if (guides && (guides.x !== null || guides.y !== null)) {
    ctx.setLineDash([6, 5]);
    ctx.lineWidth = 1.25;
    ctx.strokeStyle = `rgba(${accentRgb}, ${guideAlpha})`;
    if (guides.x !== null) {
      const gx = Math.round(viewPoint(guides.x, 0).x) + 0.5;
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, canvas.height);
      ctx.stroke();
    }
    if (guides.y !== null) {
      const gy = Math.round(viewPoint(0, guides.y).y) + 0.5;
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(canvas.width, gy);
      ctx.stroke();
    }
    ctx.setLineDash([]);
  }

  ctx.setLineDash([5, 5]);
  ctx.lineWidth = active ? 1.2 : 1;
  ctx.strokeStyle = active
    ? lightStage
      ? 'rgba(24, 30, 42, 0.68)'
      : 'rgba(255,255,255,0.58)'
    : lightStage
      ? 'rgba(24, 30, 42, 0.32)'
      : 'rgba(255,255,255,0.22)';
  ctx.strokeRect(
    Math.round(screenBox.x) + 0.5,
    Math.round(screenBox.y) + 0.5,
    Math.max(1, Math.round(screenBox.width) - 1),
    Math.max(1, Math.round(screenBox.height) - 1)
  );
  ctx.setLineDash([]);

  if (active) {
    const points = [
      [screenBox.x, screenBox.y],
      [screenBox.x + screenBox.width / 2, screenBox.y],
      [screenBox.x + screenBox.width, screenBox.y],
      [screenBox.x, screenBox.y + screenBox.height / 2],
      [screenBox.x + screenBox.width, screenBox.y + screenBox.height / 2],
      [screenBox.x, screenBox.y + screenBox.height],
      [screenBox.x + screenBox.width / 2, screenBox.y + screenBox.height],
      [screenBox.x + screenBox.width, screenBox.y + screenBox.height]
    ];
    for (const [px, py] of points) {
      ctx.fillStyle = lightStage ? 'rgba(250, 252, 255, 0.96)' : 'rgba(18, 22, 29, 0.92)';
      ctx.strokeStyle = lightStage ? 'rgba(24, 30, 42, 0.78)' : 'rgba(255, 255, 255, 0.82)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.rect(px - 4, py - 4, 8, 8);
      ctx.fill();
      ctx.stroke();
    }
  }

  if (previewHoverMode && !previewDrag) {
    const text = '拖动移动 · 拖边缘缩放 · 按住 Alt 不吸附';
    ctx.font = '600 16px "Microsoft YaHei UI", "Microsoft YaHei", sans-serif';
    const textWidth = ctx.measureText(text).width;
    const labelWidth = textWidth + 24;
    const labelHeight = 30;
    const labelX = clamp(screenBox.x, 8, canvas.width - labelWidth - 8);
    const labelY = clamp(
      screenBox.y > labelHeight + 16 ? screenBox.y - labelHeight - 10 : screenBox.y + 8,
      8,
      Math.max(8, canvas.height - labelHeight - 8)
    );
    traceRoundedRect(ctx, labelX, labelY, labelWidth, labelHeight, 9);
    ctx.fillStyle = 'rgba(15, 18, 24, 0.9)';
    ctx.fill();
    ctx.strokeStyle = `rgba(${accentRgb}, 0.4)`;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = 'rgba(235, 241, 248, 0.94)';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, labelX + 12, labelY + labelHeight / 2 + 0.5);
    ctx.textBaseline = 'alphabetic';
  }

  if (previewDrag && previewDrag.moved) {
    const out = currentExportDimensions();
    const pxW = Math.max(1, Math.round((box.width / ART_WIDTH) * out.width));
    const pxH = Math.max(1, Math.round((box.height / ART_HEIGHT) * out.height));
    const pctW = ((box.width / ART_WIDTH) * 100).toFixed(1);
    const pctH = ((box.height / ART_HEIGHT) * 100).toFixed(1);
    const line1 = `${pxW} × ${pxH} px`;
    const line2 = `宽 ${pctW}% · 高 ${pctH}%`;
    ctx.font = '700 20px "Microsoft YaHei UI", "Microsoft YaHei", sans-serif';
    const line1Width = ctx.measureText(line1).width;
    ctx.font = '600 14px "Microsoft YaHei UI", "Microsoft YaHei", sans-serif';
    const line2Width = ctx.measureText(line2).width;
    const readoutWidth = Math.ceil(Math.max(line1Width, line2Width)) + 32;
    const readoutHeight = 64;
    const readoutX = clamp(screenBox.x, 8, Math.max(8, canvas.width - readoutWidth - 8));
    const aboveY = screenBox.y - readoutHeight - 14;
    const belowY = screenBox.y + screenBox.height + 14;
    const readoutY = clamp(
      aboveY >= 8 ? aboveY : belowY,
      8,
      Math.max(8, canvas.height - readoutHeight - 8)
    );

    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 5;
    traceRoundedRect(ctx, readoutX, readoutY, readoutWidth, readoutHeight, 10);
    ctx.fillStyle = 'rgba(12, 15, 21, 0.94)';
    ctx.fill();
    ctx.restore();
    traceRoundedRect(ctx, readoutX, readoutY, readoutWidth, readoutHeight, 10);
    ctx.strokeStyle = `rgba(${accentRgb}, 0.58)`;
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.font = '700 20px "Microsoft YaHei UI", "Microsoft YaHei", sans-serif';
    ctx.fillStyle = 'rgba(245, 248, 252, 0.98)';
    ctx.fillText(line1, readoutX + 16, readoutY + 28);
    ctx.font = '600 14px "Microsoft YaHei UI", "Microsoft YaHei", sans-serif';
    ctx.fillStyle = 'rgba(206, 218, 233, 0.86)';
    ctx.fillText(line2, readoutX + 16, readoutY + 49);
  }
  ctx.restore();
}

function beginPreviewPan(event) {
  const canvas = $('previewCanvas');
  previewDrag = null;
  previewHoverMode = null;
  previewPan = {
    pointerId: event.pointerId,
    startClientX: event.clientX,
    startClientY: event.clientY,
    startPanX: previewView.panX,
    startPanY: previewView.panY,
    moved: false
  };
  canvas.style.cursor = 'grabbing';
  if (canvas.setPointerCapture) {
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch (error) {
      // Pointer capture is best-effort.
    }
  }
  event.preventDefault();
  drawPreview();
  drawManipulationOverlay();
}

function updatePreviewPan(event) {
  if (!previewPan) return;
  const canvas = $('previewCanvas');
  const rect = canvas.getBoundingClientRect();
  const dx = ((event.clientX - previewPan.startClientX) / rect.width) * canvas.width;
  const dy = ((event.clientY - previewPan.startClientY) / rect.height) * canvas.height;
  if (Math.abs(dx) > 0.01 || Math.abs(dy) > 0.01) previewPan.moved = true;
  previewView.panX = previewPan.startPanX + dx;
  previewView.panY = previewPan.startPanY + dy;
  clampPreviewPan();
  drawPreview();
  drawManipulationOverlay();
}

function startPreviewDrag(event) {
  const canvas = $('previewCanvas');
  // M8c: a new press takes over 1:1 immediately; never wait for an old pulse.
  previewSnapPulse = null;
  const isPanShortcut = event.button === 1 || (event.button === 0 && (event.ctrlKey || event.metaKey));
  if (isPanShortcut) {
    if (previewView.zoom > 1.001) beginPreviewPan(event);
    return;
  }
  if (event.button !== 0) return;
  const point = previewWorldPoint(event);
  const box = previewBox();
  const mode = previewHitMode(point.x, point.y, box, previewTotalScale());
  if (!mode) {
    // At 100% the whole artwork fits, so dragging the empty background does
    // nothing. Once zoomed in, dragging empty background pans the camera.
    if (previewView.zoom > 1.001) {
      beginPreviewPan(event);
    }
    return;
  }
  previewPan = null;
  previewDrag = {
    mode,
    pointerId: event.pointerId,
    startX: point.x,
    startY: point.y,
    box,
    moved: false,
    guides: { x: null, y: null }
  };
  previewHoverMode = mode;
  canvas.style.cursor = mode === 'move' ? 'grabbing' : cursorForMode(mode);
  if (canvas.setPointerCapture) {
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch (error) {
      // Pointer capture is best-effort.
    }
  }
  event.preventDefault();
  drawManipulationOverlay();
}

function updatePreviewDrag(event) {
  if (!previewDrag) return;
  const canvas = $('previewCanvas');
  const point = previewWorldPoint(event);
  const { box, mode } = previewDrag;
  const dx = point.x - previewDrag.startX;
  const dy = point.y - previewDrag.startY;
  const moving = Math.abs(dx) > 0.01 || Math.abs(dy) > 0.01;
  if (moving) previewDrag.moved = true;
  const minWidth = 24;
  const minHeight = 14;
  const symmetric = box.symmetric;
  const allowSnap = !event.altKey;
  const canvasWidth = ART_WIDTH;
  const canvasHeight = ART_HEIGHT;
  const snapDistance = PREVIEW_SNAP_DISTANCE / previewTotalScale();
  let newX = box.x;
  let newY = box.y;
  let newWidth = box.width;
  let newHeight = box.height;
  let guides = { x: null, y: null };

  if (mode === 'move') {
    let rawX = clamp(box.x + dx, 0, canvasWidth - box.width);
    let rawY = box.y + dy;
    const verticalRange = previewVerticalRange(state.params);
    if (symmetric) {
      const minY = Math.max(0, canvasHeight * verticalRange.min - box.height / 2);
      const maxY = Math.min(
        canvasHeight - box.height,
        canvasHeight * verticalRange.max - box.height / 2
      );
      rawY = clamp(rawY, minY, maxY);
    } else {
      const minY = Math.max(0, canvasHeight * (1 - verticalRange.max) - box.height);
      rawY = clamp(rawY, minY, canvasHeight - box.height);
    }
    if (allowSnap) {
      const snapX = snapBoxPosition(rawX, box.width, canvasWidth, snapDistance);
      if (snapX) {
        rawX = snapX.position;
        guides.x = snapX.line;
      }
      const snapY = snapBoxPosition(rawY, box.height, canvasHeight, snapDistance);
      if (snapY) {
        rawY = snapY.position;
        guides.y = snapY.line;
      }
    }
    newX = rawX;
    newY = rawY;
  } else {
    if (mode.includes('e')) {
      newWidth = clamp(box.width + dx, minWidth, canvasWidth - box.x);
      if (allowSnap) {
        const snap = snapEdgeToLine(box.x + newWidth, canvasWidth, snapDistance);
        if (snap) {
          const candidate = clamp(snap.line - box.x, minWidth, canvasWidth - box.x);
          if (Math.abs(candidate - (snap.line - box.x)) < 0.01) {
            newWidth = candidate;
            guides.x = snap.line;
          }
        }
      }
    }
    if (mode.includes('w')) {
      newWidth = clamp(box.width - dx, minWidth, box.x + box.width);
      newX = box.x + box.width - newWidth;
      if (allowSnap) {
        const snap = snapEdgeToLine(newX, canvasWidth, snapDistance);
        if (snap) {
          const candidate = clamp(box.x + box.width - snap.line, minWidth, box.x + box.width);
          if (Math.abs(candidate - (box.x + box.width - snap.line)) < 0.01) {
            newWidth = candidate;
            newX = snap.line;
            guides.x = snap.line;
          }
        }
      }
    }
    if (symmetric) {
      const maxHalf = Math.min(box.center, canvasHeight - box.center);
      const maxHeight = Math.max(minHeight, 2 * maxHalf);
      if (mode.includes('n')) {
        newHeight = clamp(box.height - dy * 2, minHeight, maxHeight);
        if (allowSnap) {
          const snap = snapEdgeToLine(
            box.center - newHeight / 2,
            canvasHeight,
            snapDistance
          );
          if (snap) {
            const candidate = (box.center - snap.line) * 2;
            if (candidate >= minHeight && candidate <= maxHeight) {
              newHeight = candidate;
              guides.y = snap.line;
            }
          }
        }
      }
      if (mode.includes('s')) {
        newHeight = clamp(box.height + dy * 2, minHeight, maxHeight);
        if (allowSnap) {
          const snap = snapEdgeToLine(
            box.center + newHeight / 2,
            canvasHeight,
            snapDistance
          );
          if (snap) {
            const candidate = (snap.line - box.center) * 2;
            if (candidate >= minHeight && candidate <= maxHeight) {
              newHeight = candidate;
              guides.y = snap.line;
            }
          }
        }
      }
      newY = box.center - newHeight / 2;
    } else {
      if (mode.includes('n')) {
        newHeight = clamp(box.height - dy, minHeight, box.y + box.height);
        if (allowSnap) {
          const snap = snapEdgeToLine(
            box.y + box.height - newHeight,
            canvasHeight,
            snapDistance
          );
          if (snap) {
            const candidate = box.y + box.height - snap.line;
            if (candidate >= minHeight && candidate <= box.y + box.height) {
              newHeight = candidate;
              guides.y = snap.line;
            }
          }
        }
      }
      if (mode.includes('s')) {
        newHeight = clamp(box.height + dy, minHeight, canvasHeight - box.y);
        if (allowSnap) {
          const snap = snapEdgeToLine(
            box.y + newHeight,
            canvasHeight,
            snapDistance
          );
          if (snap) {
            const candidate = snap.line - box.y;
            if (candidate >= minHeight && candidate <= canvasHeight - box.y) {
              newHeight = candidate;
              guides.y = snap.line;
            }
          }
        }
      }
    }
  }

  previewDrag.guides = guides;

  if (mode === 'move' || mode.includes('e') || mode.includes('w')) {
    if (state.params.layoutMode === 'expand') {
      if (mode !== 'move' && (mode.includes('e') || mode.includes('w'))) {
        state.params.slotWidthPx = clamp(
          newWidth / Math.max(1, state.params.barCount) / (ART_HEIGHT / 1080),
          2,
          24
        );
      }
    } else if (mode !== 'move' && (mode.includes('e') || mode.includes('w'))) {
      state.params.widthScale = clamp(newWidth / ART_WIDTH, 0.05, 1);
    }

    // Round-trip back into horizontalAlign/horizontalMargin exactly the way
    // shared/visualizer.mjs reads them (margin as a share of the free gap), so
    // the block stays where it was dropped instead of snapping to the opposite
    // side.
    const freeX = Math.max(0, canvasWidth - newWidth);
    const nearCentre = freeX < 1 || Math.abs(newX - freeX / 2) < 0.5;
    if (nearCentre) {
      state.params.horizontalAlign = 'center';
      state.params.horizontalMargin = 0;
    } else if (newX < freeX / 2) {
      state.params.horizontalAlign = 'left';
      state.params.horizontalMargin = clamp(newX / freeX, 0, 0.45);
    } else {
      state.params.horizontalAlign = 'right';
      state.params.horizontalMargin = clamp((freeX - newX) / freeX, 0, 0.45);
    }
  }

  if (mode === 'move') {
    if (symmetric) {
      state.params.verticalPosition = clamp(
        (newY + box.height / 2) / ART_HEIGHT,
        SYMMETRIC_VERTICAL_MIN,
        SYMMETRIC_VERTICAL_MAX
      );
    } else {
      state.params.verticalPosition = clamp(
        1 - (newY + box.height) / ART_HEIGHT,
        0,
        SPECTRUM_VERTICAL_MAX
      );
    }
  } else if (mode.includes('n') || mode.includes('s')) {
    state.params.heightLimit = true;
    state.params.maxHeight = clamp(newHeight / ART_HEIGHT, 0.01, 1);
    if (!symmetric && mode.includes('s')) {
      state.params.verticalPosition = clamp(
        1 - (box.y + newHeight) / ART_HEIGHT,
        0,
        SPECTRUM_VERTICAL_MAX
      );
    }
  }

  drawPreview();
  drawManipulationOverlay();
}

function endPreviewDrag(event) {
  if (!previewDrag && !previewPan) return;
  const hadObjectDrag = Boolean(previewDrag);
  const snapped = Boolean(
    previewDrag &&
      previewDrag.guides &&
      (previewDrag.guides.x !== null || previewDrag.guides.y !== null)
  );
  const snapGuides = snapped
    ? { x: previewDrag.guides.x, y: previewDrag.guides.y }
    : null;
  const reduceMotion =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (snapGuides && !reduceMotion) {
    previewSnapPulse = { guides: snapGuides, startedAt: performance.now() };
  } else {
    previewSnapPulse = null;
  }
  previewDrag = null;
  previewPan = null;
  previewHoverMode = null;
  const canvas = $('previewCanvas');
  canvas.style.cursor = previewCursor(null);
  if (hadObjectDrag) {
    applyParamsToUI();
    debounceSaveState();
  }
  drawPreview();
  drawManipulationOverlay();
}

function updatePreviewHover(event) {
  if (previewDrag || !state.audio.buffer || (!state.bars && !state.envelope)) {
    return;
  }
  const canvas = $('previewCanvas');
  const point = previewWorldPoint(event);
  const mode = previewHitMode(point.x, point.y, previewBox(), previewTotalScale());
  previewHoverMode = mode;
  canvas.style.cursor = previewCursor(mode);
  drawManipulationOverlay();
}

function previewLoop() {
  drawPreview();
  drawManipulationOverlay();
  if (state.audio.buffer && !$('audioEl').paused) {
    updateTransport();
    const duration = state.audio.duration;
    if (duration > 0 && $('audioEl').currentTime >= duration - 0.03) {
      if (state.loop) {
        $('audioEl').currentTime = 0;
        $('audioEl').play().catch(() => {});
      } else {
        state.playing = false;
        updatePlayButton();
      }
    }
  }
  requestAnimationFrame(previewLoop);
}

/* ------------------------------------------------------------------ */
/* Parameter UI                                                        */
/* ------------------------------------------------------------------ */

const RANGE_CONFIG = {
  barCount: { key: 'barCount', decimals: 0, unit: '' },
  freqLow: { key: 'freqLow', decimals: 0, unit: 'Hz' },
  freqHigh: { key: 'freqHigh', decimals: 0, unit: 'Hz' },
  sensitivity: { key: 'sensitivity', decimals: 2, unit: '×' },
  attackMs: { key: 'attackMs', decimals: 0, unit: 'ms' },
  releaseMs: { key: 'releaseMs', decimals: 0, unit: 'ms' },
  barTransition: { key: 'barTransition', decimals: 2, unit: '' },
  highFrequencyGain: { key: 'highFrequencyGain', decimals: 2, unit: '' },
  responseTilt: { key: 'responseTilt', decimals: 1, unit: 'dB/oct' },
  responseGamma: { key: 'responseGamma', decimals: 2, unit: '' },
  responseGate: { key: 'responseGate', decimals: 1, unit: '%', percent: true },
  waveformWindow: { key: 'waveformWindow', decimals: 1, unit: 's' },
  syncOffsetMs: { key: 'syncOffsetMs', decimals: 0, unit: 'ms' },
  slotWidthPx: { key: 'slotWidthPx', decimals: 1, unit: 'px' },
  widthScale: { key: 'widthScale', decimals: 0, unit: '%', percent: true },
  barWidth: { key: 'barWidth', decimals: 0, unit: '%', percent: true },
  cornerRadius: { key: 'cornerRadius', decimals: 0, unit: 'px' },
  maxHeight: { key: 'maxHeight', decimals: 1, unit: '%', percent: true },
  verticalPosition: { key: 'verticalPosition', decimals: 0, unit: '%', percent: true },
  gradientAngle: { key: 'gradientAngle', decimals: 0, unit: '°' },
  opacity: { key: 'opacity', decimals: 0, unit: '%', percent: true }
};

function controlIsDisabled(key) {
  if (key === 'widthScale') return state.params.layoutMode === 'expand';
  if (key === 'slotWidthPx') return state.params.layoutMode !== 'expand';
  if (key === 'maxHeight') return state.params.heightLimit === false;
  return false;
}

function controlDisplayMeta(key) {
  if (key === 'barWidth') {
    if (state.params.fixedBarWidth) {
      return {
        value: Number(state.params.fixedBarWidthPx || 2.5),
        decimals: 1,
        unit: 'px'
      };
    }
    return { value: Number(state.params.barWidth) * 100, decimals: 0, unit: '%' };
  }
  const config = RANGE_CONFIG[key];
  let value = Number(state.params[config.key]);
  if (config.percent) value *= 100;
  return { value, decimals: config.decimals, unit: config.unit };
}

function formatNumericValue(value, decimals) {
  if (!Number.isFinite(value)) return '';
  const rounded = Number(value).toFixed(decimals);
  return Number(rounded) === 0 ? (0).toFixed(decimals) : rounded;
}

function controlLabelFor(key) {
  const input = $(`${key}Value`);
  const head = input ? input.closest('.control-head') : null;
  const label = head && head.querySelector('span:first-child');
  return label ? label.textContent.trim() || key : key;
}

function updateControlLabel(key) {
  const input = $(`${key}Value`);
  if (!input) return;
  const editor = input.closest('.value-editor');
  const unitEl = $(`${key}Unit`);
  const range = $(key);
  const label = controlLabelFor(key);
  const disabled = controlIsDisabled(key);

  input.disabled = disabled;
  input.classList.remove('is-invalid');
  if (range) range.setAttribute('aria-label', label);
  if (editor) editor.classList.toggle('is-disabled', disabled);

  if (key === 'maxHeight' && disabled) {
    input.value = '';
    input.placeholder = '无上限';
    input.title = '关闭高度上限后不可编辑';
    input.setAttribute('aria-label', `${label}数值（当前无上限）`);
    if (unitEl) unitEl.textContent = '';
    updateRangeFill(range);
    return;
  }

  const meta = controlDisplayMeta(key);
  input.placeholder = '';
  input.value = formatNumericValue(meta.value, meta.decimals);
  input.title = disabled
    ? '当前设置下不可编辑'
    : '直接输入数值，Enter 确认，Esc 取消，↑↓ 微调';
  input.setAttribute(
    'aria-label',
    `${label} 数值${meta.unit ? `，单位 ${meta.unit}` : ''}`
  );
  if (unitEl) unitEl.textContent = meta.unit || '';
  updateRangeFill(range);
}

function updateRangeFill(range) {
  if (!range || range.type !== 'range') return;
  const min = Number(range.min);
  const max = Number(range.max);
  const value = Number(range.value);
  if (!Number.isFinite(min) || !Number.isFinite(max) || !Number.isFinite(value) || max <= min) {
    return;
  }
  const percent = ((value - min) / (max - min)) * 100;
  range.style.setProperty('--range-fill', `${Math.max(0, Math.min(100, percent))}%`);
}

function parseNumericText(key, text) {
  let raw = String(text == null ? '' : text).trim();
  if (!raw) return NaN;
  if (/^[+-]?\d{1,3}(,\d{3})+(\.\d+)?$/.test(raw)) {
    raw = raw.replace(/,/g, '');
  } else {
    raw = raw.replace(/，/g, '.').replace(/,/g, '.');
  }
  if (key === 'freqLow' || key === 'freqHigh') {
    const kilo = raw.match(/^([+-]?(?:\d+(?:\.\d*)?|\.\d+))\s*k(?:hz)?$/i);
    if (kilo) {
      const value = Number(kilo[1]);
      return Number.isFinite(value) ? value * 1000 : NaN;
    }
  }
  raw = raw.replace(/\s*(?:db\/oct|db|oct|hz|khz|px|ms|s|%|％|×|x|°|度)\s*$/i, '');
  if (!raw) return NaN;
  const value = Number(raw);
  return Number.isFinite(value) ? value : NaN;
}

function normalizeRangeValue(key, rawValue) {
  const range = $(key);
  if (!range) return rawValue;
  const min = Number(range.min);
  const max = Number(range.max);
  const step = Number(range.step) || 1;
  let value = Math.min(max, Math.max(min, rawValue));
  if (step > 0) {
    value = min + Math.round((value - min) / step) * step;
    value = Math.min(max, Math.max(min, value));
  }
  return Number(value.toFixed(6));
}

function parameterNeedsDerive(key) {
  return [
    'barCount',
    'freqLow',
    'freqHigh',
    'sensitivity',
    'attackMs',
    'releaseMs',
    'barTransition',
    'highFrequencyGain',
    'responseTilt',
    'responseGamma',
    'responseGate'
  ].includes(key);
}

function applyNumericControlValue(key, displayValue) {
  const config = RANGE_CONFIG[key];
  if (!config || controlIsDisabled(key)) return null;
  if (!Number.isFinite(displayValue)) return null;

  let nextValue = displayValue;
  if (key === 'barWidth') {
    nextValue = state.params.fixedBarWidth ? displayValue : displayValue / 100;
  } else if (config.percent) {
    nextValue = displayValue / 100;
  }

  let value = normalizeRangeValue(key, nextValue);
  if (key === 'freqLow' && value >= state.params.freqHigh) {
    value = normalizeRangeValue(key, state.params.freqHigh - 100);
  }
  if (key === 'freqHigh' && value <= state.params.freqLow) {
    value = normalizeRangeValue(key, state.params.freqLow + 100);
  }

  if (key === 'barWidth' && state.params.fixedBarWidth) {
    state.params.fixedBarWidthPx = value;
  } else {
    state.params[config.key] = value;
  }
  const range = $(key);
  if (range) {
    range.value = String(value);
    updateRangeFill(range);
  }
  if (parameterNeedsDerive(key)) scheduleDerive();
  debounceSaveState();
  return value;
}

function numericStepDisplay(key) {
  const range = $(key);
  const step = range ? Number(range.step) || 1 : 1;
  if (key === 'barWidth') {
    return state.params.fixedBarWidth ? step : step * 100;
  }
  return RANGE_CONFIG[key].percent ? step * 100 : step;
}

function numericKeyFromInput(input) {
  return input && input.id ? input.id.replace(/Value$/, '') : '';
}

const numericEditSnapshots = new WeakMap();

function onNumericFocus(event) {
  const input = event.target;
  const key = numericKeyFromInput(input);
  numericEditSnapshots.set(input, {
    value:
      key === 'barWidth' && state.params.fixedBarWidth
        ? state.params.fixedBarWidthPx
        : state.params[key]
  });
  requestAnimationFrame(() => {
    if (document.activeElement === input) input.select();
  });
}

function onNumericInput(event) {
  const input = event.target;
  const key = numericKeyFromInput(input);
  if (!RANGE_CONFIG[key]) return;
  const raw = input.value;
  if (/^[+-]?\.?$/.test(raw.trim()) || raw.trim() === '') {
    input.classList.remove('is-invalid');
    return;
  }
  const parsed = parseNumericText(key, raw);
  if (!Number.isFinite(parsed)) {
    input.classList.add('is-invalid');
    return;
  }
  const applied = applyNumericControlValue(key, parsed);
  input.classList.toggle('is-invalid', applied === null);
}

function onNumericBlur(event) {
  const input = event.target;
  const key = numericKeyFromInput(input);
  if (!RANGE_CONFIG[key]) return;
  input.classList.remove('is-invalid');
  numericEditSnapshots.delete(input);
  updateControlLabel(key);
}

function onNumericKeyDown(event) {
  const input = event.target;
  const key = numericKeyFromInput(input);
  if (!RANGE_CONFIG[key]) return;

  if (event.key === 'Enter') {
    event.preventDefault();
    event.stopPropagation();
    input.blur();
    return;
  }

  if (event.key === 'Escape') {
    event.preventDefault();
    event.stopPropagation();
    const snapshot = numericEditSnapshots.get(input);
    if (snapshot) {
      if (key === 'barWidth' && state.params.fixedBarWidth) {
        state.params.fixedBarWidthPx = snapshot.value;
      } else {
        state.params[key] = snapshot.value;
      }
      const range = $(key);
      if (range) {
        range.value = String(snapshot.value);
        updateRangeFill(range);
      }
      if (parameterNeedsDerive(key)) scheduleDerive();
      debounceSaveState();
    }
    numericEditSnapshots.delete(input);
    updateControlLabel(key);
    input.classList.remove('is-invalid');
    input.blur();
    return;
  }

  if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
    event.preventDefault();
    event.stopPropagation();
    const multiplier = event.shiftKey ? 10 : event.altKey ? 0.1 : 1;
    const delta = numericStepDisplay(key) * multiplier;
    const parsed = parseNumericText(key, input.value);
    const meta = controlDisplayMeta(key);
    const base = Number.isFinite(parsed) ? parsed : meta.value;
    const next = base + (event.key === 'ArrowUp' ? delta : -delta);
    const applied = applyNumericControlValue(key, next);
    if (applied !== null) updateControlLabel(key);
    requestAnimationFrame(() => {
      if (document.activeElement === input) input.select();
    });
  }
}

function syncRangeControls() {
  for (const key of Object.keys(RANGE_CONFIG)) {
    const input = $(key);
    if (input) {
      input.value = String(state.params[key]);
      updateRangeFill(input);
    }
    updateControlLabel(key);
  }
}

function pinPageScroll() {
  if (document.documentElement.scrollTop) {
    document.documentElement.scrollTop = 0;
  }
  if (document.body.scrollTop) {
    document.body.scrollTop = 0;
  }
  if (window.scrollY) {
    window.scrollTo(0, 0);
  }
}

function currentScrollMemory() {
  const panel = document.querySelector('.panel-scroll');
  const sidebar = document.querySelector('.sidebar');
  return {
    panel: panel ? panel.scrollTop : 0,
    sidebar: sidebar ? sidebar.scrollTop : 0
  };
}

function restoreScrollMemory(memory) {
  const panel = document.querySelector('.panel-scroll');
  const sidebar = document.querySelector('.sidebar');
  const outerPanel = document.querySelector('.panel');
  const workspace = document.querySelector('.workspace');
  const apply = () => {
    if (panel) {
      panel.scrollTop = memory.panel;
    }
    if (sidebar) {
      sidebar.scrollTop = memory.sidebar;
    }
    if (outerPanel && outerPanel.scrollTop) {
      outerPanel.scrollTop = 0;
    }
    if (workspace && workspace.scrollTop) {
      workspace.scrollTop = 0;
    }
    pinPageScroll();
  };
  apply();
  requestAnimationFrame(apply);
  window.setTimeout(apply, 60);
  window.setTimeout(apply, 180);
}

function rememberControlScroll() {
  controlScrollMemory = currentScrollMemory();
}

function applyParamsToUI() {
  const scrollMemory = currentScrollMemory();
  state.params.verticalPosition =
    state.params.visualMode === 'waveform'
      ? clamp(state.params.verticalPosition, SYMMETRIC_VERTICAL_MIN, SYMMETRIC_VERTICAL_MAX)
      : state.params.shape === 'A'
        ? clamp(state.params.verticalPosition, 0, SPECTRUM_VERTICAL_MAX)
        : clamp(state.params.verticalPosition, SYMMETRIC_VERTICAL_MIN, SYMMETRIC_VERTICAL_MAX);
  syncRangeControls();
  const fixedBarWidth = state.params.fixedBarWidth === true;
  $('fixedBarWidth').checked = fixedBarWidth;
  const barWidthInput = $('barWidth');
  if (fixedBarWidth) {
    barWidthInput.min = '1';
    barWidthInput.max = '8';
    barWidthInput.step = '0.5';
    barWidthInput.value = String(state.params.fixedBarWidthPx || 2.5);
  } else {
    barWidthInput.min = '0.1';
    barWidthInput.max = '1';
    barWidthInput.step = '0.01';
    barWidthInput.value = String(state.params.barWidth);
  }
  updateControlLabel('barWidth');
  syncPressed('#modeControl [data-mode]', 'mode', state.params.visualMode);
  syncPressed('#shapeControl [data-shape]', 'shape', state.params.shape);
  syncPressed('#layoutControl [data-layout]', 'layout', state.params.layoutMode);
  const expanded = state.params.layoutMode === 'expand';
  $('slotWidthControl').classList.toggle('hidden', !expanded);
  $('slotWidthPx').disabled = !expanded;
  $('widthScale').disabled = expanded;
  syncPressed('#colorModeControl [data-color-mode]', 'colorMode', state.params.colorMode);
  syncPressed('#alignControl [data-align]', 'align', state.params.horizontalAlign);
  syncPressed(
    '#frequencyScaleControl [data-frequency-scale]',
    'frequencyScale',
    state.params.frequencyScale === 'linear' ? 'linear' : 'log'
  );
  if ($('frequencyScaleHint')) {
    $('frequencyScaleHint').textContent =
      state.params.frequencyScale === 'linear'
        ? '参考白柱 · 左疏右密'
        : '听感均匀 · 低频更细';
  }
  $('showBaseline').checked = Boolean(state.params.showBaseline);
  $('heightLimit').checked = state.params.heightLimit !== false;
  $('maxHeight').disabled = state.params.heightLimit === false;
  $('color1').value = state.params.color1;
  $('color1Hex').value = state.params.color1.toUpperCase();
  $('color2').value = state.params.color2;
  $('color2Hex').value = state.params.color2.toUpperCase();
  $('color1Dot').style.background = state.params.color1;
  $('color2Dot').style.background = state.params.color2;

  const solid = state.params.colorMode === 'solid';
  $('color2Row').classList.toggle('is-disabled', solid);
  $('color2').disabled = solid;
  $('color2Hex').disabled = solid;
  $('gradientAngleControl').classList.toggle('hidden', solid);

  updateShapeUI();
  restoreScrollMemory(scrollMemory);
}

function updateShapeUI() {
  const waveform = state.params.visualMode === 'waveform';
  const shape = state.params.shape;
  const isA = shape === 'A';
  $('shapeHint').textContent = waveform
    ? '波形围绕中心基线上下起伏，像播放器里的实时波形。'
    : isA
      ? '柱状从底部向上生长，适合搭配封面和标题。'
      : '柱状围绕画面中线上下对称生长，包围感和律动感更强。';
  $('verticalLabel').textContent = waveform || !isA ? '中心位置' : '底部距离';
  document.querySelectorAll('#shapeControl [data-shape]').forEach((button) => {
    button.disabled = waveform;
  });
  const input = $('verticalPosition');
  input.min = waveform || !isA ? String(SYMMETRIC_VERTICAL_MIN) : '0';
  input.max = waveform || !isA ? String(SYMMETRIC_VERTICAL_MAX) : String(SPECTRUM_VERTICAL_MAX);
  input.value = String(state.params.verticalPosition);
  updateControlLabel('verticalPosition');
}

function onRangeInput(event) {
  const key = event.target.id;
  const config = RANGE_CONFIG[key];
  if (!config) return;
  updateRangeFill(event.target);

  if (key === 'barWidth' && state.params.fixedBarWidth) {
    state.params.fixedBarWidthPx = Number(event.target.value);
    if (event.target) event.target.value = String(state.params.fixedBarWidthPx);
    updateControlLabel('barWidth');
    debounceSaveState();
    return;
  }

  let value = Number(event.target.value);
  if (key === 'freqLow' && value >= state.params.freqHigh) {
    value = state.params.freqHigh - 100;
    if (event.target) event.target.value = String(value);
  }
  if (key === 'freqHigh' && value <= state.params.freqLow) {
    value = state.params.freqLow + 100;
    if (event.target) event.target.value = String(value);
  }

  state.params[config.key] = value;
  updateControlLabel(key);

  if (parameterNeedsDerive(key)) {
    scheduleDerive();
  }

  debounceSaveState();
}

function setShape(shape) {
  if (shape !== 'A' && shape !== 'B') return;
  if (state.params.shape === shape) return;

  if (
    shape === 'B' &&
    (state.params.verticalPosition <= 0.45 || state.params.verticalPosition > 0.55)
  ) {
    state.params.verticalPosition = 0.5;
  } else if (shape === 'A' && state.params.verticalPosition > SPECTRUM_VERTICAL_MAX) {
    state.params.verticalPosition = 0.12;
  }

  state.params.shape = shape;
  $('verticalPosition').value = String(state.params.verticalPosition);
  applyParamsToUI();
  debounceSaveState();
}

function setVisualMode(mode) {
  const next = mode === 'waveform' ? 'waveform' : 'spectrum';
  if (state.params.visualMode === next) return;
  state.params.visualMode = next;
  if (
    next === 'waveform' &&
    (state.params.verticalPosition < 0.45 || state.params.verticalPosition > 0.55)
  ) {
    state.params.verticalPosition = 0.5;
  } else if (
    next === 'spectrum' &&
    state.params.shape === 'A' &&
    state.params.verticalPosition > SPECTRUM_VERTICAL_MAX
  ) {
    state.params.verticalPosition = 0.12;
  }
  applyParamsToUI();
  debounceSaveState();
}

function setLayoutMode(mode) {
  state.params.layoutMode = mode === 'expand' ? 'expand' : 'fit';
  applyParamsToUI();
  debounceSaveState();
}

function setColorMode(mode) {
  state.params.colorMode = mode === 'solid' ? 'solid' : 'gradient';
  applyParamsToUI();
  debounceSaveState();
}

function renderPalettes() {
  const grid = $('paletteGrid');
  if (!grid) return;
  grid.replaceChildren();
  for (const palette of COLOR_PALETTES) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'palette-chip';
    button.title = palette.name;
    button.setAttribute('aria-label', palette.name);
    button.style.background = `linear-gradient(135deg, ${palette.colors[0]}, ${palette.colors[1]})`;
    button.addEventListener('click', () => applyPalette(palette, button));
    grid.appendChild(button);
  }
}

function applyPalette(palette, button) {
  state.params.colorMode = 'gradient';
  state.params.color1 = palette.colors[0];
  state.params.color2 = palette.colors[1];
  applyParamsToUI();
  document.querySelectorAll('.palette-chip').forEach((chip) => {
    chip.classList.toggle('is-active', chip === button);
  });
  debounceSaveState();
  showToast(`已应用“${palette.name}”日推配色。`, 'success', 1800);
}

function setTheme(theme) {
  const next = THEMES.includes(theme) ? theme : 'graphite';
  // M6: mount the whole-page color cross-fade for one --duration-slow
  // window, then remove it so regular per-component transitions resume.
  const previous = document.documentElement.dataset.theme;
  if (previous && previous !== next && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const root = document.documentElement;
    root.classList.remove('theme-switching');
    void root.offsetWidth;
    root.classList.add('theme-switching');
    clearTimeout(state.themeSwitchTimer);
    state.themeSwitchTimer = setTimeout(() => root.classList.remove('theme-switching'), 260);
  }
  document.documentElement.dataset.theme = next;
  try {
    localStorage.setItem('spectrum.theme', next);
  } catch (error) {
    // Local storage is optional.
  }
  document.querySelectorAll('#themeGrid [data-theme]').forEach((button) => {
    const active = button.dataset.theme === next;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', active ? 'true' : 'false');
  });
}

function openSettings() {
  setTheme(document.documentElement.dataset.theme || 'graphite');
  openModalElement($('settingsModal'));
}

function closeSettings() {
  closeModalElement($('settingsModal'));
}

function setAlign(align) {
  if (!['left', 'center', 'right'].includes(align)) return;
  state.params.horizontalAlign = align;
  syncPressed('#alignControl [data-align]', 'align', align);
  debounceSaveState();
}

function setFrequencyScale(scale) {
  const next = scale === 'linear' ? 'linear' : 'log';
  if (state.params.frequencyScale === next) return;
  state.params.frequencyScale = next;
  applyParamsToUI();
  if (state.spectrogram) scheduleDerive();
  debounceSaveState();
}

function normalizeHex(value) {
  const hex = String(value || '').trim();
  if (/^#[0-9a-fA-F]{6}$/.test(hex)) {
    return hex.toLowerCase();
  }
  if (/^[0-9a-fA-F]{6}$/.test(hex)) {
    return `#${hex.toLowerCase()}`;
  }
  return null;
}

function onColorInput(key, value) {
  const hex = normalizeHex(value);
  if (!hex) return;
  state.params[key] = hex;
  $('color1Dot').style.background = state.params.color1;
  $('color2Dot').style.background = state.params.color2;
  document.querySelectorAll('.palette-chip.is-active').forEach((chip) => {
    chip.classList.remove('is-active');
  });
  debounceSaveState();
}

function resetParams() {
  state.params = { ...DEFAULT_PARAMS };
  state.currentPresetId = 'builtin-ambient';
  applyParamsToUI();
  $('presetSelect').value = 'builtin-ambient';
  deriveBars(true);
  debounceSaveState();
  showToast('已恢复默认参数。', 'success', 2200);
}

/* ------------------------------------------------------------------ */
/* Presets                                                             */
/* ------------------------------------------------------------------ */

function allPresets() {
  return [...BUILTIN_PRESETS, ...state.userPresets];
}

function populatePresetSelect() {
  const select = $('presetSelect');
  select.innerHTML = '';
  for (const preset of allPresets()) {
    const option = document.createElement('option');
    option.value = preset.id;
    option.textContent = preset.name;
    select.appendChild(option);
  }
  if (allPresets().some((preset) => preset.id === state.currentPresetId)) {
    select.value = state.currentPresetId;
  } else {
    select.value = allPresets()[0] ? allPresets()[0].id : '';
  }
}

function applyPreset(presetId) {
  const preset = allPresets().find((item) => item.id === presetId);
  if (!preset) return;
  state.params = { ...DEFAULT_PARAMS, ...preset.params };
  state.currentPresetId = preset.id;
  applyParamsToUI();
  deriveBars(true);
  debounceSaveState();
  setStatus(`已载入预设：${preset.name}`);
}

async function loadPresetsFromDisk() {
  try {
    const data = await window.api.loadPresets();
    state.userPresets = Array.isArray(data.userPresets) ? data.userPresets : [];
    populatePresetSelect();
    if (data.lastState && typeof data.lastState === 'object') {
      const { __presetId, ...lastParams } = data.lastState;
      state.params = { ...DEFAULT_PARAMS, ...lastParams };
      if (__presetId && allPresets().some((preset) => preset.id === __presetId)) {
        state.currentPresetId = __presetId;
      } else if (lastParams.visualMode === 'waveform') {
        state.currentPresetId = 'builtin-waveform';
      } else if (lastParams.heightLimit === false) {
        state.currentPresetId = 'builtin-dynamic';
      } else if (lastParams.horizontalAlign === 'left' && lastParams.showBaseline) {
        state.currentPresetId = 'builtin-player-strip';
      }
      applyParamsToUI();
    }
  } catch (error) {
    populatePresetSelect();
  }
}

function openPresetModal() {
  $('presetNameInput').value = '';
  openModalElement($('presetModal'));
  setTimeout(() => $('presetNameInput').focus(), 50);
}

function closePresetModal() {
  closeModalElement($('presetModal'));
}

async function saveCurrentPreset() {
  const name = $('presetNameInput').value.trim();
  if (!name) {
    showToast('给预设起一个名字。', 'error', 2200);
    return;
  }

  const preset = {
    id: `user-${Date.now()}`,
    name,
    builtin: false,
    params: { ...state.params }
  };
  state.userPresets.push(preset);
  state.currentPresetId = preset.id;
  populatePresetSelect();
  closePresetModal();
  await window.api.savePresets({
    userPresets: state.userPresets,
    lastState: persistedState()
  });
  showToast(`预设“${name}”已保存。`, 'success', 2400);
}

async function deleteCurrentPreset() {
  const preset = allPresets().find((item) => item.id === state.currentPresetId);
  if (!preset) return;
  if (preset.builtin) {
    showToast('内置预设不能删除，可以保存自己的预设。', 'error', 2600);
    return;
  }

  state.userPresets = state.userPresets.filter((item) => item.id !== preset.id);
  state.currentPresetId = 'builtin-ambient';
  populatePresetSelect();
  applyPreset('builtin-ambient');
  await window.api.savePresets({
    userPresets: state.userPresets,
    lastState: persistedState()
  });
  showToast('预设已删除。', 'success', 2200);
}

/* ------------------------------------------------------------------ */
/* Export                                                              */
/* ------------------------------------------------------------------ */

function currentExportDimensions() {
  const value = $('exportResolution').value;
  if (value === 'custom') {
    return {
      width: Math.round(Number($('customWidth').value) || 1920),
      height: Math.round(Number($('customHeight').value) || 1080)
    };
  }
  const [width, height] = value.split('x').map(Number);
  return { width, height };
}

function currentExportRange() {
  if ($('exportRange').value === 'full') {
    return { start: 0, end: state.audio.duration };
  }
  const start = clamp(Number($('rangeStart').value) || 0, 0, state.audio.duration);
  const end = clamp(
    Number($('rangeEnd').value) || state.audio.duration,
    start + 0.1,
    state.audio.duration
  );
  return { start, end };
}

function updateCompatNote() {
  const format = $('exportFormat').value;
  const note = $('compatNote');
  state.compatWarning = '';

  if (format === 'prores') {
    note.textContent =
      '兼容性：AE 2026 已验证 · PR 2023 待补测 · 剪映 11.9.3 实测不能加入时间线。';
    state.compatWarning =
      '你选择了 ProRes 4444。它适合 AE/PR 的高质量项目，但剪映 11.9.3 不支持这个透明 MOV。若要兼顾剪映，请改用 QTRLE。';
  } else if (format === 'png') {
    note.textContent =
      '兼容性：作为兜底格式，输出为逐帧 PNG，文件数量多、体积大，但几乎所有剪辑软件都能读取。';
  } else {
    note.textContent =
      '兼容性：AE 2026、剪映 11.9.3 已实测通过；PR 2023 在交付前补测。这是默认的通用透明格式。';
  }
}

function updateEstimate() {
  const format = $('exportFormat').value;
  const { width, height } = currentExportDimensions();
  const fps = Number($('exportFps').value) || 60;
  const range = currentExportRange();
  const duration = Math.max(0, range.end - range.start);
  const frameCount = Math.max(1, Math.round(duration * fps));
  const barCount = Math.max(1, state.barCount || state.params.barCount || 64);
  const totalPixels = width * height * frameCount;
  const estimate = $('estimate');

  let low = 0;
  let high = 0;
  if (format === 'qtrle') {
    low = totalPixels * 0.0005 * barCount;
    high = totalPixels * 0.004 * barCount;
  } else if (format === 'prores') {
    low = totalPixels * 0.008 * barCount;
    high = totalPixels * 0.018 * barCount;
  } else {
    const perFrameLow = width * height * 0.00002 * (barCount / 64);
    const perFrameHigh = width * height * 0.00006 * (barCount / 64);
    low = frameCount * perFrameLow;
    high = frameCount * perFrameHigh;
  }

  const sizeText =
    format === 'png'
      ? `约 <strong>${formatBytes(low)} – ${formatBytes(high)}</strong>（${frameCount} 张 PNG）`
      : `约 <strong>${formatBytes(low)} – ${formatBytes(high)}</strong>（${duration.toFixed(
          1
        )} 秒）`;
  estimate.innerHTML = `预估体积：${sizeText}。实际大小取决于画面复杂度，导出完成后以文件为准。`;

  const warnings = [];
  if (state.compatWarning) {
    warnings.push(state.compatWarning);
  }
  if (high > 800 * 1024 ** 2) {
    warnings.push(
      '这个规格的预估体积较大。可以降低帧率、减少柱子数量、缩短导出片段，或先导出一段测试。'
    );
  }
  const warning = $('exportWarning');
  warning.textContent = warnings.join(' ');
  warning.classList.toggle('hidden', warnings.length === 0);
}

function updateExportSummary() {
  updateCompatNote();
  updateEstimate();
  const format = $('exportFormat').value;
  $('formatHint').textContent =
    format === 'prores'
      ? '当前选择：MOV / ProRes 4444 + Alpha'
      : format === 'png'
        ? '当前选择：PNG 序列 + Alpha'
        : '当前选择：MOV / QTRLE + Alpha';
}

function openExportModal() {
  if (!state.bars || !state.audio.duration) {
    showToast('请先导入并分析音频。', 'error');
    return;
  }

  state.exportPath = null;
  $('outputPathText').textContent = '尚未选择输出位置';
  $('choosePathBtn').textContent = '选择输出位置';
  $('exportResult').classList.remove('is-visible');
  $('exportProgressWrap').classList.remove('is-active');
  $('exportStartBtn').disabled = false;
  $('exportCancelBtn').textContent = '取消';
  $('exportCloseBtn').disabled = false;
  $('exportFormat').disabled = false;
  $('exportResolution').disabled = false;
  $('exportFps').disabled = false;
  $('exportRange').disabled = false;
  $('choosePathBtn').disabled = false;
  $('customWidth').disabled = false;
  $('customHeight').disabled = false;
  $('rangeStart').disabled = false;
  $('rangeEnd').disabled = false;

  $('exportRange').value = 'full';
  $('rangeFields').classList.add('hidden');
  $('rangeStart').value = '0';
  $('rangeEnd').value = state.audio.duration.toFixed(1);
  $('exportResolution').value = '1920x1080';
  $('customResolution').classList.add('hidden');
  $('exportFps').value = '60';
  $('exportFormat').value = 'qtrle';

  openModalElement($('exportModal'));
  updateExportSummary();
  $('exportStartBtn').focus();
}

function closeExportModal() {
  if (state.exportBusy) {
    showToast('正在导出，请先取消或等待完成。', 'error', 2400);
    return;
  }
  closeModalElement($('exportModal'));
}

async function chooseExportPath() {
  const format = $('exportFormat').value;
  const base = state.audio.name.replace(/\.[^.]+$/, '') || 'spectrum';
  const path = await window.api.chooseExportPath({
    format,
    defaultName: `${base}-频谱`
  });
  if (!path) return;
  state.exportPath = path;
  state.lastExportPath = path;
  $('outputPathText').textContent = path;
}

async function startExport() {
  if (state.exportBusy) return;
  if (!state.bars) {
    showToast('频谱还没有准备好。', 'error');
    return;
  }
  if (state.params.visualMode === 'waveform' && !state.envelope) {
    showToast('波形数据还没有准备好。', 'error');
    return;
  }

  const format = $('exportFormat').value;
  if (!state.exportPath) {
    await chooseExportPath();
    if (!state.exportPath) return;
  }

  const { width, height } = currentExportDimensions();
  if (width < 320 || height < 180 || width > 7680 || height > 4320) {
    showToast('自定义分辨率超出范围。', 'error');
    return;
  }

  const fps = Number($('exportFps').value) || 60;
  const range = currentExportRange();
  const startFrame = Math.max(0, Math.round(range.start * state.analysis.fps));
  const frameCount = Math.max(1, Math.round((range.end - range.start) * fps));

  if (frameCount < 1) {
    showToast('导出片段太短。', 'error');
    return;
  }

  state.exportBusy = true;
  deriveBars();
  $('exportStartBtn').disabled = true;
  $('exportCancelBtn').textContent = '取消导出';
  $('exportCloseBtn').disabled = true;
  $('exportFormat').disabled = true;
  $('exportResolution').disabled = true;
  $('exportFps').disabled = true;
  $('exportRange').disabled = true;
  $('choosePathBtn').disabled = true;
  $('customWidth').disabled = true;
  $('customHeight').disabled = true;
  $('rangeStart').disabled = true;
  $('rangeEnd').disabled = true;
  $('exportProgressWrap').classList.add('is-active');
  $('exportResult').classList.remove('is-visible');
  $('exportProgressBar').style.transform = 'scaleX(0)';
  $('exportProgressText').textContent = '0%';
  $('exportProgressFrames').textContent = `0 / ${frameCount} 帧`;
  setStatus('正在导出透明视频');

  const request = {
    format,
    width,
    height,
    fps,
    startFrame,
    frameCount,
    barCount: state.barCount,
    analysisFps: state.analysis.fps || 60,
    bars: state.bars,
    envelope: state.envelope,
    envelopeRate: state.envelopeRate,
    params: { ...state.params },
    outputPath: state.exportPath
  };

  try {
    const result = await window.api.startExport(request);
    if (!result.ok) {
      state.exportBusy = false;
      $('exportStartBtn').disabled = false;
      $('exportCancelBtn').textContent = '取消';
      $('exportCloseBtn').disabled = false;
      $('exportProgressWrap').classList.remove('is-active');
      showToast(result.message || '导出启动失败。', 'error', 5000);
      setStatus('导出失败');
      return;
    }
    if (result.outputPath) {
      state.exportPath = result.outputPath;
      $('outputPathText').textContent = result.outputPath;
    }
  } catch (error) {
    state.exportBusy = false;
    $('exportStartBtn').disabled = false;
    $('exportCancelBtn').textContent = '取消';
    $('exportCloseBtn').disabled = false;
    $('exportProgressWrap').classList.remove('is-active');
    showToast(`导出启动失败：${error.message || error}`, 'error', 5000);
    setStatus('导出失败');
  }
}

async function cancelExport() {
  if (!state.exportBusy) {
    closeExportModal();
    return;
  }
  await window.api.cancelExport();
  $('exportProgressText').textContent = '正在取消…';
}

function onExportProgress(message) {
  const percent = clamp(Number(message.percent) || 0, 0, 100);
  // M8b: arm the progress block so its border/track enter the "working"
  // state on the first frame of a fresh export.
  $('exportProgressWrap').classList.add('is-active');
  $('exportProgressBar').style.transform = `scaleX(${percent / 100})`;
  $('exportProgressText').textContent = `${Math.round(percent)}%`;
  $('exportProgressFrames').textContent = `${message.frame || 0} / ${
    message.frameCount || 0
  } 帧`;
}

function onExportDone(message) {
  state.exportBusy = false;
  $('exportStartBtn').disabled = false;
  $('exportCancelBtn').textContent = '取消';
  $('exportCloseBtn').disabled = false;
  $('exportProgressWrap').classList.remove('is-active');
  // M8b: replay the icon pop each time a result lands.
  const result = $('exportResult');
  result.classList.remove('is-visible');
  void result.offsetWidth;
  result.classList.add('is-visible');
  $('resultPath').textContent = message.outputPath || state.exportPath || '';
  $('openFolderBtn').dataset.path = message.outputPath || state.exportPath || '';
  setStatus('导出完成');
  showToast('透明视频导出完成。', 'success', 3400);
}

function onExportError(message) {
  state.exportBusy = false;
  $('exportStartBtn').disabled = false;
  $('exportCancelBtn').textContent = '取消';
  $('exportCloseBtn').disabled = false;
  $('exportProgressWrap').classList.remove('is-active');
  $('exportResult').classList.remove('is-visible');
  setStatus('导出失败');
  showToast(`导出失败：${message.message || '未知错误'}`, 'error', 6000);
}

function onExportCancelled() {
  state.exportBusy = false;
  $('exportStartBtn').disabled = false;
  $('exportCancelBtn').textContent = '取消';
  $('exportCloseBtn').disabled = false;
  $('exportProgressWrap').classList.remove('is-active');
  $('exportResult').classList.remove('is-visible');
  setStatus('导出已取消');
  showToast('导出已取消。', 'info', 2600);
}

/* ------------------------------------------------------------------ */
/* Event wiring                                                        */
/* ------------------------------------------------------------------ */

function wireEvents() {
  $('importBtn').addEventListener('click', importAudioFromDialog);
  $('emptyImportBtn').addEventListener('click', importAudioFromDialog);
  $('changeAudioBtn').addEventListener('click', importAudioFromDialog);
  $('settingsBtn').addEventListener('click', openSettings);
  $('settingsCloseBtn').addEventListener('click', closeSettings);
  $('settingsCloseBtnFoot').addEventListener('click', closeSettings);
  $('settingsModal').addEventListener('click', (event) => {
    if (event.target === $('settingsModal')) {
      closeSettings();
    }
  });
  document.querySelectorAll('#themeGrid [data-theme]').forEach((button) => {
    button.addEventListener('click', () => setTheme(button.dataset.theme));
  });
  $('exportBtn').addEventListener('click', openExportModal);
  $('playBtn').addEventListener('click', togglePlay);
  $('panelResetBtn').addEventListener('click', resetParams);
  $('resetBtn').addEventListener('click', resetParams);

  const previewCanvas = $('previewCanvas');
  previewCanvas.addEventListener('pointerdown', startPreviewDrag);
  previewCanvas.addEventListener('pointermove', (event) => {
    if (previewPan) {
      updatePreviewPan(event);
    } else if (previewDrag) {
      updatePreviewDrag(event);
    } else {
      updatePreviewHover(event);
    }
  });
  previewCanvas.addEventListener('pointerup', endPreviewDrag);
  previewCanvas.addEventListener('pointercancel', endPreviewDrag);
  previewCanvas.addEventListener('pointerleave', () => {
    if (!previewDrag && !previewPan) {
      previewHoverMode = null;
      previewCanvas.style.cursor = previewCursor(null);
      drawManipulationOverlay();
    }
  });
  previewCanvas.addEventListener(
    'wheel',
    (event) => {
      if (!event.deltaY) return;
      event.preventDefault();
      if (previewDrag || previewPan) return;
      const factor = event.deltaY < 0 ? PREVIEW_ZOOM_STEP : 1 / PREVIEW_ZOOM_STEP;
      zoomPreviewBy(factor, canvasPoint(event));
    },
    { passive: false }
  );
  if ($('zoomInBtn')) {
    $('zoomInBtn').addEventListener('click', () => zoomPreviewBy(PREVIEW_ZOOM_STEP));
  }
  if ($('zoomOutBtn')) {
    $('zoomOutBtn').addEventListener('click', () => zoomPreviewBy(1 / PREVIEW_ZOOM_STEP));
  }
  if ($('zoomResetBtn')) {
    $('zoomResetBtn').addEventListener('click', resetPreviewView);
  }

  $('seek').addEventListener('input', (event) => {
    if (!state.audio.duration) return;
    const percent = Number(event.target.value) / 1000;
    $('audioEl').currentTime = percent * state.audio.duration;
    updateTransport();
  });

  $('loopBtn').addEventListener('click', () => {
    state.loop = !state.loop;
    $('audioEl').loop = state.loop;
    $('loopBtn').classList.toggle('is-active', state.loop);
  });

  document.querySelectorAll('#shapeControl [data-shape]').forEach((button) => {
    button.addEventListener('click', () => setShape(button.dataset.shape));
  });

  document.querySelectorAll('#modeControl [data-mode]').forEach((button) => {
    button.addEventListener('click', () => setVisualMode(button.dataset.mode));
  });

  document.querySelectorAll('#layoutControl [data-layout]').forEach((button) => {
    button.addEventListener('click', () => setLayoutMode(button.dataset.layout));
  });

  document.querySelectorAll('#colorModeControl [data-color-mode]').forEach((button) => {
    button.addEventListener('click', () => setColorMode(button.dataset.colorMode));
  });

  document.querySelectorAll('#alignControl [data-align]').forEach((button) => {
    button.addEventListener('click', () => setAlign(button.dataset.align));
  });

  document.querySelectorAll('#frequencyScaleControl [data-frequency-scale]').forEach((button) => {
    button.addEventListener('click', () => setFrequencyScale(button.dataset.frequencyScale));
  });

  $('showBaseline').addEventListener('change', (event) => {
    state.params.showBaseline = event.target.checked;
    debounceSaveState();
  });

  for (const id of ['fixedBarWidth', 'heightLimit']) {
    $(id).addEventListener('pointerdown', rememberControlScroll);
    $(id).addEventListener('mousedown', rememberControlScroll);
  }
  const panelScrollEl = document.querySelector('.panel-scroll');
  const sidebarScrollEl = document.querySelector('.sidebar');
  if (panelScrollEl) {
    panelScrollEl.addEventListener('pointerdown', rememberControlScroll, true);
    panelScrollEl.addEventListener('mousedown', rememberControlScroll, true);
  }
  if (sidebarScrollEl) {
    sidebarScrollEl.addEventListener('pointerdown', rememberControlScroll, true);
    sidebarScrollEl.addEventListener('mousedown', rememberControlScroll, true);
  }

  $('heightLimit').addEventListener('change', (event) => {
    const top = currentScrollMemory();
    state.params.heightLimit = event.target.checked;
    applyParamsToUI();
    restoreScrollMemory(top);
    debounceSaveState();
  });

  $('fixedBarWidth').addEventListener('change', (event) => {
    const top = currentScrollMemory();
    state.params.fixedBarWidth = event.target.checked;
    applyParamsToUI();
    restoreScrollMemory(top);
    debounceSaveState();
  });

  for (const key of Object.keys(RANGE_CONFIG)) {
    const input = $(key);
    if (input) {
      input.addEventListener('input', onRangeInput);
    }
    const numericInput = $(`${key}Value`);
    if (numericInput) {
      numericInput.addEventListener('focus', onNumericFocus);
      numericInput.addEventListener('input', onNumericInput);
      numericInput.addEventListener('blur', onNumericBlur);
      numericInput.addEventListener('keydown', onNumericKeyDown);
    }
  }

  $('color1').addEventListener('input', (event) => {
    $('color1Hex').value = event.target.value.toUpperCase();
    onColorInput('color1', event.target.value);
  });
  $('color2').addEventListener('input', (event) => {
    $('color2Hex').value = event.target.value.toUpperCase();
    onColorInput('color2', event.target.value);
  });
  $('color1Hex').addEventListener('change', (event) => {
    const hex = normalizeHex(event.target.value);
    if (!hex) {
      event.target.value = state.params.color1.toUpperCase();
      return;
    }
    $('color1').value = hex;
    event.target.value = hex.toUpperCase();
    onColorInput('color1', hex);
  });
  $('color2Hex').addEventListener('change', (event) => {
    const hex = normalizeHex(event.target.value);
    if (!hex) {
      event.target.value = state.params.color2.toUpperCase();
      return;
    }
    $('color2').value = hex;
    event.target.value = hex.toUpperCase();
    onColorInput('color2', hex);
  });

  $('presetSelect').addEventListener('change', (event) => {
    applyPreset(event.target.value);
  });
  $('savePresetBtn').addEventListener('click', openPresetModal);
  $('deletePresetBtn').addEventListener('click', deleteCurrentPreset);
  $('presetCloseBtn').addEventListener('click', closePresetModal);
  $('presetCancelBtn').addEventListener('click', closePresetModal);
  $('presetConfirmBtn').addEventListener('click', saveCurrentPreset);
  $('presetNameInput').addEventListener('keydown', (event) => {
    if (event.key === 'Enter') saveCurrentPreset();
    if (event.key === 'Escape') closePresetModal();
  });

  $('exportCloseBtn').addEventListener('click', closeExportModal);
  $('exportCancelBtn').addEventListener('click', cancelExport);
  $('exportStartBtn').addEventListener('click', startExport);
  $('choosePathBtn').addEventListener('click', chooseExportPath);
  $('openFolderBtn').addEventListener('click', async () => {
    const target = $('openFolderBtn').dataset.path;
    if (target) {
      await window.api.showItem(target);
    }
  });

  $('exportFormat').addEventListener('change', () => {
    state.exportPath = null;
    $('outputPathText').textContent = '尚未选择输出位置';
    $('choosePathBtn').textContent =
      $('exportFormat').value === 'png' ? '选择输出文件夹' : '选择输出位置';
    updateExportSummary();
  });
  $('exportResolution').addEventListener('change', () => {
    const custom = $('exportResolution').value === 'custom';
    $('customResolution').classList.toggle('hidden', !custom);
    updateEstimate();
  });
  $('customWidth').addEventListener('input', updateEstimate);
  $('customHeight').addEventListener('input', updateEstimate);
  $('exportFps').addEventListener('change', updateEstimate);
  $('exportRange').addEventListener('change', () => {
    const custom = $('exportRange').value === 'custom';
    $('rangeFields').classList.toggle('hidden', !custom);
    if (custom) {
      $('rangeEnd').value = state.audio.duration.toFixed(1);
    }
    updateEstimate();
  });
  $('rangeStart').addEventListener('input', updateEstimate);
  $('rangeEnd').addEventListener('input', updateEstimate);

  $('audioEl').addEventListener('play', () => {
    state.playing = true;
    updatePlayButton();
  });
  $('audioEl').addEventListener('pause', () => {
    state.playing = false;
    updatePlayButton();
  });
  $('audioEl').addEventListener('ended', () => {
    if (state.loop) {
      $('audioEl').currentTime = 0;
      $('audioEl').play().catch(() => {});
    } else {
      state.playing = false;
      updatePlayButton();
    }
  });

  window.addEventListener('dragover', (event) => {
    event.preventDefault();
    document.body.classList.add('is-dragging');
  });
  window.addEventListener('dragleave', (event) => {
    if (!event.relatedTarget) {
      document.body.classList.remove('is-dragging');
    }
  });
  window.addEventListener('drop', async (event) => {
    event.preventDefault();
    document.body.classList.remove('is-dragging');
    const file = event.dataTransfer.files && event.dataTransfer.files[0];
    if (!file) return;
    if (!isAudioFile(file)) {
      showToast('请拖入音频文件（MP3 / WAV / FLAC / M4A）。', 'error');
      return;
    }
    try {
      const filePath = window.api.getPathForFile(file);
      const data = new Uint8Array(await file.arrayBuffer());
      await loadAudio({ name: file.name, path: filePath, data });
    } catch (error) {
      showToast(`无法读取拖入的文件：${error.message || error}`, 'error', 4200);
    }
  });

  window.addEventListener('keydown', (event) => {
    const tag = document.activeElement ? document.activeElement.tagName : '';
    const editing = ['INPUT', 'SELECT', 'TEXTAREA'].includes(tag);
    if (event.code === 'Space' && !editing) {
      event.preventDefault();
      togglePlay();
    }
    if ((event.ctrlKey || event.metaKey) && !editing) {
      if (event.key === '0') {
        event.preventDefault();
        resetPreviewView();
      } else if (event.key === '=' || event.key === '+') {
        event.preventDefault();
        zoomPreviewBy(PREVIEW_ZOOM_STEP);
      } else if (event.key === '-' || event.key === '_') {
        event.preventDefault();
        zoomPreviewBy(1 / PREVIEW_ZOOM_STEP);
      }
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'o') {
      event.preventDefault();
      importAudioFromDialog();
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'e') {
      event.preventDefault();
      openExportModal();
    }
    if (event.key === 'Escape') {
      if (!$('presetModal').classList.contains('hidden')) closePresetModal();
      else if (!$('exportModal').classList.contains('hidden')) closeExportModal();
      else if (!$('settingsModal').classList.contains('hidden')) closeSettings();
    }
  });

  window.api.onExportProgress(onExportProgress);
  window.api.onExportDone(onExportDone);
  window.api.onExportError(onExportError);
  window.api.onExportCancelled(onExportCancelled);

  initSegThumbs();
  initPreviewViewport();
  initSectionFolds();
  initSliderPulses();
}

/* ------------------------------------------------------------------ */
/* Boot                                                                */
/* ------------------------------------------------------------------ */

async function boot() {
  wireEvents();
  let savedTheme = 'graphite';
  try {
    savedTheme = localStorage.getItem('spectrum.theme') || 'graphite';
  } catch (error) {
    // Local storage is optional.
  }
  setTheme(savedTheme);
  renderPalettes();
  applyParamsToUI();
  updatePreviewViewUI();
  populatePresetSelect();
  await loadPresetsFromDisk();
  populatePresetSelect();
  setStatus('准备就绪 · 导入一首音乐开始');

  try {
    const info = await window.api.appInfo();
    $('appVersion').textContent = `v${info.version}`;
  } catch (error) {
    // The version label is non-essential.
  }

  requestAnimationFrame(previewLoop);
}

/* ------------------------------------------------------------------ */
/* M4 first-paint safety net: segmented thumbs after DOM is interactive */
/* ------------------------------------------------------------------ */

window.addEventListener('load', () => {
  syncAllSegThumbs();
});

boot().catch((error) => {
  showToast(`启动失败：${error.message || error}`, 'error', 6000);
});
