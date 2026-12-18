'use strict';

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

function curlExecutable() {
  return path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'curl.exe');
}

/**
 * The renderer is not allowed to hand us an arbitrary URL to execute.
 * Updates only come from the repository's own GitHub release assets.
 */
function validateInstallerInfo(info) {
  if (!info || typeof info !== 'object') {
    throw new Error('更新信息缺少下载器地址。');
  }
  let parsed;
  try {
    parsed = new URL(String(info.url || ''));
  } catch (_error) {
    throw new Error('新版本下载器地址无效。');
  }
  const parts = parsed.pathname.split('/').filter(Boolean).map(decodeURIComponent);
  const allowed =
    parsed.protocol === 'https:' &&
    parsed.hostname.toLowerCase() === 'github.com' &&
    parts.length === 6 &&
    parts[0].toLowerCase() === 'wb48105574' &&
    parts[1].toLowerCase() === 'adi-silhouette' &&
    parts[2] === 'releases' &&
    parts[3] === 'download';
  if (!allowed) {
    throw new Error('新版本下载器不是来自 ADI Silhouette 的 GitHub 发布页。');
  }
  const name = String(info.name || '');
  if (!/^ADI-Silhouette-Setup(?:-[A-Za-z0-9._-]+)?\.exe$/i.test(name) ||
      path.basename(name) !== name) {
    throw new Error('新版本下载器文件名无效。');
  }
  const sha256 = String(info.sha256 || '').trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(sha256)) {
    throw new Error('新版本下载器缺少 SHA-256 校验值，已取消下载。');
  }
  return {
    name,
    url: parsed.href,
    size: Number(info.size) > 0 ? Number(info.size) : 0,
    sha256
  };
}

function report(options, progress) {
  if (typeof options.onProgress !== 'function') return;
  try {
    options.onProgress(progress);
  } catch (_error) {}
}

async function downloadUpdateInstaller(info, options = {}) {
  const safe = validateInstallerInfo(info);
  const version = String(options.version || 'latest').replace(/[^A-Za-z0-9._-]/g, '_');
  const directory = options.directory ||
    path.join(os.tmpdir(), 'ADISilhouetteUpdate');
  const versionDir = path.join(directory, version);
  await fs.promises.mkdir(versionDir, { recursive: true });
  const target = path.join(versionDir, safe.name);
  const temporary = target + '.download';
  await fs.promises.rm(temporary, { force: true, recursive: true });
  await fs.promises.rm(target, { force: true, recursive: true });

  report(options, {
    phase: 'connecting',
    received: 0,
    total: safe.size,
    percent: 0,
    bytes: 0
  });

  let aborted = false;
  const args = [
    '--location',
    '--fail',
    '--silent',
    '--show-error',
    '--ssl-no-revoke',
    '--connect-timeout', '15',
    '--retry', '3',
    '--retry-delay', '1',
    '--output', temporary,
    safe.url
  ];

  let child;
  let timer = null;
  let stderrTail = '';
  const exitCode = await new Promise((resolve, reject) => {
    child = spawn(curlExecutable(), args, {
      windowsHide: true,
      stdio: ['ignore', 'ignore', 'pipe']
    });
    if (child.stderr) {
      child.stderr.setEncoding('utf8');
      child.stderr.on('data', (chunk) => {
        stderrTail = (stderrTail + String(chunk || '')).slice(-1200);
      });
    }
    const onAbort = () => {
      aborted = true;
      try { child.kill(); } catch (_error) {}
    };
    if (options.signal) {
      if (options.signal.aborted) onAbort();
      else options.signal.addEventListener('abort', onAbort, { once: true });
    }
    child.once('error', reject);
    child.once('close', (code) => {
      if (options.signal) options.signal.removeEventListener('abort', onAbort);
      resolve(Number(code));
    });
    let lastBytes = -1;
    let lastPercent = -1;
    timer = setInterval(() => {
      fs.promises.stat(temporary).then((stat) => {
        const bytes = Number(stat.size) || 0;
        const percent = safe.size
          ? Math.min(98, Math.floor((bytes / safe.size) * 100))
          : 0;
        if (bytes === lastBytes && percent === lastPercent) return;
        lastBytes = bytes;
        lastPercent = percent;
        report(options, {
          phase: 'downloader',
          received: bytes,
          total: safe.size,
          percent,
          bytes
        });
      }).catch(() => {});
    }, 100);
  }).finally(() => clearInterval(timer));

  if (aborted || (options.signal && options.signal.aborted)) {
    await fs.promises.rm(temporary, { force: true }).catch(() => {});
    throw new Error('已取消下载新版下载器。');
  }
  if (exitCode !== 0) {
    await fs.promises.rm(temporary, { force: true }).catch(() => {});
    const detail = stderrTail.trim().split(/\r?\n/).pop() || `curl exit ${exitCode}`;
    throw new Error('下载新版下载器失败，请稍后重试。' + (detail ? `（${detail}）` : ''));
  }

  try {
    report(options, {
      phase: 'verify',
      received: safe.size,
      total: safe.size,
      percent: 99,
      bytes: safe.size
    });
    const stat = await fs.promises.stat(temporary);
    if (safe.size > 0 && stat.size !== safe.size) {
      throw new Error('新版下载器大小校验失败，请重试。');
    }
    const data = await fs.promises.readFile(temporary);
    const digest = crypto.createHash('sha256').update(data).digest('hex');
    if (digest !== safe.sha256) {
      throw new Error('新版下载器 SHA-256 校验失败，请重试。');
    }
    await fs.promises.rm(target, { force: true });
    await fs.promises.rename(temporary, target);
    const finalStat = await fs.promises.stat(target);
    report(options, {
      phase: 'ready',
      received: finalStat.size,
      total: safe.size || finalStat.size,
      percent: 100,
      bytes: finalStat.size
    });
    return {
      path: target,
      size: finalStat.size,
      sha256: digest
    };
  } catch (error) {
    await fs.promises.rm(temporary, { force: true }).catch(() => {});
    throw error;
  }
}

module.exports = {
  validateInstallerInfo,
  downloadUpdateInstaller
};
