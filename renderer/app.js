import { mapBars, computeAmpEnvelope, ampScaleForFrame } from '../shared/spectrum.mjs';
import { computeLayout, drawSpectrum, drawWaveform } from '../shared/visualizer.mjs';
import { computeDemoBars, DEMO_BAR_COUNT } from '../shared/demo.mjs';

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
  ampEnabled: false,
  ampSource: 'low',
  ampLowCutoff: 160,
  ampSensitivity: 1.2,
  ampThreshold: 0.05,
  ampAttackMs: 20,
  ampReleaseMs: 300,
  ampIntensity: 0.6,
  ampScaleMin: 1,
  ampScaleMax: 1.3,
  ampAnchor: 'bottom',
  ampScaleBaseline: false,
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
  { name: '樱粉', colors: ['#F7A8C0', '#FB7299'] },
  { name: '青柠', colors: ['#A8E6B8', '#07C160'] },
  { name: '暖沙', colors: ['#E8D5B7', '#B98C68'] }
];

const THEMES = [
  'graphite',
  'bili',
  'wechat',
  'amber',
  'paper',
  'paper-blue',
  'paper-sage',
  'paper-slate',
  'paper-lilac',
  'abyss',
  'cobalt',
  'crimson'
];

// Appearance: an explicit saved theme (localStorage 'spectrum.theme') always
// wins. Without one, 'auto' follows the OS appearance and maps dark to the
// default dark palette (graphite) and light to the default light palette (paper).
const THEME_STORAGE_KEY = 'spectrum.theme';
const THEME_MODE_AUTO = 'auto';
const AUTO_DARK_THEME = 'graphite';
const AUTO_LIGHT_THEME = 'paper';
const DARK_SYSTEM_QUERY = '(prefers-color-scheme: dark)';

// Beta channel/version (independent of package.json "version" = 0.1.0, which
// stays untouched for the stable release). The About panel and update checks
// key off these.
const BUILD_CHANNEL = 'beta';
const BUILD_VERSION = 'b0.7.4';
const GITHUB_REPO_URL = 'https://github.com/wb48105574/adi-silhouette';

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
  }
];

const state = {
  params: { ...DEFAULT_PARAMS },
  demoMode: 'ambient',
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
  ampEnv: null,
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
  // Beta 7：ampScale 是每帧派生值（ampEnv+帧号决定），绝不持久化。
  const { ampScale, ...persistParams } = state.params;
  return { ...persistParams, __presetId: state.currentPresetId };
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
  setDemoMode('audio');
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
  // Beta 7 鼓点缩放：与 mapBars 同一 60fps 分析缓存层，参数变化时整体
  // 重算一次（O(frames×512)），预览与导出只查表。
  state.ampEnv =
    params.ampEnabled === true
      ? computeAmpEnvelope(
          state.spectrogram,
          state.analysis.frameCount,
          state.analysis.binCount,
          params,
          state.analysis.fps || 60
        )
      : null;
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
  // Beta 7：每帧查表得到缩放倍率，写进 params 传给绘制层（O(1)，不进
  // 持久化快照——ampScale 是派生值，由 ampEnv + 帧号决定）。amp 关闭时
  // 显式清空，保证关闭态走 scale=1 的旧路径。drawDemo（无音频演示）不缩放。
  const nowMs = $('audioEl').currentTime + offset;
  if (state.params.ampEnabled === true && state.ampEnv) {
    const fpsForAmp = state.analysis.fps || 60;
    state.params.ampScale = ampScaleForFrame(state.ampEnv, nowMs * fpsForAmp, state.params);
  } else {
    state.params.ampScale = undefined;
  }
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

let demoParamsCache = null;
let ambientDemoParamsCache = null;
let resetPopoverTrigger = null;
let closeChoiceUnsub = null;
let closeChoicePending = false;

function getDemoParams() {
  return getAmbientDemoParams();
}

function getAmbientDemoParams() {
  if (!ambientDemoParamsCache) {
    const ambient = BUILTIN_PRESETS.find((preset) => preset.id === 'builtin-ambient');
    ambientDemoParamsCache = normalizeAmpParams({
      ...DEFAULT_PARAMS,
      ...(ambient ? ambient.params : {})
    });
    ambientDemoParamsCache.ampEnabled = false;
  }
  return ambientDemoParamsCache;
}

function getPresetDemoParams() {
  return { ...state.params, ampEnabled: false };
}

function setDemoMode(mode) {
  const next = mode === 'preset' || mode === 'audio' ? mode : 'ambient';
  state.demoMode = next;
  const wrap = $('previewWrap');
  if (wrap) wrap.dataset.demoMode = next;
}

function drawDemo() {
  const t = (performance.now() - demoStart) / 1000;

  // Beta 0.7.3: ambient mode is decoupled from the selected preset; preset mode
  // follows the live params after an explicit user preset switch. Demo never
  // enables amp scaling and never writes params/presets.
  const presetMode = state.demoMode === 'preset';
  const params = presetMode ? getPresetDemoParams() : getAmbientDemoParams();
  const count = presetMode
    ? Math.min(128, Math.max(8, Math.round(Number(params.barCount) || DEMO_BAR_COUNT)))
    : DEMO_BAR_COUNT;
  drawSpectrum(
    previewContext,
    ART_WIDTH,
    ART_HEIGHT,
    computeDemoBars(t, count),
    0,
    count,
    params
  );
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
  opacity: { key: 'opacity', decimals: 0, unit: '%', percent: true },
  ampLowCutoff: { key: 'ampLowCutoff', decimals: 0, unit: 'Hz' },
  ampSensitivity: { key: 'ampSensitivity', decimals: 2, unit: '×' },
  ampThreshold: { key: 'ampThreshold', decimals: 0, unit: '%', percent: true },
  ampAttackMs: { key: 'ampAttackMs', decimals: 0, unit: 'ms' },
  ampReleaseMs: { key: 'ampReleaseMs', decimals: 0, unit: 'ms' },
  ampIntensity: { key: 'ampIntensity', decimals: 0, unit: '%', percent: true },
  ampScaleMin: { key: 'ampScaleMin', decimals: 2, unit: '×' },
  ampScaleMax: { key: 'ampScaleMax', decimals: 2, unit: '×' }
};

function controlIsDisabled(key) {
  if (key === 'widthScale') return state.params.layoutMode === 'expand';
  if (key === 'slotWidthPx') return state.params.layoutMode !== 'expand';
  if (key === 'maxHeight') return state.params.heightLimit === false;
  if (key.startsWith('amp') && key !== 'ampEnabled') {
    return state.params.ampEnabled !== true;
  }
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
    'responseGate',
    'ampEnabled',
    'ampSource',
    'ampLowCutoff',
    'ampSensitivity',
    'ampThreshold',
    'ampAttackMs',
    'ampReleaseMs',
    'ampIntensity',
    'ampScaleMin',
    'ampScaleMax'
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
  // Beta 7 鼓点缩放：scaleMin 不允许越过 scaleMax（留 0.05 余量），反之亦然。
  if (key === 'ampScaleMin' && value > state.params.ampScaleMax) {
    value = normalizeRangeValue(key, state.params.ampScaleMax - 0.05);
  }
  if (key === 'ampScaleMax' && value < state.params.ampScaleMin) {
    value = normalizeRangeValue(key, state.params.ampScaleMin + 0.05);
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

  // Beta 7 鼓点缩放：启用开关、低频/全频段与锚点分段选中态。
  $('ampEnabled').checked = state.params.ampEnabled === true;
  syncPressed('#ampSourceControl [data-amp-source]', 'ampSource', state.params.ampSource);
  syncPressed('#ampAnchorControl [data-amp-anchor]', 'ampAnchor', state.params.ampAnchor);
  syncPressed(
    '#ampBaselineControl [data-amp-baseline]',
    'ampBaseline',
    state.params.ampScaleBaseline === true ? 'true' : 'false'
  );
  document.querySelectorAll('.amp-dependent').forEach((el) => {
    const disabled = state.params.ampEnabled !== true;
    el.classList.toggle('is-disabled', disabled);
    el.querySelectorAll('input, button').forEach((input) => {
      input.disabled = disabled;
    });
  });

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

function openResetPopover(sourceButton) {
  const popover = $('resetPopover');
  if (!popover || !sourceButton) return;
  if (popover.classList.contains('is-open') && resetPopoverTrigger === sourceButton) {
    return;
  }
  closeResetPopover();
  resetPopoverTrigger = sourceButton;
  popover.dataset.resetSource = sourceButton.id === 'panelResetBtn' ? 'panel' : 'sidebar';
  // Positioning is handled by CSS anchor positioning via data-reset-source.
  openModalElement(popover);
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      const confirmBtn = $('resetConfirmBtn');
      if (confirmBtn && !popover.classList.contains('hidden')) {
        confirmBtn.focus({ preventScroll: true });
      }
    });
  });
}

function closeResetPopover(options = {}) {
  const popover = $('resetPopover');
  if (!popover || popover.classList.contains('hidden')) return;
  if (!options.restoreFocus) {
    modalReturnFocus.delete(popover);
  }
  closeModalElement(popover);
  resetPopoverTrigger = null;
  setTimeout(() => {
    if (popover.classList.contains('hidden')) popover.dataset.resetSource = '';
  }, 240);
}

function positionResetPopover(sourceButton) {
  // No-op: CSS anchor positioning handles placement.
}

function showCloseChoiceModal() {
  if (closeChoicePending) return;
  closeChoicePending = true;
  const remember = $('closeChoiceRemember');
  if (remember) remember.checked = true;
  openModalElement($('closeChoiceModal'));
  requestAnimationFrame(() => {
    const hideBtn = $('closeChoiceHideBtn');
    if (hideBtn) hideBtn.focus({ preventScroll: true });
  });
}

function hideCloseChoiceModal() {
  closeChoicePending = false;
  closeModalElement($('closeChoiceModal'));
}

async function resolveCloseChoice(action) {
  const modal = $('closeChoiceModal');
  const remember = $('closeChoiceRemember') ? $('closeChoiceRemember').checked === true : false;
  if (modal && modal.classList.contains('hidden') && action !== 'cancel') {
    return;
  }
  hideCloseChoiceModal();
  try {
    if (window.api && typeof window.api.resolveCloseChoice === 'function') {
      await window.api.resolveCloseChoice({ action, remember });
    }
  } catch (error) {
    // Main process owns the final close decision.
  }
}

function bindCloseRequestedHandler() {
  if (closeChoiceUnsub || !window.api || typeof window.api.onCloseRequested !== 'function') return;
  closeChoiceUnsub = window.api.onCloseRequested(() => {
    showCloseChoiceModal();
  });
}

function confirmResetPopover() {
  const trigger = resetPopoverTrigger;
  closeResetPopover({ restoreFocus: false });
  resetParams();
  if (trigger && typeof trigger.focus === 'function') {
    trigger.focus({ preventScroll: true });
  }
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
  // Beta 7 鼓点缩放：滑杆侧的 scaleMin/scaleMax 交叉约束（与数值输入一致）。
  if (key === 'ampScaleMin' && value > state.params.ampScaleMax) {
    value = state.params.ampScaleMax - 0.05;
    if (event.target) event.target.value = String(value);
  }
  if (key === 'ampScaleMax' && value < state.params.ampScaleMin) {
    value = state.params.ampScaleMin + 0.05;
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
  showToast(`已应用推荐配色“${palette.name}”。`, 'success', 1800);
}

const systemDarkQuery = window.matchMedia(DARK_SYSTEM_QUERY);
let savedThemeChoice = null; // last explicit user choice, null while following the system

function themeMode() {
  return savedThemeChoice ? 'manual' : THEME_MODE_AUTO;
}

function systemPreferredTheme() {
  return systemDarkQuery.matches ? AUTO_DARK_THEME : AUTO_LIGHT_THEME;
}

function isThemeSwitchingInstant() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function applyTheme(theme, transition) {
  const next = THEMES.includes(theme) ? theme : AUTO_DARK_THEME;
  const root = document.documentElement;
  root.dataset.themeMode = themeMode();
  // M6: mount the whole-page color cross-fade for one --duration-slow
  // window, then remove it so regular per-component transitions resume.
  // The first paint, reduced-motion users and system auto switches get no fade.
  const previous = root.dataset.theme;
  root.classList.remove('theme-switching');
  if (transition === 'manual' && previous && previous !== next && !isThemeSwitchingInstant()) {
    void root.offsetWidth;
    root.classList.add('theme-switching');
    clearTimeout(state.themeSwitchTimer);
    state.themeSwitchTimer = setTimeout(() => root.classList.remove('theme-switching'), 260);
  }
  root.dataset.theme = next;
  document.querySelectorAll('#themeGrid [data-theme]').forEach((button) => {
    const active = button.dataset.theme === next;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', active ? 'true' : 'false');
  });
  syncThemeModeUI();
}

function syncThemeModeUI() {
  const following = themeMode() === THEME_MODE_AUTO;
  const toggle = $('followSystemTheme');
  if (toggle) toggle.checked = following;
  const status = $('themeModeStatus');
  if (status) {
    const activeName = systemDarkQuery.matches ? '默认深色 · 石板蓝灰' : '默认浅色 · 冷白蓝灰';
    status.textContent = following
      ? `正在跟随系统外观：当前为「${activeName}」。`
      : '已手动选择主题。打开此开关可改为跟随系统外观。';
  }
}

function chooseTheme(theme) {
  if (!THEMES.includes(theme)) return;
  savedThemeChoice = theme;
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch (error) {
    // Local storage is optional.
  }
  applyTheme(theme, 'manual');
}

function setFollowSystem(enabled) {
  if (enabled) {
    savedThemeChoice = null;
    try {
      localStorage.removeItem(THEME_STORAGE_KEY);
    } catch (error) {
      // Local storage is optional.
    }
    applyTheme(systemPreferredTheme(), 'manual');
  } else {
    // Leaving auto pins the palette that is on screen right now as the choice.
    chooseTheme(document.documentElement.dataset.theme || AUTO_DARK_THEME);
  }
}

function initTheme() {
  let saved = null;
  try {
    saved = localStorage.getItem(THEME_STORAGE_KEY);
  } catch (error) {
    // Local storage is optional.
  }
  savedThemeChoice = THEMES.includes(saved) ? saved : null;
  // The very first palette goes in without a cross-fade.
  applyTheme(savedThemeChoice || systemPreferredTheme(), 'boot');
  const onSystemChange = () => {
    if (!savedThemeChoice) applyTheme(systemPreferredTheme(), 'auto');
    else syncThemeModeUI();
  };
  if (typeof systemDarkQuery.addEventListener === 'function') {
    systemDarkQuery.addEventListener('change', onSystemChange);
  } else if (typeof systemDarkQuery.addListener === 'function') {
    systemDarkQuery.addListener(onSystemChange);
  }
}

function openSettings() {
  syncThemeModeUI();
  activateSettingsPanel('appearance');
  refreshSettingsUI();
  openModalElement($('settingsModal'));
}

function closeSettings() {
  closeModalElement($('settingsModal'));
}

/* ------------------------------------------------------------------ */
/* Settings panels & persistence (Beta 7)                              */
/* ------------------------------------------------------------------ */

// In-memory mirror of the persisted settings (source of truth is main process).
const settingsState = {
  defaultExportDir: '',
  presetsDir: '',
  autoUpdateCheck: true,
  suppressUpdatePrompts: false,
  systemVideosDir: '',
  systemUserDataDir: '',
  effectivePresetsDir: ''
};

let currentAppInfo = null;
const rollbackState = {
  versions: [],
  loaded: false,
  busy: false,
  progress: null
};
const updateInstallerState = {
  result: null,
  busy: false,
  progress: null
};

function currentReleaseTag() {
  if (BUILD_CHANNEL === 'beta' || BUILD_CHANNEL === 'alpha') return BUILD_VERSION;
  return (currentAppInfo && currentAppInfo.version) || '0.1.0';
}

function activateSettingsPanel(panel) {
  const name = ['appearance', 'storage', 'update', 'about'].includes(panel) ? panel : 'appearance';
  document.querySelectorAll('.settings-nav-item').forEach((button) => {
    const active = button.dataset.panel === name;
    button.setAttribute('aria-selected', active ? 'true' : 'false');
    button.classList.toggle('is-active', active);
  });
  document.querySelectorAll('.settings-panel').forEach((section) => {
    const active = section.dataset.panel === name;
    section.classList.remove('is-entering');
    section.hidden = !active;
    section.classList.toggle('is-active', active);
    if (active) {
      // Force reflow so repeated tab switches restart the enter animation.
      void section.offsetWidth;
      section.classList.add('is-entering');
    }
  });
}

function formatPathLabel(dir, fallback) {
  const value = dir || fallback || '';
  return value || '系统默认';
}

async function refreshSettingsUI() {
  try {
    const settings = await window.api.getSettings();
    settingsState.defaultExportDir = settings.defaultExportDir || '';
    settingsState.presetsDir = settings.presetsDir || '';
    settingsState.autoUpdateCheck = settings.autoUpdateCheck !== false;
    settingsState.suppressUpdatePrompts = settings.suppressUpdatePrompts === true;
    settingsState.systemVideosDir = settings.systemVideosDir || '';
    settingsState.systemUserDataDir = settings.systemUserDataDir || '';
    settingsState.effectivePresetsDir = settings.effectivePresetsDir || '';
  } catch (error) {
    // Non-essential; keep last known values.
  }
  const exportDir = $('exportDirText');
  exportDir.textContent = formatPathLabel(settingsState.defaultExportDir, settingsState.systemVideosDir);
  exportDir.title = settingsState.defaultExportDir || settingsState.systemVideosDir || '';
  const presetsDir = $('presetsDirText');
  presetsDir.textContent = formatPathLabel(settingsState.presetsDir, settingsState.systemUserDataDir);
  presetsDir.title = settingsState.presetsDir || settingsState.systemUserDataDir || '';
  $('autoUpdateCheck').checked = settingsState.autoUpdateCheck;
  hideStorageWarning();
  refreshRollbacks();
}

function showStorageWarning(message) {
  const warning = $('storageWarning');
  if (!message) {
    warning.classList.add('hidden');
    warning.textContent = '';
    return;
  }
  warning.textContent = message;
  warning.classList.remove('hidden');
}

function hideStorageWarning() {
  showStorageWarning('');
}

function rollbackPhaseLabel(progress) {
  const labels = {
    prepare: '正在准备下载',
    download: '正在下载安装包',
    verify: '正在校验 SHA-256',
    extract: '正在解压安装包',
    ready: '下载完成，准备切换',
    restart: '正在重启并切换版本',
    error: '回滚失败'
  };
  return labels[progress && progress.phase] || '正在处理';
}

function formatRollbackBytes(bytes) {
  const value = Number(bytes);
  if (!Number.isFinite(value) || value <= 0) return '0 MB';
  if (value >= 1024 * 1024) return `${(value / (1024 * 1024)).toFixed(1)} MB`;
  if (value >= 1024) return `${Math.round(value / 1024)} KB`;
  return `${Math.round(value)} B`;
}

function updateRollbackProgressUI(progress) {
  const box = $('rollbackProgress');
  if (!box || !progress) return;
  box.classList.remove('hidden');
  box.dataset.phase = progress.phase || '';
  box.classList.toggle('is-error', progress.phase === 'error');
  const percent = Math.max(0, Math.min(100, Math.round(Number(progress.percent) || 0)));
  $('rollbackProgressTitle').textContent = `${rollbackPhaseLabel(progress)} · ${progress.label || progress.version || '版本切换'}`;
  $('rollbackProgressPercent').textContent = `${percent}%`;
  $('rollbackProgressBar').style.width = `${percent}%`;
  let detail = '';
  if (progress.phase === 'download' && progress.total && progress.bytes != null) {
    detail = `${formatRollbackBytes(progress.bytes)} / ${formatRollbackBytes(progress.total)} · 来自 GitHub 已发布版本`;
  } else if (progress.phase === 'error') {
    detail = progress.error || '请稍后重试。';
  } else if (progress.phase === 'verify') {
    detail = '正在核对文件完整性…';
  } else if (progress.phase === 'extract') {
    detail = '正在准备要切换到的版本…';
  } else if (progress.phase === 'ready' || progress.phase === 'restart') {
    detail = '应用即将关闭并自动重新打开所选版本，预设和设置会保留。';
  } else {
    detail = '从 GitHub 获取已发布版本…';
  }
  $('rollbackProgressDetail').textContent = detail;
}

function hideRollbackProgress() {
  const box = $('rollbackProgress');
  if (!box) return;
  box.classList.add('hidden');
  box.classList.remove('is-error');
  box.dataset.phase = '';
  if ($('rollbackProgressBar')) $('rollbackProgressBar').style.width = '0%';
}

function handleRollbackProgress(progress) {
  if (!rollbackState.busy || !progress) return;
  rollbackState.progress = { ...(rollbackState.progress || {}), ...progress };
  updateRollbackProgressUI(rollbackState.progress);
  if (progress.phase !== 'error' && progress.label) {
    $('rollbackStatus').textContent = `${progress.label} · ${rollbackPhaseLabel(progress)}`;
  }
}

function rollbackEntryIsCurrent(entry) {
  if (!entry) return false;
  if (entry.version === BUILD_VERSION) return true;
  // A beta build has its own build version (0.7.2) while package.json stays
  // at the stable release number (0.1.0). Only a non-beta build should treat
  // that stable package version as the currently running version.
  return !['beta', 'alpha'].includes(BUILD_CHANNEL)
    && Boolean(currentAppInfo && entry.version === currentAppInfo.version);
}

function renderRollbacks() {
  const list = $('rollbackList');
  list.textContent = '';
  if (!rollbackState.versions.length) {
    const empty = document.createElement('div');
    empty.className = 'rollback-empty';
    empty.textContent =
      '暂无可回滚的已发布版本。点「刷新列表」从 GitHub 重新读取。';
    list.appendChild(empty);
    return;
  }
  for (const entry of rollbackState.versions) {
    const row = document.createElement('div');
    row.className = 'rollback-item';
    const info = document.createElement('div');
    info.className = 'rollback-info';
    const title = document.createElement('div');
    title.className = 'rollback-title';
    title.textContent = entry.label || entry.version;
    if (rollbackEntryIsCurrent(entry)) {
      const current = document.createElement('span');
      current.className = 'rollback-current';
      current.textContent = '当前版本';
      title.appendChild(current);
    }
    const sub = document.createElement('div');
    sub.className = 'rollback-sub';
    sub.textContent = '从 GitHub 下载并切换到这一版，保留你的预设与设置';
    info.append(title, sub);
    const action = document.createElement('button');
    action.type = 'button';
    action.className = 'btn btn-soft rollback-action';
    action.dataset.rollbackVersion = entry.version;
    action.textContent = rollbackEntryIsCurrent(entry) ? '使用中' : '回滚到此版本';
    action.disabled = rollbackEntryIsCurrent(entry) || rollbackState.busy;
    action.addEventListener('click', () => startRollback(entry, action));
    row.append(info, action);
    list.appendChild(row);
  }
}

async function refreshRollbacks(force = false) {
  const status = $('rollbackStatus');
  if (!status) return;
  if (!window.api || typeof window.api.listRollbacks !== 'function') {
    rollbackState.versions = [];
    rollbackState.loaded = true;
    renderRollbacks();
    status.textContent = '当前版本不支持回滚到已发布版本。';
    return;
  }
  if (rollbackState.busy) return;
  rollbackState.progress = null;
  hideRollbackProgress();
  status.textContent = force ? '正在从 GitHub 刷新已发布版本…' : '正在从 GitHub 读取已发布版本…';
  try {
    const result = await window.api.listRollbacks({
      currentRelease: currentReleaseTag(),
      force: force === true
    });
    if (result && result.ok === false) {
      rollbackState.versions = [];
      rollbackState.loaded = true;
      renderRollbacks();
      status.textContent = result.error || '暂时无法读取 GitHub 已发布版本。';
      return;
    }
    rollbackState.versions = (result && result.versions) || [];
    rollbackState.loaded = true;
    renderRollbacks();
    status.textContent = rollbackState.versions.length
      ? `找到 ${rollbackState.versions.length} 个 GitHub 已发布版本。`
      : '没有找到其他已发布版本。';
  } catch (error) {
    rollbackState.versions = [];
    rollbackState.loaded = true;
    renderRollbacks();
    status.textContent = '暂时无法读取 GitHub 已发布版本：' + (error?.message || error || '未知错误');
  }
}

async function startRollback(entry, button) {
  if (rollbackState.busy || rollbackEntryIsCurrent(entry)) return;
  if (!window.api || typeof window.api.startRollback !== 'function') {
    $('rollbackStatus').textContent = '当前版本不支持回滚到旧版本。';
    return;
  }
  openRollbackModal(entry);
}

function showRollbackModalError(message) {
  const box = $('rollbackModalError');
  if (!box) return;
  if (!message) {
    box.textContent = '';
    box.classList.add('hidden');
    return;
  }
  box.textContent = message;
  box.classList.remove('hidden');
}

function openRollbackModal(entry) {
  const modal = $('rollbackModal');
  modal.dataset.rollbackVersion = entry.version;
  $('rollbackModalSub').textContent = `回滚到 ${entry.label || `版本 ${entry.version}`}`;
  const suppress = $('rollbackModalSuppress');
  suppress.checked = true;
  showRollbackModalError('');
  const confirmBtn = $('rollbackModalConfirmBtn');
  confirmBtn.disabled = false;
  confirmBtn.textContent = '回滚到此版本';
  openModalElement(modal);
}

function closeRollbackModal(force = false) {
  if (rollbackState.busy && !force) return;
  const modal = $('rollbackModal');
  modal.dataset.rollbackVersion = '';
  showRollbackModalError('');
  closeModalElement(modal);
}

async function confirmRollbackFromModal() {
  if (rollbackState.busy) return;
  const modal = $('rollbackModal');
  const version = modal.dataset.rollbackVersion || '';
  if (!version) {
    closeRollbackModal();
    return;
  }
  if (!window.api || typeof window.api.startRollback !== 'function') {
    showRollbackModalError('当前版本不支持回滚到旧版本。');
    return;
  }
  const suppressUpdatePrompts = $('rollbackModalSuppress').checked === true;
  const entry = rollbackState.versions.find((item) => item.version === version);
  const label = (entry && entry.label) || `版本 ${version}`;
  rollbackState.busy = true;
  rollbackState.progress = {
    phase: 'prepare',
    percent: 1,
    version,
    label
  };
  showRollbackModalError('');
  closeRollbackModal(true);
  renderRollbacks();
  if ($('rollbackRefreshBtn')) $('rollbackRefreshBtn').disabled = true;
  updateRollbackProgressUI(rollbackState.progress);
  $('rollbackStatus').textContent = `${label} · 正在准备下载…`;
  try {
    const result = await window.api.startRollback({
      version,
      suppressUpdatePrompts,
      currentRelease: currentReleaseTag()
    });
    if (!result || !result.ok) {
      rollbackState.busy = false;
      const message = (result && result.error) || '回滚启动失败，请稍后重试。';
      rollbackState.progress = { phase: 'error', percent: 0, version, label, error: message };
      updateRollbackProgressUI(rollbackState.progress);
      if ($('rollbackRefreshBtn')) $('rollbackRefreshBtn').disabled = false;
      renderRollbacks();
      $('rollbackStatus').textContent = message;
      return;
    }
    settingsState.suppressUpdatePrompts = result.suppressUpdatePrompts === true ? true : suppressUpdatePrompts;
    const resultLabel = result.label || label;
    rollbackState.progress = {
      ...(rollbackState.progress || {}),
      phase: 'restart',
      percent: 96,
      version,
      label: resultLabel
    };
    updateRollbackProgressUI(rollbackState.progress);
    $('rollbackStatus').textContent = `${resultLabel} 已下载并校验完成，正在重启并切换版本…`;
    showToast(`${resultLabel} 已准备完成，正在重新打开应用…`, 'success', 3000);
  } catch (error) {
    rollbackState.busy = false;
    rollbackState.progress = {
      phase: 'error',
      percent: 0,
      version,
      label,
      error: String((error && error.message) || error || '未知错误')
    };
    updateRollbackProgressUI(rollbackState.progress);
    if ($('rollbackRefreshBtn')) $('rollbackRefreshBtn').disabled = false;
    renderRollbacks();
    const message = '回滚启动失败：' + (error?.message || error || '未知错误');
    $('rollbackStatus').textContent = message;
  }
}

async function openRollbackFolder() {
  try {
    const result = await window.api.openRollbackFolder();
    $('rollbackStatus').textContent = result && result.ok
      ? '已打开回滚文件夹。把旧版便携包解压到这里后，点「刷新列表」。'
      : (result && result.error) || '无法打开回滚文件夹。';
  } catch (error) {
    $('rollbackStatus').textContent =
      '无法打开回滚文件夹：' + (error?.message || error || '未知错误');
  }
}

async function chooseAndSetExportDir() {
  const result = await window.api.chooseSettingsDirectory();
  if (!result || result.canceled) return;
  if (!result.ok) {
    showStorageWarning(result.error || '无法使用该路径。');
    return;
  }
  const set = await window.api.setExportDir(result.path);
  if (!set.ok) {
    showStorageWarning(set.error || '无法保存该位置。');
    return;
  }
  settingsState.defaultExportDir = set.defaultExportDir || '';
  refreshSettingsUI();
  showToast('已更新默认导出位置。', 'success', 2200);
}

async function clearExportDir() {
  const set = await window.api.setExportDir('');
  if (set.ok) {
    settingsState.defaultExportDir = '';
    refreshSettingsUI();
    showToast('默认导出位置已恢复为系统默认。', 'success', 2200);
  }
}

async function chooseAndSetPresetsDir() {
  const result = await window.api.chooseSettingsDirectory();
  if (!result || result.canceled) return;
  if (!result.ok) {
    showStorageWarning(result.error || '无法使用该路径。');
    return;
  }
  const set = await window.api.setPresetsDir(result.path);
  if (!set.ok) {
    showStorageWarning(set.error || '无法更改预设保存位置。');
    return;
  }
  settingsState.presetsDir = set.presetsDir || '';
  refreshSettingsUI();
  showToast('预设保存位置已更改，现有预设已迁移。', 'success', 2600);
}

async function clearPresetsDir() {
  const set = await window.api.setPresetsDir('');
  if (set.ok) {
    settingsState.presetsDir = '';
    refreshSettingsUI();
    showToast('预设保存位置已恢复为默认。', 'success', 2200);
  }
}

/* ------------------------------------------------------------------ */
/* Beta 0.7.1: uninstall entry (About panel)                           */
/* ------------------------------------------------------------------ */

// The uninstaller itself lives in the installer build (t2). The renderer only
// reads installMode from appInfo(), asks for confirmation and calls
// window.api.uninstallApp({ keepUserData }). It never deletes files itself.
const uninstallState = { available: false, busy: false };

function refreshUninstallEntry(info) {
  const hint = $('uninstallHint');
  const button = $('uninstallOpenBtn');
  if (!hint || !button) return;
  const hasApi = typeof window.api?.uninstallApp === 'function';
  const mode = info?.installMode;
  const hasUninstaller = info?.hasUninstaller === true;
  if (hasUninstaller && hasApi) {
    uninstallState.available = true;
    hint.textContent = mode === 'installed'
      ? '仅移除 ADI Silhouette 程序，是否保留个人数据由你在下一步选择。'
      : '当前为免安装版。卸载会移除程序所在文件夹；确认后会再次询问，个人数据可选择保留。';
    button.classList.remove('hidden');
    button.disabled = false;
    return;
  }
  uninstallState.available = false;
  button.disabled = true;
  button.classList.add('hidden');
  if (mode === 'portable') {
    hint.textContent = '当前为免安装版，未找到卸载程序。直接删除程序文件夹即可，个人数据可按需保留。';
  } else if (!hasApi) {
    hint.textContent = '当前版本未提供卸载接口。免安装版请直接删除程序文件夹；安装版可通过 Windows“设置 → 应用”卸载。';
  } else {
    hint.textContent = '未检测到可用的卸载程序。请通过 Windows“设置 → 应用”卸载，或直接删除程序文件夹。';
  }
}

function showUninstallError(message) {
  const box = $('uninstallError');
  if (!box) return;
  if (!message) {
    box.classList.add('hidden');
    box.textContent = '';
    return;
  }
  box.textContent = message;
  box.classList.remove('hidden');
}

function openUninstallDialog() {
  if (!uninstallState.available) {
    showToast('当前环境未检测到可用的卸载程序。', 'info', 3200);
    return;
  }
  $('uninstallKeep').checked = true;
  $('uninstallDelete').checked = false;
  showUninstallError('');
  const confirmBtn = $('uninstallConfirmBtn');
  confirmBtn.disabled = false;
  confirmBtn.textContent = '确认卸载';
  openModalElement($('uninstallModal'));
}

function closeUninstallDialog() {
  if (uninstallState.busy) return;
  closeModalElement($('uninstallModal'));
  showUninstallError('');
}

async function confirmUninstall() {
  if (uninstallState.busy) return;
  showUninstallError('');
  const api = window.api;
  if (typeof api?.uninstallApp !== 'function') {
    showUninstallError('当前版本未提供卸载接口，无法在应用内启动卸载。请通过 Windows“设置 → 应用”卸载，或直接删除程序文件夹。');
    return;
  }
  const keepUserData = !$('uninstallDelete').checked;
  const confirmBtn = $('uninstallConfirmBtn');
  uninstallState.busy = true;
  confirmBtn.disabled = true;
  confirmBtn.textContent = '正在启动卸载程序…';
  try {
    const result = await api.uninstallApp({ keepUserData });
    const started = result && (result.started === true || result.ok === true);
    if (result && result.cancelled === true) {
      // The user dismissed an OS prompt / chose not to continue: nothing changed.
      uninstallState.busy = false;
      confirmBtn.disabled = false;
      confirmBtn.textContent = '确认卸载';
      return;
    }
    if (!started) {
      uninstallState.busy = false;
      confirmBtn.disabled = false;
      confirmBtn.textContent = '确认卸载';
      showUninstallError(
        `${result?.error || '无法启动卸载程序，请稍后重试。'} 也可以关闭应用后，通过系统“设置 → 应用”卸载。`
      );
      return;
    }
    // The main process quits the app once the uninstaller starts. Release the
    // busy lock anyway so cancel / Esc stay usable if the exit is delayed.
    uninstallState.busy = false;
    confirmBtn.disabled = true;
    confirmBtn.textContent = '卸载程序已启动';
    showToast('卸载程序已启动，ADI Silhouette 即将退出。', 'success', 3600);
  } catch (error) {
    uninstallState.busy = false;
    confirmBtn.disabled = false;
    confirmBtn.textContent = '确认卸载';
    const detail = error && error.message ? error.message : '接口不可用';
    showUninstallError(
      `无法启动卸载程序（${detail}）。请重试，或通过 Windows“设置 → 应用”手动卸载。`
    );
  }
}

// Update-check status machine (Beta 7). Non-blocking: no dialog while checking;
// only a gentle non-modal prompt when a newer release is found.
async function checkForUpdatesNow(silent) {
  const status = $('updateStatusText');
  const button = $('checkUpdateBtn');
  status.textContent = '正在检查更新…';
  button.disabled = true;
  try {
    // Beta 0.7.3: manual check merges beta/stable candidates and reports the
    // higher published version. Startup auto-check keeps the current channel.
    const api = window.api;
    let result;
    if (!silent && typeof api.checkUpdate === 'function') {
      const [beta, stable] = await Promise.all([
        api.checkUpdate('beta', BUILD_VERSION),
        api.checkUpdate('stable', undefined)
      ]);
      result = pickBestUpdateResult([beta, stable]);
    } else {
      const currentVersion =
        BUILD_CHANNEL === 'beta' || BUILD_CHANNEL === 'alpha'
          ? BUILD_VERSION
          : undefined;
      result = await api.checkUpdate(BUILD_CHANNEL, currentVersion);
    }
    if (!result.ok || result.offline) {
      status.textContent = '当前无法检查更新，请稍后再试。';
      return;
    }
    if (result.upToDate || !result.found) {
      status.textContent = result.message || '已是最新发布版本。';
      return;
    }
    const latest = result.latestVersion || '';
    status.textContent = latest ? `发现新版本 ${latest}。` : (result.message || '发现新版本。');
    if (!silent) {
      promptUpdate({ ...result, latestVersion: latest, message: status.textContent });
    }
  } catch (error) {
    status.textContent = '检查更新失败，稍后重试。';
  } finally {
    button.disabled = false;
  }
}

function normalizeVersionParts(value) {
  const text = String(value || '').trim().replace(/^[vab](?=\d)/i, '');
  const match = text.match(/^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?/);
  if (!match) return null;
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    prerelease: match[4] ? match[4].split('.') : []
  };
}

function compareVersionStrings(a, b) {
  const pa = normalizeVersionParts(a);
  const pb = normalizeVersionParts(b);
  if (!pa || !pb) return String(a || '').localeCompare(String(b || ''));
  for (const key of ['major', 'minor', 'patch']) {
    if (pa[key] !== pb[key]) return pa[key] > pb[key] ? 1 : -1;
  }
  const aPre = pa.prerelease;
  const bPre = pb.prerelease;
  if (aPre.length === 0 && bPre.length === 0) return 0;
  if (aPre.length === 0) return 1;
  if (bPre.length === 0) return -1;
  const len = Math.max(aPre.length, bPre.length);
  for (let i = 0; i < len; i++) {
    const ai = aPre[i];
    const bi = bPre[i];
    if (ai == null) return -1;
    if (bi == null) return 1;
    const an = /^\d+$/.test(ai) ? Number(ai) : null;
    const bn = /^\d+$/.test(bi) ? Number(bi) : null;
    if (an !== null && bn !== null) {
      if (an !== bn) return an > bn ? 1 : -1;
      continue;
    }
    if (an !== null) return -1;
    if (bn !== null) return 1;
    if (ai !== bi) return ai > bi ? 1 : -1;
  }
  return 0;
}

function pickBestUpdateResult(results) {
  const list = (results || []).filter(Boolean);
  // `found` means a published release exists, not that it is newer than the
  // running build. Stable checks use the package version, so an up-to-date
  // 0.1.0 release is returned with found=true *and* upToDate=true. Only
  // actually-newer candidates may win a manual check; otherwise a Beta 0.7.3
  // build would wrongly report "发现新版本 0.1.0".
  const found = list.filter(
    (item) => item.ok && !item.offline && item.found && !item.upToDate && item.latestVersion
  );
  if (found.length > 0) {
    found.sort((a, b) => compareVersionStrings(b.latestVersion, a.latestVersion));
    const best = found[0];
    return { ...best, message: `发现新版本 ${best.latestVersion}。` };
  }
  const ok = list.find((item) => item.ok && !item.offline);
  if (ok) {
    return { ...ok, found: false, upToDate: true, message: '已是最新发布版本。' };
  }
  const offline = list.find((item) => item.offline || item.ok === false);
  return offline || { ok: false, offline: true, message: '当前无法检查更新，请稍后再试。' };
}

function updateInstallerPhaseLabel(phase) {
  const labels = {
    connecting: '正在连接新版下载器',
    prepare: '正在准备下载新版下载器',
    downloader: '正在下载新版下载器',
    verify: '正在校验新版下载器',
    ready: '下载完成，正在启动新版下载器',
    error: '下载失败'
  };
  return labels[phase] || '正在准备下载';
}

function formatUpdateBytes(bytes) {
  const value = Number(bytes);
  if (!Number.isFinite(value) || value <= 0) return '0 KB';
  if (value >= 1024 * 1024) return `${(value / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(value / 1024))} KB`;
}

function showUpdateModalError(message) {
  const box = $('updateModalError');
  if (!box) return;
  if (!message) {
    box.textContent = '';
    box.classList.add('hidden');
    return;
  }
  box.textContent = message;
  box.classList.remove('hidden');
}

function hideUpdateInstallerProgress() {
  const box = $('updateModalProgress');
  if (!box) return;
  box.classList.add('hidden');
  box.dataset.phase = '';
  if ($('updateProgressBar')) $('updateProgressBar').style.width = '0%';
  if ($('updateProgressPercent')) $('updateProgressPercent').textContent = '0%';
}

function updateInstallerProgressUI(progress) {
  const box = $('updateModalProgress');
  if (!box || !progress) return;
  box.classList.remove('hidden');
  box.dataset.phase = progress.phase || '';
  const percent = Math.max(0, Math.min(100, Math.round(Number(progress.percent) || 0)));
  $('updateProgressTitle').textContent = updateInstallerPhaseLabel(progress.phase);
  $('updateProgressPercent').textContent = `${percent}%`;
  $('updateProgressBar').style.width = `${percent}%`;
  let detail = '';
  if (progress.phase === 'connecting' || progress.phase === 'prepare') {
    detail = '正在连接 GitHub 官方发布页…';
  } else if (progress.phase === 'downloader') {
    const received = formatUpdateBytes(progress.received ?? progress.bytes ?? 0);
    const total = formatUpdateBytes(progress.total || 0);
    detail = `${received} / ${total}`;
  } else if (progress.phase === 'verify') {
    detail = `${formatUpdateBytes(progress.received || progress.bytes || 0)} / ${formatUpdateBytes(progress.total || 0)} · 正在核对 SHA-256…`;
  } else if (progress.phase === 'ready') {
    detail = '新版下载器已校验完成，即将自动启动安装。';
  } else if (progress.phase === 'error') {
    detail = progress.error || '下载新版下载器失败，请稍后重试。';
  }
  $('updateProgressDetail').textContent = detail;
}

function handleUpdateInstallerProgress(progress) {
  if (!updateInstallerState.busy || !progress) return;
  updateInstallerState.progress = {
    ...(updateInstallerState.progress || {}),
    ...progress
  };
  updateInstallerProgressUI(updateInstallerState.progress);
}

function openUpdateModal(result) {
  if (!result) return;
  updateInstallerState.result = result;
  updateInstallerState.busy = false;
  updateInstallerState.progress = null;
  const latest = result.latestVersion || '新版本';
  $('updateModalSub').textContent = `当前 ${BUILD_VERSION} → 最新 ${latest}`;
  const installer = result.installer;
  const installBtn = $('updateModalInstallBtn');
  const laterBtn = $('updateModalLaterBtn');
  installBtn.disabled = false;
  installBtn.textContent = '下载并安装';
  laterBtn.disabled = false;
  laterBtn.textContent = '稍后再说';
  hideUpdateInstallerProgress();
  showUpdateModalError('');
  if (!installer || !installer.url || !installer.sha256 ||
      typeof window.api.startUpdateInstaller !== 'function') {
    installBtn.disabled = true;
    installBtn.textContent = '暂无新版下载器';
    showUpdateModalError('本次发布未提供可自动下载的新版下载器，请稍后重试或手动检查更新。');
  }
  openModalElement($('updateModal'));
}

function closeUpdateModal(force = false) {
  if (updateInstallerState.busy && !force) return;
  if (updateInstallerState.busy && typeof window.api.cancelUpdateInstaller === 'function') {
    window.api.cancelUpdateInstaller();
  }
  updateInstallerState.busy = false;
  updateInstallerState.result = null;
  updateInstallerState.progress = null;
  hideUpdateInstallerProgress();
  showUpdateModalError('');
  closeModalElement($('updateModal'));
}

function cancelUpdateInstallerDownload() {
  if (!updateInstallerState.busy) return;
  const laterBtn = $('updateModalLaterBtn');
  laterBtn.disabled = true;
  laterBtn.textContent = '正在取消…';
  if (typeof window.api.cancelUpdateInstaller === 'function') {
    window.api.cancelUpdateInstaller();
  }
}

function requestCloseUpdateModal() {
  if (updateInstallerState.busy) {
    cancelUpdateInstallerDownload();
    return;
  }
  closeUpdateModal();
}

async function downloadUpdateInstallerFromModal() {
  if (updateInstallerState.busy) return;
  const result = updateInstallerState.result;
  const installer = result && result.installer;
  if (!installer || typeof window.api.startUpdateInstaller !== 'function') {
    showUpdateModalError('本次发布未提供可自动下载的新版下载器，请稍后重试。');
    return;
  }
  const installBtn = $('updateModalInstallBtn');
  const laterBtn = $('updateModalLaterBtn');
  updateInstallerState.busy = true;
  updateInstallerState.progress = {
    phase: 'connecting',
    received: 0,
    total: Number(installer.size) || 0,
    percent: 0
  };
  showUpdateModalError('');
  installBtn.disabled = true;
  installBtn.textContent = '正在准备下载…';
  laterBtn.disabled = false;
  laterBtn.textContent = '取消下载';
  updateInstallerProgressUI(updateInstallerState.progress);
  try {
    const response = await window.api.startUpdateInstaller({
      installer,
      version: result.latestVersion || ''
    });
    if (response && response.ok) {
      updateInstallerState.busy = false;
      updateInstallerState.progress = {
        ...(updateInstallerState.progress || {}),
        phase: 'ready',
        percent: 100,
        received: Number(installer.size) || updateInstallerState.progress?.received || 0,
        total: Number(installer.size) || updateInstallerState.progress?.total || 0
      };
      updateInstallerProgressUI(updateInstallerState.progress);
      installBtn.disabled = true;
      installBtn.textContent = '新版下载器已启动';
      laterBtn.disabled = true;
      laterBtn.textContent = '即将启动安装…';
      showToast('新版下载器已启动，即将安装新版本。', 'success', 2600);
      return;
    }
    updateInstallerState.busy = false;
    if (response && response.cancelled) {
      closeUpdateModal(true);
      showToast('已取消下载新版下载器。', 'info', 2200);
      return;
    }
    installBtn.disabled = false;
    installBtn.textContent = '重试下载';
    laterBtn.disabled = false;
    laterBtn.textContent = '稍后再说';
    showUpdateModalError((response && response.error) || '下载新版下载器失败，请稍后重试。');
  } catch (error) {
    updateInstallerState.busy = false;
    installBtn.disabled = false;
    installBtn.textContent = '重试下载';
    laterBtn.disabled = false;
    laterBtn.textContent = '稍后再说';
    showUpdateModalError(String((error && error.message) || error || '下载新版下载器失败，请稍后重试。'));
  }
}

function promptUpdate(result) {
  openUpdateModal(result);
}

async function openGithub() {
  await window.api.openExternal(GITHUB_REPO_URL);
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
  state.params = normalizeAmpParams({ ...DEFAULT_PARAMS });
  state.currentPresetId = 'builtin-ambient';
  if (!state.audio.buffer) {
    setDemoMode('ambient');
  }
  applyParamsToUI();
  $('presetSelect').value = 'builtin-ambient';
  deriveBars(true);
  debounceSaveState();
  showToast('已恢复默认参数。', 'success', 2200);
}

/* ------------------------------------------------------------------ */
/* Beta 7 鼓点缩放参数规整（merge 后兜底，防止旧数据/手改 JSON 破坏约束） */
/* ------------------------------------------------------------------ */

const clampNumber = (value, min, max, fallback) => {
  const num = Number(value);
  return Number.isFinite(num) ? Math.min(max, Math.max(min, num)) : fallback;
};

function normalizeAmpParams(params) {
  params.ampEnabled = params.ampEnabled === true;
  params.ampSource = params.ampSource === 'full' ? 'full' : 'low';
  params.ampLowCutoff = clampNumber(params.ampLowCutoff, 40, 400, 160);
  params.ampSensitivity = clampNumber(params.ampSensitivity, 0.1, 5, 1.2);
  params.ampThreshold = clampNumber(params.ampThreshold, 0, 0.6, 0.05);
  params.ampAttackMs = clampNumber(params.ampAttackMs, 1, 200, 20);
  params.ampReleaseMs = clampNumber(params.ampReleaseMs, 20, 1500, 300);
  params.ampIntensity = clampNumber(params.ampIntensity, 0, 1, 0.6);
  let scaleMin = clampNumber(params.ampScaleMin, 0.3, 2, 1);
  let scaleMax = clampNumber(params.ampScaleMax, 0.3, 2, 1.3);
  if (scaleMin > scaleMax) {
    const swapped = Math.min(scaleMin, scaleMax);
    scaleMax = Math.max(scaleMin, scaleMax);
    scaleMin = swapped;
  }
  params.ampScaleMin = scaleMin;
  params.ampScaleMax = scaleMax;
  params.ampAnchor = params.ampAnchor === 'center' ? 'center' : 'bottom';
  params.ampScaleBaseline = params.ampScaleBaseline === true;
  delete params.ampScale;
  return params;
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
  updateRenameButtonState();
}

function updateRenameButtonState() {
  const preset = allPresets().find((item) => item.id === state.currentPresetId);
  const renameable = preset && !preset.builtin;
  $('renamePresetBtn').disabled = !renameable;
}

function applyPreset(presetId) {
  const preset = allPresets().find((item) => item.id === presetId);
  if (!preset) return;
  state.params = normalizeAmpParams({ ...DEFAULT_PARAMS, ...preset.params });
  state.currentPresetId = preset.id;
  if (!state.audio.buffer) {
    setDemoMode('preset');
  }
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
  setDemoMode('ambient');
  if (data.lastState && typeof data.lastState === 'object') {
    const { __presetId, ...lastParams } = data.lastState;
    // Beta 7：旧版保存的 lastState 没有 amp* 键，merge 默认值补齐；
    // ampScale 派生键若被旧数据带上则丢弃。
    const { ampScale, ...restored } = lastParams;
    state.params = normalizeAmpParams({ ...DEFAULT_PARAMS, ...restored });
    if (__presetId && allPresets().some((preset) => preset.id === __presetId)) {
      state.currentPresetId = __presetId;
    } else if (lastParams.visualMode === 'waveform') {
      state.currentPresetId = 'builtin-waveform';
    } else if (lastParams.horizontalAlign === 'left' && lastParams.showBaseline) {
      state.currentPresetId = 'builtin-player-strip';
    }
    applyParamsToUI();
  }
  } catch (error) {
    populatePresetSelect();
    setDemoMode('ambient');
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

async function saveCurrentPreset(overwrite) {
  const name = $('presetNameInput').value.trim();
  if (!name) {
    showToast('给预设起一个名字。', 'error', 2200);
    return;
  }
  if (name.length > 40) {
    showToast('名字太长，最多 40 个字符。', 'error', 2200);
    return;
  }

  // A preset with this exact name (builtin or user) is the overwrite candidate.
  const existing = allPresets().find((item) => item.name === name);

  if (existing && existing.builtin) {
    showToast('内置预设不能被覆盖，请换一个名字或“另存为新预设”。', 'error', 2800);
    return;
  }

  if (existing && !overwrite) {
    showToast('已有同名预设。可点“保存”覆盖它，或改名后另存为新预设。', 'error', 2800);
    return;
  }

  if (existing && overwrite) {
    const ok = window.confirm(`确定用当前参数覆盖预设“${name}”吗？`);
    if (!ok) return;
    existing.params = normalizeAmpParams({ ...state.params });
    state.currentPresetId = existing.id;
  } else {
    const preset = {
      id: `user-${Date.now()}`,
      name,
      builtin: false,
      params: normalizeAmpParams({ ...state.params })
    };
    state.userPresets.push(preset);
    state.currentPresetId = preset.id;
  }

  populatePresetSelect();
  closePresetModal();
  await window.api.savePresets({
    userPresets: state.userPresets,
    lastState: persistedState()
  });
  showToast(existing && overwrite ? `已覆盖预设“${name}”。` : `预设“${name}”已保存。`, 'success', 2400);
}

async function renamePreset() {
  const preset = allPresets().find((item) => item.id === state.currentPresetId);
  if (!preset || preset.builtin) {
    showToast('内置预设不能改名。', 'error', 2200);
    return;
  }
  const input = $('presetRenameInput');
  input.value = preset.name;
  input.classList.remove('hidden');
  input.focus();
  input.select();
  $('renamePresetBtn').disabled = true;

  const commit = async () => {
    const name = input.value.trim();
    if (!name) {
      showToast('预设名不能为空。', 'error', 2200);
      return;
    }
    if (name.length > 40) {
      showToast('名字太长，最多 40 个字符。', 'error', 2200);
      return;
    }
    const duplicate = allPresets().some((item) => item.id !== preset.id && item.name === name);
    if (duplicate) {
      showToast('已有同名预设。', 'error', 2400);
      return;
    }
    preset.name = name;
    input.classList.add('hidden');
    $('renamePresetBtn').disabled = false;
    populatePresetSelect();
    await window.api.savePresets({
      userPresets: state.userPresets,
      lastState: persistedState()
    });
    setStatus(`预设已改名：${name}`);
    showToast(`预设已改名为“${name}”。`, 'success', 2400);
  };

  const cancel = () => {
    input.classList.add('hidden');
    $('renamePresetBtn').disabled = false;
    input.removeEventListener('keydown', onKey);
    input.removeEventListener('blur', cancel);
  };

  const onKey = (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      commit();
      input.removeEventListener('keydown', onKey);
      input.removeEventListener('blur', cancel);
    } else if (event.key === 'Escape') {
      cancel();
    }
  };
  input.addEventListener('keydown', onKey);
  input.addEventListener('blur', cancel);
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
    params: { ...state.params, ampScale: undefined },
    ampEnv: state.ampEnv,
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
    button.addEventListener('click', () => chooseTheme(button.dataset.theme));
  });
  $('followSystemTheme').addEventListener('change', (event) => {
    setFollowSystem(event.target.checked === true);
  });

  // Beta 0.7.1: uninstall confirmation dialog. Kept above settings so closing
  // it returns to the About panel with the settings frame still mounted.
  $('uninstallOpenBtn').addEventListener('click', openUninstallDialog);
  $('uninstallCancelBtn').addEventListener('click', closeUninstallDialog);
  $('uninstallCancelIcon').addEventListener('click', closeUninstallDialog);
  $('uninstallConfirmBtn').addEventListener('click', confirmUninstall);
  $('uninstallModal').addEventListener('click', (event) => {
    if (event.target === $('uninstallModal')) {
      closeUninstallDialog();
    }
  });

  // Beta 0.7.3: close-choice modal (main requests choice when closeBehavior='ask').
  $('closeChoiceHideBtn').addEventListener('click', () => resolveCloseChoice('hide'));
  $('closeChoiceQuitBtn').addEventListener('click', () => resolveCloseChoice('quit'));
  $('closeChoiceCloseBtn').addEventListener('click', () => resolveCloseChoice('cancel'));
  $('closeChoiceModal').addEventListener('click', (event) => {
    if (event.target === $('closeChoiceModal')) resolveCloseChoice('cancel');
  });
  bindCloseRequestedHandler();

  // Beta 7: settings sidebar navigation + storage + update + about panels.
  document.querySelectorAll('.settings-nav-item').forEach((button) => {
    button.addEventListener('click', () => activateSettingsPanel(button.dataset.panel));
  });
  $('exportDirChooseBtn').addEventListener('click', chooseAndSetExportDir);
  $('exportDirClearBtn').addEventListener('click', clearExportDir);
  $('presetsDirChooseBtn').addEventListener('click', chooseAndSetPresetsDir);
  $('presetsDirClearBtn').addEventListener('click', clearPresetsDir);
  $('autoUpdateCheck').addEventListener('change', async (event) => {
    const enabled = event.target.checked === true;
    const result = await window.api.setAutoUpdate(enabled);
    if (result.ok) {
      settingsState.autoUpdateCheck = result.autoUpdateCheck;
      showToast(enabled ? '已开启自动检查更新。' : '已关闭自动检查更新。', 'success', 2200);
    }
  });
  $('checkUpdateBtn').addEventListener('click', () => checkForUpdatesNow(false));
  if (typeof window.api.onUpdateInstallerProgress === 'function') {
    window.api.onUpdateInstallerProgress(handleUpdateInstallerProgress);
  }
  $('updateModalCloseBtn').addEventListener('click', requestCloseUpdateModal);
  $('updateModalLaterBtn').addEventListener('click', requestCloseUpdateModal);
  $('updateModalInstallBtn').addEventListener('click', downloadUpdateInstallerFromModal);
  $('updateModal').addEventListener('click', (event) => {
    if (event.target === $('updateModal')) requestCloseUpdateModal();
  });
  $('rollbackRefreshBtn').addEventListener('click', () => refreshRollbacks(true));
  if (typeof window.api.onRollbackProgress === 'function') {
    window.api.onRollbackProgress(handleRollbackProgress);
  }
  $('rollbackModalCloseBtn').addEventListener('click', () => closeRollbackModal());
  $('rollbackModalCancelBtn').addEventListener('click', () => closeRollbackModal());
  $('rollbackModalConfirmBtn').addEventListener('click', confirmRollbackFromModal);
  $('rollbackModal').addEventListener('click', (event) => {
    if (event.target === $('rollbackModal')) closeRollbackModal();
  });
  $('githubLink').addEventListener('click', (event) => {
    event.preventDefault();
    openGithub();
  });

  $('renamePresetBtn').addEventListener('click', renamePreset);
  $('presetSaveAsBtn').addEventListener('click', () => saveCurrentPreset(false));
  $('presetConfirmBtn').addEventListener('click', () => saveCurrentPreset(true));
  $('exportBtn').addEventListener('click', openExportModal);
  $('playBtn').addEventListener('click', togglePlay);
  $('panelResetBtn').addEventListener('click', () => openResetPopover($('panelResetBtn')));
  $('resetBtn').addEventListener('click', () => openResetPopover($('resetBtn')));
  $('resetCancelBtn').addEventListener('click', () => closeResetPopover({ restoreFocus: true }));
  $('resetConfirmBtn').addEventListener('click', confirmResetPopover);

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

  // Beta 7 鼓点缩放：启用开关重算包络；分段按钮写参数并刷新选中态。
  $('ampEnabled').addEventListener('change', (event) => {
    state.params.ampEnabled = event.target.checked === true;
    scheduleDerive();
    applyParamsToUI();
    debounceSaveState();
  });

  const setAmpSegment = (selector, dataAttr, datasetKey, key, cast) => {
    document.querySelectorAll(`${selector} [data-${dataAttr}]`).forEach((button) => {
      button.addEventListener('click', () => {
        const raw = button.dataset[datasetKey];
        const value = cast ? cast(raw) : raw;
        if (state.params[key] === value) return;
        state.params[key] = value;
        scheduleDerive();
        applyParamsToUI();
        debounceSaveState();
      });
    });
  };
  setAmpSegment('#ampSourceControl', 'amp-source', 'ampSource', 'ampSource');
  setAmpSegment('#ampAnchorControl', 'amp-anchor', 'ampAnchor', 'ampAnchor');
  setAmpSegment(
    '#ampBaselineControl',
    'amp-baseline',
    'ampBaseline',
    'ampScaleBaseline',
    (raw) => raw === 'true'
  );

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
  $('presetNameInput').addEventListener('keydown', (event) => {
    if (event.key === 'Enter') saveCurrentPreset(true);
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
    if (!$('resetPopover') || false) {
      // no-op
    }
    if (!$('closeChoiceModal').classList.contains('hidden')) resolveCloseChoice('cancel');
    else if (!$('updateModal').classList.contains('hidden')) requestCloseUpdateModal();
    else if (!$('rollbackModal').classList.contains('hidden')) closeRollbackModal();
    else if (!$('uninstallModal').classList.contains('hidden')) closeUninstallDialog();
    else if (!$('presetModal').classList.contains('hidden')) closePresetModal();
    else if (!$('exportModal').classList.contains('hidden')) closeExportModal();
    else if (!$('settingsModal').classList.contains('hidden')) closeSettings();
    else if ($('resetPopover') && !$('resetPopover').classList.contains('hidden')) closeResetPopover({ restoreFocus: true });
  }
});

  document.addEventListener('pointerdown', (event) => {
    const popover = $('resetPopover');
    if (!popover || popover.classList.contains('hidden')) return;
    const target = event.target;
    if (popover.contains(target)) return;
    if (resetPopoverTrigger && resetPopoverTrigger.contains(target)) return;
    closeResetPopover();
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
  initTheme();
  renderPalettes();
  applyParamsToUI();
  updatePreviewViewUI();
  populatePresetSelect();
  await loadPresetsFromDisk();
  populatePresetSelect();
  await refreshSettingsUI();
  setStatus('准备就绪 · 导入一首音乐开始');

  try {
    const info = await window.api.appInfo();
    currentAppInfo = info;
    // Keep the stable 0.1.0 version in the footer and show this build's
    // prefixed release label (b0.7.4 beta / a0.7.3 alpha).
    $('appVersion').textContent = `正式版 ${info.version} · ${BUILD_VERSION}`;
    document.title = `ADI Silhouette ${BUILD_VERSION}`;
    if ($('updateChannelChip')) $('updateChannelChip').textContent = BUILD_VERSION;
    if ($('aboutBetaChip')) $('aboutBetaChip').textContent = BUILD_VERSION;
    refreshUninstallEntry(info);
    refreshRollbacks();
  } catch (error) {
    // The version label is non-essential; still reflect a missing uninstall API.
    refreshUninstallEntry(null);
  }

  // Beta 7: async startup update check. Offline/timeout stays silent, but a
  // found newer release must ask the user (silent=false so promptUpdate fires).
  try {
    if (settingsState.autoUpdateCheck !== false) {
      // "不再提醒更新" keeps the quiet check but suppresses the startup prompt.
      checkForUpdatesNow(settingsState.suppressUpdatePrompts === true);
    }
  } catch (error) {
    // Never block startup on update check.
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
