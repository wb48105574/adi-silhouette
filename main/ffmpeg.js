const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { app } = require('electron');

function getFfmpegPath() {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, 'ffmpeg.exe');
  }
  return path.join(__dirname, '..', 'resources', 'ffmpeg.exe');
}

function getFfprobePath() {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, 'ffprobe.exe');
  }
  return path.join(__dirname, '..', 'resources', 'ffprobe.exe');
}

function assertFfmpeg() {
  const ffmpeg = getFfmpegPath();
  if (!fs.existsSync(ffmpeg)) {
    throw new Error(
      '未找到 FFmpeg。请确认 resources/ffmpeg.exe 存在，或重新安装完整版本。'
    );
  }
  return ffmpeg;
}

function runProcess(command, args, options) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      windowsHide: true,
      ...options
    });
    let stderr = '';
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
      if (stderr.length > 12000) {
        stderr = stderr.slice(-12000);
      }
    });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(stderr.trim() || `FFmpeg 退出码 ${code}`));
      }
    });
  });
}

async function transcodeToWav(inputPath, outputPath) {
  const ffmpeg = assertFfmpeg();
  await runProcess(ffmpeg, [
    '-y',
    '-hide_banner',
    '-loglevel',
    'error',
    '-i',
    inputPath,
    '-vn',
    '-ac',
    '2',
    '-ar',
    '48000',
    '-c:a',
    'pcm_s16le',
    outputPath
  ]);
  return outputPath;
}

module.exports = {
  getFfmpegPath,
  getFfprobePath,
  assertFfmpeg,
  transcodeToWav
};
