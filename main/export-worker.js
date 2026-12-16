const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { parentPort, workerData } = require('worker_threads');
const { createCanvas } = require('@napi-rs/canvas');

let drawSpectrum = null;
let drawWaveform = null;
let ampScaleForFrame = null;

const job = workerData;
const frameCount = Math.max(1, Math.round(job.frameCount));
const startFrame = Math.max(0, Math.round(job.startFrame || 0));
const fps = job.fps;
const analysisFps = job.analysisFps || fps;

let cancelled = false;
let ffmpeg = null;
let stderr = '';
let finished = false;

parentPort.on('message', (message) => {
  if (message && message.type === 'cancel') {
    cancelled = true;
    if (ffmpeg) {
      try {
        ffmpeg.kill();
      } catch (error) {
        // The process may already have exited.
      }
    }
  }
});

function post(message) {
  if (!finished) {
    parentPort.postMessage(message);
  }
}

function writeToStream(stream, buffer) {
  return new Promise((resolve, reject) => {
    if (cancelled) {
      resolve();
      return;
    }

    const onError = (error) => {
      cleanup();
      reject(error);
    };
    const onDrain = () => {
      cleanup();
      resolve();
    };
    const cleanup = () => {
      stream.off('error', onError);
      stream.off('drain', onDrain);
    };

    stream.once('error', onError);
    if (stream.write(buffer)) {
      cleanup();
      resolve();
    } else {
      stream.once('drain', onDrain);
    }
  });
}

function buildFfmpegArgs() {
  const args = [
    '-y',
    '-hide_banner',
    '-loglevel',
    'error',
    '-f',
    'image2pipe',
    '-framerate',
    String(fps),
    '-i',
    '-',
    '-an',
    '-r',
    String(fps)
  ];

  if (job.format === 'prores') {
    args.push(
      '-c:v',
      'prores_ks',
      '-profile:v',
      '4444',
      '-pix_fmt',
      'yuva444p10le',
      '-alpha_bits',
      '16',
      '-vendor',
      'apl0'
    );
  } else {
    args.push('-c:v', 'qtrle', '-pix_fmt', 'argb');
  }

  args.push('-movflags', '+faststart', job.outputPath);
  return args;
}

function drawFrame(ctx, frame) {
  const syncFrames = Math.round(
    ((Number(job.params.syncOffsetMs) || 0) / 1000) * analysisFps
  );
  const sourceFrame = Math.max(
    0,
    startFrame + Math.round((frame * analysisFps) / fps) + syncFrames
  );
  // Beta 7 鼓点缩放：与预览完全一致的查表路径 —— ampScale 由 ampEnv 在
  // sourceFrame（含 syncOffset）处求值。ampEnabled=false 或 ampEnv 缺失时
  // ampScaleForFrame 返回 1，绘制层走 scale=1 旧路径，输出与旧版一致。
  if (job.params.ampEnabled === true && job.ampEnv) {
    job.params.ampScale = ampScaleForFrame(job.ampEnv, sourceFrame, job.params);
  } else {
    job.params.ampScale = undefined;
  }
  if (job.params.visualMode === 'waveform' && job.envelope) {
    drawWaveform(
      ctx,
      job.width,
      job.height,
      job.envelope,
      job.envelopeRate,
      sourceFrame / analysisFps,
      job.params,
      job.barCount
    );
    return;
  }
  drawSpectrum(
    ctx,
    job.width,
    job.height,
    job.bars,
    sourceFrame,
    job.barCount,
    job.params
  );
}

async function exportMovie(canvas, ctx) {
  ffmpeg = spawn(job.ffmpegPath, buildFfmpegArgs(), {
    windowsHide: true,
    stdio: ['pipe', 'ignore', 'pipe']
  });

  ffmpeg.stdin.on('error', () => {
    // FFmpeg may close the pipe when it exits early; the close handler below
    // reports the useful error.
  });

  ffmpeg.stderr.on('data', (chunk) => {
    stderr += chunk.toString();
    if (stderr.length > 16000) {
      stderr = stderr.slice(-16000);
    }
  });

  const exitPromise = new Promise((resolve, reject) => {
    ffmpeg.on('error', reject);
    ffmpeg.on('close', (code) => {
      if (cancelled) {
        resolve();
      } else if (code === 0) {
        resolve();
      } else {
        reject(new Error(stderr.trim() || `FFmpeg 退出码 ${code}`));
      }
    });
  });

  for (let frame = 0; frame < frameCount; frame++) {
    if (cancelled) {
      break;
    }
    drawFrame(ctx, frame);
    const png = canvas.toBuffer('image/png');
    await writeToStream(ffmpeg.stdin, png);

    if (frame % 3 === 0 || frame === frameCount - 1) {
      post({
        type: 'progress',
        frame: frame + 1,
        frameCount,
        percent: ((frame + 1) / frameCount) * 100
      });
    }
  }

  if (!cancelled) {
    ffmpeg.stdin.end();
  } else {
    try {
      ffmpeg.stdin.end();
    } catch (error) {
      // Ignore a closed pipe.
    }
  }

  await exitPromise;
}

async function exportPngSequence(canvas, ctx) {
  fs.mkdirSync(job.outputPath, { recursive: true });

  for (let frame = 0; frame < frameCount; frame++) {
    if (cancelled) {
      break;
    }
    drawFrame(ctx, frame);
    const png = canvas.toBuffer('image/png');
    const file = path.join(
      job.outputPath,
      `spectrum_${String(frame + 1).padStart(6, '0')}.png`
    );
    fs.writeFileSync(file, png);

    if (frame % 3 === 0 || frame === frameCount - 1) {
      post({
        type: 'progress',
        frame: frame + 1,
        frameCount,
        percent: ((frame + 1) / frameCount) * 100
      });
    }
  }
}

async function run() {
  if (!drawSpectrum) {
    ({ drawSpectrum, drawWaveform } = await import('../shared/visualizer.mjs'));
    ({ ampScaleForFrame } = await import('../shared/spectrum.mjs'));
  }
  post({ type: 'started' });

  const canvas = createCanvas(job.width, job.height);
  const ctx = canvas.getContext('2d');

  if (job.format === 'png') {
    await exportPngSequence(canvas, ctx);
  } else {
    await exportMovie(canvas, ctx);
  }

  finished = true;
  if (cancelled) {
    parentPort.postMessage({ type: 'cancelled' });
  } else {
    parentPort.postMessage({
      type: 'done',
      outputPath: job.outputPath,
      frameCount
    });
  }
}

run().catch((error) => {
  finished = true;
  if (ffmpeg) {
    try {
      ffmpeg.kill();
    } catch (killError) {
      // Ignore.
    }
  }
  parentPort.postMessage({
    type: 'error',
    message: error && error.message ? error.message : String(error)
  });
});
