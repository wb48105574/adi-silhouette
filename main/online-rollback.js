'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');
const https = require('https');
const crypto = require('crypto');
const { pipeline } = require('stream');
const { spawn, spawnSync } = require('child_process');
const { fetchPublishedReleases, parseTag, compareVersions } = require('./update-check');
const { versionLabel } = require('./rollbacks');

// Beta 0.7.4: rollback is a real online operation. Releases come from the
// GitHub Releases API, the portable 7z is downloaded from the asset URL, and a
// detached PowerShell helper replaces the running program after the app quits.
const ROLLBACK_SEGMENTS = 8;
const MAX_STALLS_PER_SEGMENT = 28;
const ROLLBACK_MIRROR_PREFIXES = [
  'https://ghfast.top/',
  'https://gh-proxy.org/',
  'https://gh-proxy.com/',
  'https://ghproxy.net/'
];
const ROLLBACK_CURL_STALLS = 4;

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseReleaseVersion(tag) {
  const parsed = parseTag(tag);
  if (!parsed) return '';
  return parsed.label || parsed.version;
}

function sameRelease(a, b) {
  const pa = parseTag(a);
  const pb = parseTag(b);
  if (pa && pb) {
    return pa.version === pb.version && pa.channel === pb.channel;
  }
  return String(a || '').trim().toLowerCase().replace(/^[vab](?=\d)/, '') ===
    String(b || '').trim().toLowerCase().replace(/^[vab](?=\d)/, '');
}

function buildRollbackEntry(release) {
  if (!release || release.draft) return null;
  const version = parseReleaseVersion(release.tag_name);
  if (!version) return null;
  const assets = Array.isArray(release.assets) ? release.assets : [];
  const asset = assets.find(
    (item) => item && /^adi-silhouette.*portable.*\.7z$/i.test(String(item.name || '')) &&
      item.browser_download_url && Number(item.size) > 0
  );
  if (!asset) return null;
  const digest = String(asset.digest || '');
  const sha256 = /^sha256:([a-f0-9]{64})$/i.exec(digest)
    ? digest.slice(7).toLowerCase()
    : '';
  return {
    version,
    tag: release.tag_name,
    label: versionLabel(version),
    prerelease: release.prerelease === true,
    publishedAt: release.published_at || '',
    assetName: asset.name,
    size: Number(asset.size),
    url: asset.browser_download_url,
    sha256
  };
}

async function fetchRollbackCandidates(currentRelease, options) {
  const timeoutMs =
    options && Number.isFinite(options.timeoutMs) && options.timeoutMs > 0
      ? options.timeoutMs
      : 8000;
  const releases = await fetchPublishedReleases({ timeoutMs });
  const list = [];
  for (const release of Array.isArray(releases) ? releases : []) {
    const entry = buildRollbackEntry(release);
    if (entry) list.push(entry);
  }
  const filtered = list.filter((entry) => !sameRelease(entry.version, currentRelease));
  filtered.sort((a, b) => {
    const byDate = Date.parse(b.publishedAt || 0) - Date.parse(a.publishedAt || 0);
    return byDate || compareVersions(b.version, a.version);
  });
  return filtered;
}

function requestStream(url, headers, redirects) {
  const left = redirects === undefined ? 8 : redirects;
  return new Promise((resolve, reject) => {
    let parsed;
    try {
      parsed = new URL(url);
    } catch (error) {
      reject(new Error('下载地址无效。'));
      return;
    }
    if (!/^https?:$/.test(parsed.protocol)) {
      reject(new Error('下载地址协议无效。'));
      return;
    }
    const client = parsed.protocol === 'http:' ? http : https;
    const request = client.get(
      parsed,
      {
        headers: {
          'User-Agent': 'ADI-Silhouette',
          Accept: '*/*',
          'Accept-Encoding': 'identity',
          ...(headers || {})
        }
      },
      (response) => {
        if (
          [301, 302, 303, 307, 308].includes(response.statusCode) &&
          response.headers.location
        ) {
          response.resume();
          if (left <= 0) {
            reject(new Error('重定向次数过多。'));
            return;
          }
          const next = new URL(response.headers.location, parsed).toString();
          requestStream(next, headers, left - 1).then(resolve, reject);
          return;
        }
        resolve(response);
      }
    );
    request.on('error', (error) => reject(error));
    request.setTimeout(30000, () => request.destroy(new Error('连接超时')));
  });
}

function progressReporter(onProgress, total, phase, initialPercent) {
  let last = 0;
  return (bytes, force) => {
    const now = Date.now();
    if (!force && now - last < 120) return;
    last = now;
    const ratio = total > 0 ? Math.min(1, Math.max(0, bytes / total)) : 0;
    const percent = Math.max(0, Math.min(99, (initialPercent || 0) + Math.floor(ratio * (86 - (initialPercent || 0)))));
    if (typeof onProgress === 'function') {
      onProgress({ phase, percent, bytes, total });
    }
  };
}

async function downloadPart(url, partPath, start, end, meter) {
  let existing = 0;
  try {
    existing = fs.statSync(partPath).size;
  } catch (_error) {}
  const span = end - start + 1;
  if (existing > span) {
    fs.rmSync(partPath, { force: true });
    existing = 0;
  }
  if (existing > 0) meter.add(existing);
  let pos = start + existing;
  let stalls = 0;
  let lastError = null;
  while (pos <= end) {
    const before = pos;
    try {
      const response = await requestStream(url, {
        Range: `bytes=${pos}-${end}`
      });
      if (response.statusCode === 200) {
        response.resume();
        const error = new Error('服务器不支持分段下载。');
        error.code = 'RANGE_UNSUPPORTED';
        throw error;
      }
      if (response.statusCode !== 206) {
        response.resume();
        throw new Error(`HTTP ${response.statusCode}`);
      }
      const range = /bytes\s+(\d+)-(\d+)\/(\d+|\*)/i.exec(
        response.headers['content-range'] || ''
      );
      if (!range || Number(range[1]) !== pos) {
        response.destroy();
        throw new Error('分片响应范围不匹配。');
      }
      response.on('data', (chunk) => {
        pos += chunk.length;
        meter.add(chunk.length);
      });
      await new Promise((resolve, reject) => {
        pipeline(response, fs.createWriteStream(partPath, { flags: 'a' }), (error) => {
          if (error) reject(error);
          else resolve();
        });
      });
      if (pos <= end) throw new Error('分片未完整接收。');
    } catch (error) {
      if (error && error.code === 'RANGE_UNSUPPORTED') throw error;
      lastError = error;
      stalls = pos > before ? 0 : stalls + 1;
      if (stalls > MAX_STALLS_PER_SEGMENT) {
        throw new Error(`下载中断：${(error && error.message) || error}`);
      }
      await delay(Math.min(2000, 350 + stalls * 80));
    }
  }
  if (lastError && pos <= end) {
    throw new Error(`下载中断：${lastError.message || lastError}`);
  }
}

async function downloadSegmented(entry, archivePath, onProgress) {
  const parts = Array.from(
    { length: ROLLBACK_SEGMENTS },
    (_, index) => `${archivePath}.part${index}`
  );
  let bytes = 0;
  const report = progressReporter(onProgress, entry.size, 'download', 0);
  const meter = {
    add(count) {
      bytes += count;
      report(bytes, false);
    }
  };
  const span = Math.ceil(entry.size / ROLLBACK_SEGMENTS);
  await Promise.all(
    parts.map((partPath, index) => {
      const start = index * span;
      const end = Math.min(entry.size - 1, start + span - 1);
      if (start > end) return Promise.resolve();
      return downloadPart(entry.url, partPath, start, end, meter);
    })
  );
  report(bytes, true);
  await mergeParts(parts, archivePath);
  for (const partPath of parts) fs.rmSync(partPath, { force: true });
}

async function mergeParts(parts, archivePath) {
  const output = fs.createWriteStream(archivePath, { flags: 'w' });
  let outputError = null;
  output.on('error', (error) => {
    outputError = error;
  });
  for (const partPath of parts) {
    for await (const chunk of fs.createReadStream(partPath)) {
      if (outputError) throw outputError;
      if (!output.write(chunk)) {
        await new Promise((resolve, reject) => {
          const onDrain = () => {
            output.removeListener('error', onError);
            resolve();
          };
          const onError = (error) => {
            output.removeListener('drain', onDrain);
            reject(error);
          };
          output.once('drain', onDrain);
          output.once('error', onError);
        });
      }
    }
  }
  await new Promise((resolve, reject) => {
    output.once('finish', resolve);
    output.once('error', reject);
    output.end();
  });
}

async function downloadSingle(entry, archivePath, onProgress) {
  let lastError = null;
  for (let attempt = 1; attempt <= 5; attempt += 1) {
    try {
      const response = await requestStream(entry.url, {});
      if (response.statusCode !== 200) {
        response.resume();
        throw new Error(`HTTP ${response.statusCode}`);
      }
      let bytes = 0;
      const report = progressReporter(onProgress, entry.size, 'download', 0);
      response.on('data', (chunk) => {
        bytes += chunk.length;
        report(bytes, false);
      });
      await new Promise((resolve, reject) => {
        pipeline(response, fs.createWriteStream(archivePath, { flags: 'w' }), (error) => {
          if (error) reject(error);
          else resolve();
        });
      });
      report(bytes, true);
      return;
    } catch (error) {
      lastError = error;
      await delay(400 * attempt);
    }
  }
  throw lastError || new Error('下载失败。');
}

function fileSizeOrZero(filePath) {
  try {
    return fs.statSync(filePath).size;
  } catch (_error) {
    return 0;
  }
}

function removeFileQuietly(filePath) {
  try {
    fs.rmSync(filePath, { force: true });
  } catch (_error) {}
}

function appendFileStream(sourcePath, targetPath) {
  return new Promise((resolve, reject) => {
    const input = fs.createReadStream(sourcePath);
    const output = fs.createWriteStream(targetPath, { flags: 'a' });
    const fail = (error) => {
      input.destroy();
      output.destroy();
      reject(error);
    };
    input.on('error', fail);
    output.on('error', fail);
    output.on('finish', resolve);
    input.pipe(output);
  });
}

// Same ordered source list as the b0.7.4 bootstrapper. The GitHub CDN can be
// very slow on some networks while these read-only mirrors answer Range
// requests quickly. The final archive is always checked against the GitHub
// API SHA-256 before it can be extracted or launched.
function rollbackDownloadUrls(url) {
  const canonical = String(url || '');
  if (!/^https:\/\/github\.com\/wb48105574\/adi-silhouette\/releases\/download\//i.test(canonical)) {
    return [canonical];
  }
  return ROLLBACK_MIRROR_PREFIXES.map((prefix) => prefix + canonical).concat(canonical);
}

function runCurl(curlPath, args, options) {
  const signal = options && options.signal;
  return new Promise((resolve) => {
    let settled = false;
    let child = null;
    let abortListener = null;
    const cleanup = () => {
      if (signal && abortListener) {
        signal.removeEventListener('abort', abortListener);
        abortListener = null;
      }
    };
    const finish = (result) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(result);
    };
    if (signal && signal.aborted) {
      finish({ code: -1, stdout: '', stderr: '已取消', aborted: true });
      return;
    }
    try {
      child = spawn(curlPath, args, {
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe']
      });
    } catch (error) {
      finish({ code: -1, stdout: '', stderr: String((error && error.message) || error) });
      return;
    }
    if (signal) {
      abortListener = () => {
        try {
          if (child && !child.killed) child.kill();
        } catch (_error) {}
      };
      signal.addEventListener('abort', abortListener, { once: true });
    }
    let stdout = '';
    let stderr = '';
    if (child.stdout) {
      child.stdout.on('data', (chunk) => {
        stdout = (stdout + chunk.toString()).slice(-2000);
      });
    }
    if (child.stderr) {
      child.stderr.on('data', (chunk) => {
        stderr = (stderr + chunk.toString()).slice(-4000);
      });
    }
    child.on('error', (error) => {
      finish({
        code: -1,
        stdout,
        stderr: stderr + String((error && error.message) || error),
        aborted: Boolean(signal && signal.aborted)
      });
    });
    child.on('close', (code) => {
      finish({
        code: code == null ? -1 : code,
        stdout,
        stderr,
        aborted: Boolean(signal && signal.aborted)
      });
    });
  });
}

async function probeCurlRangeSource(curlPath, url) {
  const result = await runCurl(curlPath, [
    '--location', '--fail', '--silent', '--show-error', '--ssl-no-revoke',
    '--connect-timeout', '6', '--max-time', '15', '--range', '0-1023',
    '-o', 'NUL', '-w', '%{http_code}', url
  ]);
  return result.code === 0 && result.stdout.trim() === '206';
}

async function downloadCurlSegment(curlPath, url, segmentPath, start, end, index, signal) {
  const want = end - start + 1;
  let stalls = 0;
  while (true) {
    if (signal && signal.aborted) throw new Error(`分段 ${index + 1} 已取消。`);
    let have = fileSizeOrZero(segmentPath);
    if (have >= want) return;
    if (have > want) {
      removeFileQuietly(segmentPath);
      have = 0;
    }
    const tempPath = segmentPath + '.tmp';
    removeFileQuietly(tempPath);
    const result = await runCurl(curlPath, [
      '--location', '--fail', '--silent', '--show-error', '--ssl-no-revoke',
      '--connect-timeout', '30', '--speed-time', '45', '--speed-limit', '128',
      '--range', `${start + have}-${end}`, '--output', tempPath, url
    ], { signal });
    // Wait for the killed curl process to close before removing/append the
    // segment. Otherwise a curl from a failed mirror attempt can keep writing
    // the same .tmp names while the next mirror starts its own attempt; both
    // append, segments become twice as long, and merge/verify fails at 86%.
    if (signal && signal.aborted) throw new Error(`分段 ${index + 1} 已取消。`);
    const got = fileSizeOrZero(tempPath);
    if (got > want - have) {
      removeFileQuietly(tempPath);
      throw new Error(`分段 ${index + 1} 返回的字节超过请求范围。`);
    }
    if (got > 0) await appendFileStream(tempPath, segmentPath);
    removeFileQuietly(tempPath);
    const now = fileSizeOrZero(segmentPath);
    if (now >= want) return;
    if (now > have) stalls = 0;
    else stalls += 1;
    if (stalls >= ROLLBACK_CURL_STALLS) {
      throw new Error(`分段 ${index + 1} 连续没有取得新进度（curl 退出码 ${result.code}）。`);
    }
    if (stalls > 0) await delay(500);
  }
}

async function downloadSegmentedCurl(entry, archivePath, sourceUrl, curlPath, onProgress) {
  const segments = Array.from(
    { length: ROLLBACK_SEGMENTS },
    (_, index) => `${archivePath}.seg${index}`
  );
  const report = progressReporter(onProgress, entry.size, 'download', 0);
  const sample = () => {
    let bytes = 0;
    for (const segment of segments) {
      bytes += fileSizeOrZero(segment) + fileSizeOrZero(segment + '.tmp');
    }
    report(Math.min(entry.size, bytes), false);
  };
  for (const segment of segments) {
    removeFileQuietly(segment);
    removeFileQuietly(segment + '.tmp');
  }
  removeFileQuietly(archivePath);
  const timer = setInterval(sample, 250);
  const controller = new AbortController();
  try {
    const span = Math.ceil(entry.size / segments.length);
    const tasks = segments.map(async (segment, index) => {
      const start = index * span;
      const end = Math.min(entry.size - 1, start + span - 1);
      if (start > end) return;
      await downloadCurlSegment(curlPath, sourceUrl, segment, start, end, index, controller.signal);
    });
    try {
      await Promise.all(tasks);
    } catch (error) {
      // Promise.all rejects on the first failed segment while the other
      // curl children may still be writing. Abort and wait for every task so
      // nothing survives into cleanup or the next mirror attempt.
      controller.abort();
      await Promise.allSettled(tasks);
      throw error;
    }
    sample();
    report(entry.size, true);
    await mergeParts(segments, archivePath);
  } finally {
    clearInterval(timer);
    for (const segment of segments) {
      removeFileQuietly(segment);
      removeFileQuietly(segment + '.tmp');
    }
  }
}

async function downloadViaCurl(entry, archivePath, onProgress) {
  const curlPath = path.join(
    process.env.SystemRoot || 'C:\\Windows',
    'System32',
    'curl.exe'
  );
  if (!fs.existsSync(curlPath)) return false;
  for (const sourceUrl of rollbackDownloadUrls(entry.url)) {
    if (!(await probeCurlRangeSource(curlPath, sourceUrl))) continue;
    try {
      await downloadSegmentedCurl(entry, archivePath, sourceUrl, curlPath, onProgress);
      return true;
    } catch (_error) {
      removeFileQuietly(archivePath);
    }
  }
  return false;
}

function hashFile(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    fs.createReadStream(filePath)
      .on('error', reject)
      .on('data', (chunk) => hash.update(chunk))
      .on('end', () => resolve(hash.digest('hex')));
  });
}

function runProcess(exePath, args, options) {
  return new Promise((resolve, reject) => {
    const child = spawn(exePath, args, {
      windowsHide: true,
      stdio: ['ignore', 'ignore', 'pipe'],
      ...(options || {})
    });
    let stderr = '';
    if (child.stderr) {
      child.stderr.on('data', (chunk) => {
        stderr += chunk.toString();
      });
    }
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(stderr.trim() || `7-Zip 解压失败（退出码 ${code}）。`));
    });
  });
}

function findExtractedApp(root) {
  const nested = path.join(root, 'ADISilhouette');
  if (fs.existsSync(path.join(nested, 'ADI Silhouette.exe'))) {
    return { appDir: nested, executable: path.join(nested, 'ADI Silhouette.exe') };
  }
  const executable = path.join(root, 'ADI Silhouette.exe');
  if (fs.existsSync(executable)) return { appDir: root, executable };
  return null;
}

async function prepareRelease(entry, options) {
  const jobRoot = options.jobRoot;
  const onProgress = typeof options.onProgress === 'function' ? options.onProgress : () => {};
  fs.mkdirSync(jobRoot, { recursive: true });
  const archivePath = path.join(jobRoot, 'payload.7z');
  try {
    if (!entry.sha256) throw new Error('GitHub 未提供该版本的 SHA-256 校验信息。');
    let stat = null;
    try {
      stat = fs.statSync(archivePath);
    } catch (_error) {}
    if (!stat || stat.size !== entry.size) {
      fs.rmSync(archivePath, { force: true });
      const downloadedByCurl = await downloadViaCurl(entry, archivePath, onProgress);
      if (!downloadedByCurl) {
        let usedSingle = false;
        try {
          await downloadSegmented(entry, archivePath, onProgress);
        } catch (error) {
          if (error && error.code === 'RANGE_UNSUPPORTED') {
            usedSingle = true;
            for (let i = 0; i < ROLLBACK_SEGMENTS; i += 1) {
              fs.rmSync(`${archivePath}.part${i}`, { force: true });
            }
            await downloadSingle(entry, archivePath, onProgress);
          } else {
            throw error;
          }
        }
        if (usedSingle) onProgress({ phase: 'download', percent: 86, bytes: entry.size, total: entry.size });
      }
    }
    onProgress({ phase: 'verify', percent: 88 });
    const actualSize = fs.statSync(archivePath).size;
    if (actualSize !== entry.size) {
      fs.rmSync(archivePath, { force: true });
      throw new Error('下载文件大小校验失败，请重试。');
    }
    const digest = await hashFile(archivePath);
    if (digest !== entry.sha256) {
      fs.rmSync(archivePath, { force: true });
      throw new Error('下载文件 SHA-256 校验失败，请重试。');
    }
    onProgress({ phase: 'extract', percent: 90 });
    const extractRoot = path.join(jobRoot, 'extract');
    fs.rmSync(extractRoot, { recursive: true, force: true });
    fs.mkdirSync(extractRoot, { recursive: true });
    const sevenZipPath = options.sevenZipPath;
    if (!sevenZipPath || !fs.existsSync(sevenZipPath)) {
      throw new Error('找不到内置的 7-Zip 解压组件。');
    }
    await runProcess(sevenZipPath, ['x', '-y', `-o${extractRoot}`, archivePath]);
    const found = findExtractedApp(extractRoot);
    if (!found) throw new Error('旧版本压缩包中没有找到主程序。');
    let packagedVersion = '';
    try {
      packagedVersion = fs.readFileSync(path.join(found.appDir, 'version.txt'), 'utf8').trim();
    } catch (_error) {}
    if (packagedVersion && packagedVersion !== entry.version) {
      throw new Error(`旧版本压缩包版本不符（${packagedVersion}）。`);
    }
    fs.rmSync(archivePath, { force: true });
    return { jobRoot, extractRoot, appDir: found.appDir, executable: found.executable };
  } catch (error) {
    throw error;
  }
}

function quotePowerShell(value) {
  return `'${String(value).replace(/'/g, "''")}'`;
}

function launchRollbackSwap(options) {
  const {
    appDir,
    stageAppDir,
    jobRoot,
    currentPid,
    wasInstalled,
    displayVersion,
    logPath
  } = options;
  // Keep the existing uninstaller next to the rolled-back build so Windows
  // Apps & features remains usable even when the old release shipped without
  // its own uninstaller.
  const stageUninstaller = path.join(stageAppDir, 'uninstall.exe');
  if (!fs.existsSync(stageUninstaller)) {
    const currentUninstaller = path.join(appDir, 'uninstall.exe');
    try {
      if (fs.existsSync(currentUninstaller)) {
        fs.copyFileSync(currentUninstaller, stageUninstaller);
      }
    } catch (_error) {}
  }
  const scriptPath = path.join(jobRoot, 'apply-rollback.ps1');
  const helperTempDir = process.env.TEMP || os.tmpdir();
  const script = [
    "$ErrorActionPreference = 'Stop'",
    `$logPath = ${quotePowerShell(logPath)}`,
    "function Write-RollbackLog($message) { try { Add-Content -LiteralPath $logPath -Value (('[{0}] {1}' -f (Get-Date -Format o), $message)) -Encoding UTF8 } catch {} }",
    `$tempDir = ${quotePowerShell(helperTempDir)}`,
    // A helper that inherits the app directory as its current directory keeps
    // a handle on that directory and cannot rename it from inside. Leave it
    // before waiting for the running app to exit.
    'Set-Location -LiteralPath $tempDir',
    `$appDir = ${quotePowerShell(appDir)}`,
    `$stageDir = ${quotePowerShell(stageAppDir)}`,
    `$jobRoot = ${quotePowerShell(jobRoot)}`,
    `$displayVersion = ${quotePowerShell(displayVersion || '')}`,
    `$wasInstalled = ${wasInstalled ? '$true' : '$false'}`,
    `$ownerPid = ${Number(currentPid) || 0}`,
    'for ($i = 0; $i -lt 240; $i++) { if (-not (Get-Process -Id $ownerPid -ErrorAction SilentlyContinue)) { break }; Start-Sleep -Milliseconds 250 }',
    'Start-Sleep -Milliseconds 650',
    'Write-RollbackLog "Applying rollback"',
    '$backupDir = $null',
    '$lastRenameError = ""',
    'try {',
    '  for ($attempt = 0; $attempt -lt 160; $attempt++) {',
    '    try {',
    '      if (Test-Path -LiteralPath $appDir) {',
    "        $backupDir = $appDir + '.old-' + [Guid]::NewGuid().ToString('N')",
    '        Rename-Item -LiteralPath $appDir -NewName (Split-Path -Leaf $backupDir) -ErrorAction Stop',
    '      }',
    '      break',
    '    } catch { $lastRenameError = $_.Exception.Message; Start-Sleep -Milliseconds 250 }',
    '  }',
    '  if (Test-Path -LiteralPath $appDir) { Write-RollbackLog ("Rename last error: " + $lastRenameError); throw "无法释放当前程序目录。" }',
    '  New-Item -ItemType Directory -Force -Path $appDir | Out-Null',
    '  Copy-Item -Path (Join-Path $stageDir "*") -Destination $appDir -Recurse -Force -ErrorAction Stop',
    '  if ($wasInstalled -and $displayVersion) {',
    "    try { $key = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\ADISilhouette'; if (Test-Path $key) { Set-ItemProperty -Path $key -Name DisplayVersion -Value $displayVersion -ErrorAction SilentlyContinue } } catch {}",
    '  }',
    "  Write-RollbackLog 'Files replaced; launching rolled-back build'",
    "  Start-Process -FilePath (Join-Path $appDir 'ADI Silhouette.exe') -WorkingDirectory $appDir",
    '  if ($backupDir -and (Test-Path -LiteralPath $backupDir)) { Start-Sleep -Milliseconds 600; Remove-Item -LiteralPath $backupDir -Recurse -Force -ErrorAction SilentlyContinue }',
    '  Remove-Item -LiteralPath $jobRoot -Recurse -Force -ErrorAction SilentlyContinue',
    '} catch {',
    '  Write-RollbackLog ("Rollback failed: " + $_.Exception.Message)',
    '  try {',
    '    if ($backupDir -and (Test-Path -LiteralPath $backupDir)) {',
    '      if (Test-Path -LiteralPath $appDir) { Remove-Item -LiteralPath $appDir -Recurse -Force -ErrorAction SilentlyContinue }',
    '      Rename-Item -LiteralPath $backupDir -NewName (Split-Path -Leaf $appDir) -ErrorAction SilentlyContinue',
    '      Start-Process -FilePath (Join-Path $appDir "ADI Silhouette.exe") -WorkingDirectory $appDir',
    '      Write-RollbackLog "Previous version restored"',
    '    }',
    '  } catch { Write-RollbackLog ("Restore failed: " + $_.Exception.Message) }',
    '  exit 1',
    '}'
  ].join('\r\n');
  fs.writeFileSync(scriptPath, '\uFEFF' + script, 'utf8');
  // Start the helper through PowerShell's Start-Process (ShellExecute). A
  // plain detached spawn inherits some host process jobs; when Electron exits
  // the job can take the helper down with it, leaving the downloaded files
  // staged but never applied. The short launcher below exits immediately,
  // while the PowerShell worker it creates is independent and survives.
  const powerShellPath = path.join(
    process.env.SystemRoot || 'C:\\Windows',
    'System32',
    'WindowsPowerShell',
    'v1.0',
    'powershell.exe'
  );
  const launcherCommand =
    'Start-Process -FilePath ' + quotePowerShell(powerShellPath) +
    ' -ArgumentList @(' +
    "'-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-WindowStyle','Hidden','-File'," +
    quotePowerShell(scriptPath) +
    ') -WindowStyle Hidden -WorkingDirectory ' + quotePowerShell(helperTempDir);
  const launcher = spawnSync(
    powerShellPath,
    ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', launcherCommand],
    { encoding: 'utf8', windowsHide: true, timeout: 15000 }
  );
  const launchError = launcher.error
    ? launcher.error.message
    : (launcher.status !== 0
      ? `helper launcher exited ${launcher.status}: ${String(launcher.stderr || '').trim()}`
      : '');
  if (launchError) {
    try {
      fs.appendFileSync(
        logPath,
        `[${new Date().toISOString()}] Failed to start rollback helper: ${launchError}\r\n`,
        'utf8'
      );
    } catch (_error) {}
    throw new Error('无法启动版本切换程序：' + launchError);
  }
  try {
    fs.appendFileSync(
      logPath,
      `[${new Date().toISOString()}] Rollback helper requested via Start-Process\r\n`,
      'utf8'
    );
  } catch (_error) {}
  return { scriptPath, logPath };
}

function rollbackStagingBase() {
  const local = process.env.LOCALAPPDATA || os.homedir();
  return path.join(local, 'ADISilhouetteSetup', 'rollback');
}

module.exports = {
  buildRollbackEntry,
  fetchRollbackCandidates,
  prepareRelease,
  launchRollbackSwap,
  rollbackStagingBase,
  parseReleaseVersion
};
