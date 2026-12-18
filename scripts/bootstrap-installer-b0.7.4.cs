// ADI Silhouette - b0.7.4 download bootstrap installer
// Small WinForms launcher: downloads the portable 7z in parallel ranges,
// verifies its SHA-256, extracts it with the embedded 7-Zip 7zr.exe and installs it under
// %LOCALAPPDATA%\ADISilhouette (or a user-chosen folder). The payload contains
// uninstall.exe, so an installed copy also gets an uninstall entry in
// HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\ADISilhouette.
//
// Build:
//   csc /target:winexe /codepage:65001 /out:release_b0.7.4\ADI-Silhouette-Setup-b0.7.4.exe
//       /win32icon:build\icon.ico scripts\bootstrap-installer-b0.7.4.cs
//       /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:System.Core.dll
//
// Optional switches:
//   /silent              install without showing the window
//   /base:<url>          override the download base URL (for tests)
//   /payload:<name>      override payload file name (default: adi-silhouette-b0.7.4-portable.7z)
//   /checksums:<name>    override checksum file name (default: SHA256SUMS-b0.7.4.txt)
//   /no-launch           do not start the app after a silent install (for tests)
//   /dir:<path>          install to a custom folder
//   /no-shortcut         do not create/update the desktop shortcut
//   /local               use the 7z + checksum beside this installer (offline test only)

using System;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Win32;

internal sealed class Options
{
    public bool Silent;
    public bool NoLaunch;
    public string InstallDir = "";
    public bool DesktopShortcut = true;
    public bool UseLocalPayload;
    public string BaseUrl = "https://github.com/wb48105574/adi-silhouette/releases/download/b0.7.4/";
    public string PayloadName = "adi-silhouette-b0.7.4-portable.7z";
    public string ChecksumName = "SHA256SUMS-b0.7.4.txt";

    public string PayloadUrl
    {
        get { return BaseUrl.TrimEnd('/') + "/" + PayloadName; }
    }

    public string ChecksumUrl
    {
        get { return BaseUrl.TrimEnd('/') + "/" + ChecksumName; }
    }

    public static Options Parse(string[] args)
    {
        Options o = new Options();
        foreach (string raw in args)
        {
            string a = raw.Trim();
            if (a.Equals("/silent", StringComparison.OrdinalIgnoreCase)
                || a.Equals("--silent", StringComparison.OrdinalIgnoreCase))
            {
                o.Silent = true;
            }
            else if (a.Equals("/no-launch", StringComparison.OrdinalIgnoreCase)
                || a.Equals("--no-launch", StringComparison.OrdinalIgnoreCase))
            {
                o.NoLaunch = true;
            }
            else if (a.StartsWith("/base:", StringComparison.OrdinalIgnoreCase))
            {
                o.BaseUrl = a.Substring(6);
            }
            else if (a.StartsWith("/payload:", StringComparison.OrdinalIgnoreCase))
            {
                o.PayloadName = a.Substring(9);
            }
            else if (a.StartsWith("/checksums:", StringComparison.OrdinalIgnoreCase))
            {
                o.ChecksumName = a.Substring(11);
            }
            else if (a.StartsWith("/dir:", StringComparison.OrdinalIgnoreCase))
            {
                o.InstallDir = a.Substring(5).Trim().Trim('"');
            }
            else if (a.Equals("/no-shortcut", StringComparison.OrdinalIgnoreCase)
                || a.Equals("--no-shortcut", StringComparison.OrdinalIgnoreCase))
            {
                o.DesktopShortcut = false;
            }
            else if (a.Equals("/shortcut", StringComparison.OrdinalIgnoreCase)
                || a.Equals("--shortcut", StringComparison.OrdinalIgnoreCase))
            {
                o.DesktopShortcut = true;
            }
            else if (a.Equals("/local", StringComparison.OrdinalIgnoreCase)
                || a.Equals("--local", StringComparison.OrdinalIgnoreCase))
            {
                o.UseLocalPayload = true;
            }
        }
        return o;
    }
}

internal sealed class InstallerCore
{
    private const string UserAgent = "ADI-Silhouette-Setup/b0.7.4 (+https://github.com/wb48105574/adi-silhouette)";
    // Stop only after this many consecutive attempts make NO progress.
    // While a flaky connection keeps adding bytes, RANGE resume may continue
    // for as many attempts as it needs (no artificial 120-attempt ceiling).
    private const int MaxAttempts = 10;
    private const int SegmentCount = 8;
    private const int SegmentMaxStalls = 4;
    private const long ExpectedPayloadBytes = 114445373L;
    private const string DefaultPayloadUrl =
        "https://github.com/wb48105574/adi-silhouette/releases/download/b0.7.4/adi-silhouette-b0.7.4-portable.7z";
    private const string DefaultPayloadSha256 =
        "22bd1a69c6f0260c88172aeb6d7dd0532adfa85875eee9201ec2aeb2bd04949d";
    private const long DefaultPayloadSize = 114444060L;
    private static readonly object LogLock = new object();

    private const string UninstallRegistryKey =
        @"Software\Microsoft\Windows\CurrentVersion\Uninstall\ADISilhouette";

    private readonly Options options;
    private readonly Action<string> status;
    private readonly Action<long, long> progress;
    private readonly Action<string> log;
    private readonly Func<bool> isCancelled;
    private readonly Action<WebRequest> setActiveRequest;
    private string activeJobDir;

    static InstallerCore()
    {
        // .NET's HTTP stack can default to older TLS/CRL behaviour on some
        // Windows installs. GitHub requires TLS 1.2; skipping the online CRL
        // lookup also avoids a second, slow connection that frequently times
        // out on restricted networks. The payload SHA-256 is still verified.
        try
        {
            ServicePointManager.SecurityProtocol =
                (SecurityProtocolType)3072 | SecurityProtocolType.Tls11 | SecurityProtocolType.Tls;
            ServicePointManager.CheckCertificateRevocationList = false;
            ServicePointManager.DefaultConnectionLimit = 8;
        }
        catch
        {
        }
    }

    public InstallerCore(
        Options options,
        Action<string> status,
        Action<long, long> progress,
        Action<string> log,
        Func<bool> isCancelled,
        Action<WebRequest> setActiveRequest)
    {
        this.options = options;
        this.status = status ?? delegate { };
        this.progress = progress ?? delegate { };
        this.log = log ?? delegate { };
        this.isCancelled = isCancelled ?? delegate { return false; };
        this.setActiveRequest = setActiveRequest ?? delegate { };
    }

    // A failed job is not resumed by a later installer window (every window
    // owns a fresh job folder). Remove its partial files instead of leaving
    // misleading leftovers on disk.
    public void CleanupJobDirectory()
    {
        string dir = activeJobDir;
        activeJobDir = null;
        if (string.IsNullOrEmpty(dir)) return;
        try
        {
            if (Directory.Exists(dir))
            {
                Directory.Delete(dir, true);
                log("Incomplete download removed: " + dir);
            }
        }
        catch (Exception ex)
        {
            log("Could not remove incomplete download: " + ex.Message);
        }
    }

    public static string CacheDirectory
    {
        get
        {
            return Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "ADISilhouetteSetup");
        }
    }

    public static string InstallDirectory
    {
        get
        {
            return Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "ADISilhouette");
        }
    }

    public static string ResolveInstallDirectory(string raw, out string error)
    {
        error = null;
        string text = (raw ?? "").Trim().Trim('"');
        if (text.Length == 0) text = InstallDirectory;
        string full;
        try
        {
            full = Path.GetFullPath(Environment.ExpandEnvironmentVariables(text));
        }
        catch (Exception ex)
        {
            error = "安装位置无效：" + ex.Message;
            return null;
        }

        string root = Path.GetPathRoot(full) ?? "";
        if (full.TrimEnd('\\', '/').Equals(root.TrimEnd('\\', '/'), StringComparison.OrdinalIgnoreCase))
        {
            error = "不能直接安装到磁盘根目录，请选择一个文件夹。";
            return null;
        }
        if (full.Length > 220)
        {
            error = "安装位置太长了，请选择一个更短的路径。";
            return null;
        }

        try
        {
            if (Directory.Exists(full))
            {
                bool empty = Directory.GetFileSystemEntries(full).Length == 0;
                bool looksLikeUs = File.Exists(Path.Combine(full, "ADI Silhouette.exe"));
                if (!empty && !looksLikeUs)
                {
                    error =
                        "所选文件夹里已经有其他文件。\n为了不误删你的文件，请选择一个新的或空的文件夹。";
                    return null;
                }
            }
        }
        catch (Exception ex)
        {
            error = "无法访问所选安装位置：" + ex.Message;
            return null;
        }

        if (full.Length > root.Length)
        {
            full = full.TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);
        }
        return full;
    }

    public static void WriteLog(string message)
    {
        try
        {
            Directory.CreateDirectory(CacheDirectory);
            lock (LogLock)
            {
                File.AppendAllText(
                    Path.Combine(CacheDirectory, "install.log"),
                    "[" + DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss") + "] " + message + Environment.NewLine,
                    Encoding.UTF8);
            }
        }
        catch
        {
            // A log is convenient, never required for installation.
        }
    }

    public void Run()
    {
        Directory.CreateDirectory(CacheDirectory);
        string targetError;
        string target = ResolveInstallDirectory(options.InstallDir, out targetError);
        if (targetError != null)
        {
            throw new InvalidOperationException(targetError);
        }
        // Every installer window gets its own job folder. Running two
        // installers at once must never fight over a shared partial file.
        string jobDir = Path.Combine(
            CacheDirectory,
            "jobs",
            "job-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(jobDir);
        activeJobDir = jobDir;
        string partPath = Path.Combine(jobDir, options.PayloadName);
        log(
            "Start. base=" + options.BaseUrl + " payload=" + options.PayloadName +
            " job=" + jobDir + " target=" + target +
            " shortcut=" + options.DesktopShortcut +
            " launch=" + (!options.NoLaunch));

        string localDir = Path.GetDirectoryName(Application.ExecutablePath);
        string localPayload = Path.Combine(localDir, options.PayloadName);
        string localChecksum = Path.Combine(localDir, options.ChecksumName);
        string expectedHash;
        string verifiedPath;
        if (options.UseLocalPayload && File.Exists(localPayload) && File.Exists(localChecksum))
        {
            // Explicit opt-in only: /local uses the 7z beside the installer.
            // The normal path always downloads from the published release.
            SetStatus("正在读取同目录安装包…");
            expectedHash = ExpectedHashFromText(File.ReadAllText(localChecksum, Encoding.UTF8));
            log("Local payload (explicit /local): " + localPayload);
            log("Expected SHA-256: " + expectedHash);
            SetStatus("正在复制同目录安装包…");
            File.Copy(localPayload, partPath, true);
            if (!HashFile(partPath).Equals(expectedHash, StringComparison.OrdinalIgnoreCase))
            {
                throw new InvalidDataException(
                    "同目录安装包校验失败。请重新下载完整的 7z 文件后再试。");
            }
            verifiedPath = partPath;
        }
        else
        {
            bool isDefaultSource = options.PayloadUrl.Equals(
                DefaultPayloadUrl, StringComparison.OrdinalIgnoreCase);
            if (isDefaultSource)
            {
                expectedHash = DefaultPayloadSha256;
                log("Expected SHA-256 (built-in): " + expectedHash);
            }
            else
            {
                SetStatus("正在连接官方发布页…");
                expectedHash = FetchExpectedHash();
                log("Expected SHA-256: " + expectedHash);
            }
            SetStatus("正在准备下载…");
            verifiedPath = DownloadWithResume(
                partPath,
                expectedHash,
                isDefaultSource ? DefaultPayloadSize : 0L);
        }
        progress(1, 1);
        log("Downloaded and verified: " + verifiedPath);

        SetStatus("校验通过，正在解压…");
        string extractRoot = ExtractPayload(verifiedPath);
        try
        {
            string source = Path.Combine(extractRoot, "ADISilhouette");
            string exeSource = Path.Combine(source, "ADI Silhouette.exe");
            if (!File.Exists(exeSource))
            {
                throw new InvalidDataException("安装包内没有找到 ADI Silhouette.exe。");
            }

            StopRunningApp();
            SetStatus("正在安装到本机…");
            if (Directory.Exists(target))
            {
                try
                {
                    Directory.Delete(target, true);
                }
                catch (Exception ex)
                {
                    throw new IOException(
                        "无法替换旧的安装文件。请先完全关闭 ADI Silhouette 后重试。\n" + ex.Message);
                }
            }
            CopyDirectory(source, target);
            if (options.DesktopShortcut)
            {
                CreateShortcut(target);
            }
            else
            {
                log("Desktop shortcut skipped by user choice.");
            }
            WriteUninstallRegistry(target);
            log("Installed to " + target);
            TryDeleteFile(verifiedPath);
            try { if (Directory.Exists(jobDir)) Directory.Delete(jobDir, true); } catch { }
            if (activeJobDir == jobDir) activeJobDir = null;
            SetStatus("安装完成。");
        }
        finally
        {
            try { Directory.Delete(extractRoot, true); } catch { }
        }
    }

    private void SetStatus(string text)
    {
        log("STATUS: " + text);
        status(text);
    }

    private void CheckCancelled()
    {
        if (isCancelled())
        {
            throw new OperationCanceledException();
        }
    }

    private string FetchExpectedHash()
    {
        Exception last = null;
        for (int attempt = 1; attempt <= 4; attempt++)
        {
            CheckCancelled();
            try
            {
                return ExpectedHashFromText(DownloadSmallText(options.ChecksumUrl));
            }
            catch (OperationCanceledException)
            {
                throw;
            }
            catch (Exception ex)
            {
                last = ex;
                log("Checksum fetch attempt " + attempt + " failed: " + ex.Message);
                if (attempt < 4)
                {
                    Thread.Sleep(1000 * attempt);
                }
            }
        }
        throw new IOException("无法读取官方校验文件，请检查网络后重试。", last);
    }

    private string ExpectedHashFromText(string text)
    {
        foreach (string raw in text.Replace("\r", "\n").Split('\n'))
        {
            string line = raw.Trim();
            if (line.Length == 0) continue;
            string[] parts = line.Split(new char[] { ' ', '\t' }, StringSplitOptions.RemoveEmptyEntries);
            if (parts.Length < 2) continue;
            string name = parts[1].TrimStart('*');
            if (!name.Equals(options.PayloadName, StringComparison.OrdinalIgnoreCase)) continue;
            string hash = parts[0].Trim().ToLowerInvariant();
            if (hash.Length == 64)
            {
                return hash;
            }
        }
        throw new InvalidDataException(
            "校验文件中没有找到 " + options.PayloadName + " 的 SHA-256。");
    }

    private string DownloadSmallText(string url)
    {
        for (int attempt = 1; attempt <= 3; attempt++)
        {
            CheckCancelled();
            HttpWebRequest request = (HttpWebRequest)WebRequest.Create(url);
            request.UserAgent = UserAgent;
            request.Timeout = 20000;
            request.ReadWriteTimeout = 20000;
            request.AllowAutoRedirect = true;
            request.KeepAlive = false;
            setActiveRequest(request);
            try
            {
                using (HttpWebResponse response = (HttpWebResponse)request.GetResponse())
                using (Stream stream = response.GetResponseStream())
                using (StreamReader reader = new StreamReader(stream, Encoding.UTF8, true))
                {
                    return reader.ReadToEnd();
                }
            }
            catch
            {
                if (isCancelled()) throw new OperationCanceledException();
                if (attempt == 3) throw;
                Thread.Sleep(1000 * attempt);
            }
            finally
            {
                setActiveRequest(null);
            }
        }
        throw new IOException("checksum download failed");
    }

    private string DownloadWithResume(string partPath, string expectedHash, long knownTotal)
    {
        // Windows 10/11 ships curl.exe (Schannel). Try a few public mirrors
        // for the official release first (mainland GitHub can stall at 0 B/s),
        // then the official URL. Every source must pass the same built-in
        // SHA-256 check before installation. Custom /base URLs are never
        // rewritten through mirrors.
        string curlPath = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.System),
            "curl.exe");
        string[] sourceBases = BuildPayloadSources();
        Exception lastError = null;
        if (File.Exists(curlPath))
        {
            foreach (string sourceBase in sourceBases)
            {
                CheckCancelled();
                options.BaseUrl = sourceBase;
                string payloadUrl = options.PayloadUrl;
                log("Trying source: " + payloadUrl);
                if (!ProbeSource(curlPath, payloadUrl))
                {
                    log("Source probe was not usable; trying next source.");
                    continue;
                }
                try
                {
                    string segmented = DownloadWithSegmentedCurl(
                        partPath, expectedHash, curlPath, knownTotal);
                    if (segmented != null) return segmented;
                    log("Segmented download unavailable; using a single connection.");
                }
                catch (OperationCanceledException)
                {
                    throw;
                }
                catch (Exception ex)
                {
                    lastError = ex;
                    ClearSegmentFiles(partPath);
                    log("Segmented download stopped: " + ex.Message + ". Trying a single connection.");
                }
                try
                {
                    return DownloadWithCurl(partPath, expectedHash, curlPath);
                }
                catch (OperationCanceledException)
                {
                    throw;
                }
                catch (Exception ex)
                {
                    lastError = ex;
                    log("System curl downloader stopped: " + ex.Message + ". Trying next source.");
                }
            }
            log("All curl sources failed; trying built-in HTTP downloader.");
        }
        try
        {
            return DownloadWithHttpResume(partPath, expectedHash);
        }
        catch (Exception ex)
        {
            if (lastError == null) lastError = ex;
            throw new IOException("所有下载源都失败了：" + lastError.Message, lastError);
        }
    }

    private string[] BuildPayloadSources()
    {
        string canonical = options.BaseUrl;
        if (!options.PayloadUrl.Equals(DefaultPayloadUrl, StringComparison.OrdinalIgnoreCase))
        {
            return new string[] { canonical };
        }
        // Known public GitHub download proxies that were tested to answer
        // Range requests. SHA-256 verification below makes any mirror tampering
        // unacceptable. The official URL remains the final fallback.
        return new string[]
        {
            "https://ghfast.top/" + canonical,
            "https://gh-proxy.org/" + canonical,
            "https://gh-proxy.com/" + canonical,
            "https://ghproxy.net/" + canonical,
            canonical
        };
    }

    private bool ProbeSource(string curlPath, string payloadUrl)
    {
        try
        {
            string args =
                "--location --fail --silent --show-error --ssl-no-revoke " +
                "--connect-timeout 6 --max-time 15 --range 0-1023 " +
                "-o NUL -w \"%{http_code}\" \"" + payloadUrl + "\"";
            ProcessStartInfo info = new ProcessStartInfo(curlPath, args);
            info.UseShellExecute = false;
            info.CreateNoWindow = true;
            info.RedirectStandardOutput = true;
            info.RedirectStandardError = true;
            using (Process process = Process.Start(info))
            {
                if (process == null) return false;
                string output = process.StandardOutput.ReadToEnd();
                process.StandardError.ReadToEnd();
                if (!process.WaitForExit(18000))
                {
                    try { process.Kill(); } catch { }
                    log("Source probe timed out.");
                    return false;
                }
                string code = output.Trim();
                bool ok = process.ExitCode == 0 && (code == "206" || code == "200");
                log("Source probe: " + code + " " + payloadUrl);
                return ok;
            }
        }
        catch (Exception ex)
        {
            log("Source probe failed: " + ex.Message);
            return false;
        }
    }

    private void ClearSegmentFiles(string partPath)
    {
        for (int i = 0; i < SegmentCount; i++)
        {
            TryDeleteFile(partPath + ".seg" + i);
            TryDeleteFile(partPath + ".seg" + i + ".tmp");
        }
    }

    private string DownloadWithSegmentedCurl(
        string partPath, string expectedHash, string curlPath, long knownTotal)
    {
        long total = knownTotal > 0 ? knownTotal : QueryRemoteLength(curlPath);
        if (total <= 0)
        {
            log("Remote length or Range support unknown; cannot split this response.");
            return null;
        }
        if (total < 4L * 1024L * 1024L)
        {
            return null;
        }

        int parts = SegmentCount;
        string[] segments = new string[parts];
        Thread[] threads = new Thread[parts];
        Exception failure = null;
        object gate = new object();
        log("Segmented download: " + parts + " connections, bytes=" + total);
        for (int i = 0; i < parts; i++)
        {
            int index = i;
            long start = total * i / parts;
            long end = total * (i + 1) / parts - 1;
            segments[i] = partPath + ".seg" + i;
            threads[i] = new Thread(new ThreadStart(delegate
            {
                try
                {
                    DownloadSegment(curlPath, start, end, segments[index], index);
                }
                catch (Exception ex)
                {
                    lock (gate)
                    {
                        if (failure == null) failure = ex;
                    }
                }
            }));
            threads[i].IsBackground = true;
            threads[i].Start();
        }

        while (true)
        {
            bool alive = false;
            long have = 0;
            for (int i = 0; i < parts; i++)
            {
                if (threads[i].IsAlive) alive = true;
                try
                {
                    long segmentBytes = 0;
                    if (File.Exists(segments[i]))
                        segmentBytes += new FileInfo(segments[i]).Length;
                    // curl writes the in-flight bytes to "<segment>.tmp" and
                    // renames/appends only after the process exits. Counting
                    // only the final segment file made the UI stay at 0.0 MB
                    // until a chunk finished, even while bytes were flowing.
                    string tempSegment = segments[i] + ".tmp";
                    if (File.Exists(tempSegment))
                        segmentBytes += new FileInfo(tempSegment).Length;
                    have += segmentBytes;
                }
                catch
                {
                }
            }
            if (have > total) have = total;
            progress(have, total);
            // Show the numeric progress only in the detail line (the one
            // populated by progress(have, total)); keeping a second copy in
            // the status line can briefly disagree or fall back to an old
            // embedded total, which looks like two different file sizes.
            status("正在多线程下载…");
            if (!alive) break;
            CheckCancelled();
            Thread.Sleep(250);
        }
        for (int i = 0; i < parts; i++) threads[i].Join();
        if (failure != null)
        {
            throw new IOException("分段下载失败：" + failure.Message, failure);
        }

        for (int i = 0; i < parts; i++)
        {
            long want = total * (i + 1) / parts - total * i / parts;
            long got = File.Exists(segments[i]) ? new FileInfo(segments[i]).Length : 0;
            if (got != want)
            {
                throw new IOException(
                    "分段 " + (i + 1) + " 不完整：" + got + "/" + want + " 字节。");
            }
        }

        using (FileStream output = new FileStream(
            partPath, FileMode.Create, FileAccess.Write, FileShare.Read, 131072))
        {
            for (int i = 0; i < parts; i++)
            {
                using (FileStream input = File.OpenRead(segments[i]))
                {
                    input.CopyTo(output, 131072);
                }
            }
        }
        long merged = new FileInfo(partPath).Length;
        string actual = HashFile(partPath);
        if (merged != total ||
            !actual.Equals(expectedHash, StringComparison.OrdinalIgnoreCase))
        {
            TryDeleteFile(partPath);
            throw new InvalidDataException(
                "多线程合并后的 SHA-256 校验失败。expected=" + expectedHash + " actual=" + actual);
        }
        for (int i = 0; i < parts; i++) TryDeleteFile(segments[i]);
        log(
            "Segmented download verified. bytes=" + merged +
            " connections=" + parts + " sha256=" + actual);
        return partPath;
    }

    private long QueryRemoteLength(string curlPath)
    {
        try
        {
            ProcessStartInfo info = new ProcessStartInfo(
                curlPath,
                "--silent --show-error --location --head --max-time 25 --ssl-no-revoke " +
                "--user-agent \"" + UserAgent + "\" \"" + options.PayloadUrl + "\"");
            info.UseShellExecute = false;
            info.CreateNoWindow = true;
            info.RedirectStandardOutput = true;
            info.RedirectStandardError = true;
            using (Process process = Process.Start(info))
            {
                string output = process.StandardOutput.ReadToEnd();
                process.StandardError.ReadToEnd();
                if (!process.WaitForExit(30000))
                {
                    try { process.Kill(); } catch { }
                    return 0;
                }
                long length = 0;
                bool rangeOk = false;
                using (System.IO.StringReader reader = new System.IO.StringReader(output))
                {
                    string line;
                    while ((line = reader.ReadLine()) != null)
                    {
                        string trimmed = line.Trim();
                        if (trimmed.StartsWith("HTTP/", StringComparison.OrdinalIgnoreCase))
                        {
                            length = 0;
                            rangeOk = false;
                        }
                        else if (trimmed.StartsWith("content-length:", StringComparison.OrdinalIgnoreCase))
                        {
                            long parsed;
                            if (long.TryParse(trimmed.Substring(15).Trim(), out parsed)) length = parsed;
                        }
                        else if (trimmed.StartsWith("accept-ranges:", StringComparison.OrdinalIgnoreCase)
                            && trimmed.IndexOf("bytes", StringComparison.OrdinalIgnoreCase) >= 0)
                        {
                            rangeOk = true;
                        }
                    }
                }
                if (length > 0 && rangeOk) return length;
            }
        }
        catch
        {
        }
        return 0;
    }

    private void DownloadSegment(
        string curlPath, long start, long end, string segmentPath, int index)
    {
        long want = end - start + 1;
        int stalled = 0;
        while (true)
        {
            CheckCancelled();
            long have = File.Exists(segmentPath) ? new FileInfo(segmentPath).Length : 0;
            if (have >= want) return;
            if (have > want)
            {
                TryDeleteFile(segmentPath);
                have = 0;
            }
            string tempPath = segmentPath + ".tmp";
            TryDeleteFile(tempPath);
            string args =
                "--location --fail --silent --show-error --ssl-no-revoke " +
                "--connect-timeout 30 --speed-time 45 --speed-limit 128 " +
                "--range " + (start + have) + "-" + end +
                " --output \"" + tempPath + "\" \"" + options.PayloadUrl + "\"";
            ProcessStartInfo info = new ProcessStartInfo(curlPath, args);
            info.UseShellExecute = false;
            info.CreateNoWindow = true;
            info.RedirectStandardError = true;
            int exitCode;
            using (Process process = Process.Start(info))
            {
                if (process == null) throw new IOException("无法启动 curl.exe。");
                string errorText = process.StandardError.ReadToEnd();
                process.WaitForExit();
                exitCode = process.ExitCode;
            }
            long got = File.Exists(tempPath) ? new FileInfo(tempPath).Length : 0;
            long remaining = want - have;
            if (got > remaining)
            {
                TryDeleteFile(tempPath);
                throw new IOException(
                    "分段 " + (index + 1) + " 返回的字节超过请求范围（服务器可能忽略了 Range）。");
            }
            if (got > 0)
            {
                using (FileStream destination = new FileStream(
                    segmentPath, FileMode.Append, FileAccess.Write, FileShare.Read))
                using (FileStream source = File.OpenRead(tempPath))
                {
                    source.CopyTo(destination, 131072);
                }
            }
            TryDeleteFile(tempPath);
            long now = File.Exists(segmentPath) ? new FileInfo(segmentPath).Length : 0;
            if (now >= want) return;
            if (now > have) stalled = 0; else stalled++;
            log(
                "Segment " + (index + 1) + "/" + SegmentCount + ": " + now + "/" + want +
                " (curl exit " + exitCode + ", no-progress " + stalled + ")");
            if (stalled >= SegmentMaxStalls)
            {
                throw new IOException("分段 " + (index + 1) + " 连续没有取得新进度。");
            }
            if (stalled > 0) Thread.Sleep(500);
        }
    }

    private string DownloadWithCurl(string partPath, string expectedHash, string curlPath)
    {
        int stalled = 0;
        if (File.Exists(partPath) && HashFile(partPath).Equals(expectedHash, StringComparison.OrdinalIgnoreCase))
        {
            long complete = new FileInfo(partPath).Length;
            progress(complete, Math.Max(ExpectedPayloadBytes, complete));
            return partPath;
        }
        while (stalled < MaxAttempts)
        {
            CheckCancelled();
            long before = File.Exists(partPath) ? new FileInfo(partPath).Length : 0;
            string args =
                "--location --fail --silent --show-error --ssl-no-revoke " +
                "--connect-timeout 20 --speed-time 45 --speed-limit 128 " +
                "--output \"" + partPath + "\"";
            if (before > 0) args += " --continue-at -";
            args += " \"" + options.PayloadUrl + "\"";

            ProcessStartInfo info = new ProcessStartInfo(curlPath, args);
            info.UseShellExecute = false;
            info.CreateNoWindow = true;
            info.WindowStyle = ProcessWindowStyle.Hidden;
            info.RedirectStandardError = true;
            info.RedirectStandardOutput = true;

            int exitCode = -1;
            string stderr = "";
            using (Process process = Process.Start(info))
            {
                if (process == null) throw new IOException("无法启动 curl.exe。");
                long last = before;
                DateTime lastMove = DateTime.UtcNow;
                while (!process.WaitForExit(250))
                {
                    if (isCancelled())
                    {
                        try { if (!process.HasExited) process.Kill(); } catch { }
                        throw new OperationCanceledException();
                    }
                    long now = File.Exists(partPath) ? new FileInfo(partPath).Length : before;
                    if (now != last)
                    {
                        last = now;
                        lastMove = DateTime.UtcNow;
                        progress(now, Math.Max(ExpectedPayloadBytes, now));
                    }
                    else if ((DateTime.UtcNow - lastMove).TotalSeconds > 90)
                    {
                        // curl normally enforces --speed-time itself. This
                        // watchdog also covers DNS or proxy stalls.
                        try { if (!process.HasExited) process.Kill(); } catch { }
                        break;
                    }
                }
                if (!process.HasExited)
                {
                    try { process.Kill(); } catch { }
                }
                try { process.WaitForExit(2000); } catch { }
                try { exitCode = process.ExitCode; } catch { exitCode = -1; }
                try { stderr = process.StandardError.ReadToEnd(); } catch { stderr = ""; }
            }

            long after = File.Exists(partPath) ? new FileInfo(partPath).Length : 0;
            progress(after, Math.Max(ExpectedPayloadBytes, after));
            if (exitCode == 0)
            {
                SetStatus("下载完成，正在校验 SHA-256…");
                string actual = HashFile(partPath);
                if (actual.Equals(expectedHash, StringComparison.OrdinalIgnoreCase))
                {
                    log("curl: read to EOF. bytes=" + after + " · SHA-256 verified");
                    return partPath;
                }
                log("curl hash mismatch. expected=" + expectedHash + " actual=" + actual + ". Restarting download.");
                TryDeleteFile(partPath);
                stalled++;
                continue;
            }

            if (exitCode == 33)
            {
                // Server refused a Range request. Remove the partial file and
                // let the next attempt start again from byte 0.
                log("curl cannot resume this response; restarting download from zero.");
                TryDeleteFile(partPath);
                stalled = 0;
                Thread.Sleep(200);
                continue;
            }

            log("curl interrupted (exit=" + exitCode + "): " + stderr.Trim());
            if (after > before)
            {
                stalled = 0;
                SetStatus(
                    "连接中断，已保存 " + FormatMb(after) + "；正在自动断点续传…");
                Thread.Sleep(150);
            }
            else
            {
                stalled++;
                if (stalled >= MaxAttempts) break;
                SetStatus(
                    "暂未取得新进度（第 " + stalled + "/" + MaxAttempts +
                    " 次），稍后自动重试…");
                Thread.Sleep(Math.Min(6000, 700 + stalled * 450));
            }
        }
        throw new IOException(
            "系统下载器连续 " + MaxAttempts + " 次没有取得新进度，网络可能暂时不可用。" +
            "请检查网络后重新点击「安装」再试。");
    }

    // Managed fallback used only if the system curl.exe is unavailable or
    // cannot run. This used to be the primary downloader.
    private string DownloadWithHttpResume(string partPath, string expectedHash)
    {
        for (int outer = 0; outer < 3; outer++)
        {
            CheckCancelled();
            if (File.Exists(partPath) && HashFile(partPath).Equals(expectedHash, StringComparison.OrdinalIgnoreCase))
            {
                return partPath;
            }

            bool completed = false;
            for (int attempt = 0; attempt < MaxAttempts; attempt++)
            {
                CheckCancelled();
                long before = File.Exists(partPath) ? new FileInfo(partPath).Length : 0;
                try
                {
                    bool reachedEnd = DownloadOnce(partPath, attempt);
                    if (reachedEnd)
                    {
                        completed = true;
                        break;
                    }
                }
                catch (OperationCanceledException)
                {
                    throw;
                }
                catch (Exception ex)
                {
                    if (isCancelled()) throw new OperationCanceledException();
                    log("Download attempt " + (attempt + 1) + " interrupted: " + ex.Message);
                }

                if (attempt + 1 >= MaxAttempts)
                {
                    break;
                }
                long after = File.Exists(partPath) ? new FileInfo(partPath).Length : 0;
                SetStatus(
                    "连接中断，已保存 " + FormatMb(after) + "；自动从断点继续（第 " + (attempt + 2) + " 次尝试）…");
                Thread.Sleep(Math.Min(8000, 900 + attempt * 350));
            }

            if (completed)
            {
                SetStatus("下载完成，正在校验 SHA-256…");
                string actual;
                try
                {
                    actual = HashFile(partPath);
                }
                catch (IOException ex)
                {
                    log("Hash read failed: " + ex.Message);
                    actual = "";
                }
                if (actual.Equals(expectedHash, StringComparison.OrdinalIgnoreCase))
                {
                    return partPath;
                }
                log("Hash mismatch. expected=" + expectedHash + " actual=" + actual + ". Restarting download.");
                TryDeleteFile(partPath);
            }
        }
        throw new IOException(
            "下载没有完成，请检查网络后重新点击「安装」再试。\n" +
            "也可以从发布页手动下载 " + options.PayloadName + " 后解压使用。");
    }

    // Returns true when the HTTP response ended normally. Any interrupted
    // response throws; the next call resumes using HTTP Range from disk length.
    private bool DownloadOnce(string partPath, int attempt)
    {
        long offset = File.Exists(partPath) ? new FileInfo(partPath).Length : 0;
        HttpWebRequest request = (HttpWebRequest)WebRequest.Create(options.PayloadUrl);
        request.UserAgent = UserAgent;
        request.Timeout = 30000;
        request.ReadWriteTimeout = 45000;
        request.AllowAutoRedirect = true;
        request.KeepAlive = false;
        request.AutomaticDecompression = DecompressionMethods.None;
        if (offset > 0)
        {
            request.AddRange(offset);
        }
        setActiveRequest(request);
        try
        {
            using (HttpWebResponse response = (HttpWebResponse)request.GetResponse())
            {
                if (offset > 0 && response.StatusCode != HttpStatusCode.PartialContent)
                {
                    // Server ignored Range: safely start over rather than corrupting the file.
                    log("Server ignored Range; restarting download from zero.");
                    offset = 0;
                }
                long remaining = response.ContentLength;
                long total = remaining >= 0 ? offset + remaining : 0;
                using (FileStream file = new FileStream(
                    partPath,
                    offset > 0 ? FileMode.Append : FileMode.Create,
                    FileAccess.Write,
                    FileShare.Read,
                    131072))
                using (Stream stream = response.GetResponseStream())
                {
                    byte[] buffer = new byte[131072];
                    long done = offset;
                    progress(done, total);
                    int read;
                    while ((read = stream.Read(buffer, 0, buffer.Length)) > 0)
                    {
                        CheckCancelled();
                        file.Write(buffer, 0, read);
                        done += read;
                        progress(done, total);
                    }
                    file.Flush();
                    log("Attempt " + (attempt + 1) + ": read to EOF. bytes=" + done + " expected=" + total);
                    return remaining < 0 || done >= total;
                }
            }
        }
        catch (WebException ex)
        {
            if (isCancelled()) throw new OperationCanceledException();
            log("WebException: " + ex.Message + " status=" + (ex.Response == null ? "none" : ((HttpWebResponse)ex.Response).StatusCode.ToString()));
            throw;
        }
        finally
        {
            setActiveRequest(null);
        }
    }

    private string ExtractPayload(string archivePath)
    {
        string root = Path.Combine(
            Path.GetTempPath(),
            "adi-silhouette-setup-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(root);
        // Windows' built-in tar.exe does not support LZMA on every install
        // (notably fresh Windows 11 images). Use the bundled official
        // 7-Zip 7zr.exe instead so TLS/network success is not undone here.
        string toolPath = Path.Combine(
            Path.GetTempPath(),
            "adi-silhouette-7zr-" + Guid.NewGuid().ToString("N") + ".exe");
        try
        {
            using (Stream embedded = System.Reflection.Assembly.GetExecutingAssembly()
                .GetManifestResourceStream("7zr.exe"))
            {
                if (embedded == null)
                {
                    throw new InvalidOperationException("安装引导缺少内置 7z 解压组件。");
                }
                using (FileStream output = new FileStream(
                    toolPath, FileMode.Create, FileAccess.Write, FileShare.None))
                {
                    embedded.CopyTo(output);
                }
            }

            ProcessStartInfo info = new ProcessStartInfo(
                toolPath,
                "x -y -o\"" + root + "\" \"" + archivePath + "\"");
            info.UseShellExecute = false;
            info.CreateNoWindow = true;
            info.RedirectStandardError = true;
            info.RedirectStandardOutput = true;
            using (Process process = Process.Start(info))
            {
                Task<string> outTask = process.StandardOutput.ReadToEndAsync();
                Task<string> errTask = process.StandardError.ReadToEndAsync();
                if (!process.WaitForExit(180000))
                {
                    try { process.Kill(); } catch { }
                    throw new IOException("解压超时。");
                }
                string output = outTask.Result;
                string error = errTask.Result;
                log("7zr extraction exit=" + process.ExitCode);
                if (process.ExitCode != 0)
                {
                    string detail = (error.Length > 0 ? error : output).Trim();
                    int lineEnd = detail.IndexOf('\n');
                    if (lineEnd >= 0) detail = detail.Substring(0, lineEnd).Trim();
                    throw new IOException("解压失败：" + detail);
                }
            }
            return root;
        }
        finally
        {
            TryDeleteFile(toolPath);
        }
    }

    private void StopRunningApp()
    {
        Process[] processes = Process.GetProcessesByName("ADI Silhouette");
        if (processes.Length == 0) return;
        foreach (Process process in processes)
        {
            try
            {
                if (!process.HasExited)
                {
                    process.Kill();
                    process.WaitForExit(5000);
                }
            }
            catch
            {
                // Try again below / report via directory replacement.
            }
        }
        Thread.Sleep(1000);
        log("Stopped running ADI Silhouette processes.");
    }

    private static void CopyDirectory(string source, string destination)
    {
        Directory.CreateDirectory(destination);
        foreach (string directory in Directory.GetDirectories(source, "*", SearchOption.AllDirectories))
        {
            Directory.CreateDirectory(directory.Replace(source, destination));
        }
        foreach (string file in Directory.GetFiles(source, "*", SearchOption.AllDirectories))
        {
            File.Copy(file, file.Replace(source, destination), true);
        }
    }

    private static void CreateShortcut(string target)
    {
        try
        {
            string desktop = Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory);
            string shortcut = Path.Combine(desktop, "ADI Silhouette.lnk");
            string exe = Path.Combine(target, "ADI Silhouette.exe");
            string script =
                "$p='" + shortcut.Replace("'", "''") + "'; " +
                "$s=(New-Object -ComObject WScript.Shell).CreateShortcut($p); " +
                "$s.TargetPath='" + exe.Replace("'", "''") + "'; " +
                "$s.WorkingDirectory='" + target.Replace("'", "''") + "'; " +
                "$s.Description='ADI Silhouette'; $s.Save()";
            string encoded = Convert.ToBase64String(Encoding.Unicode.GetBytes(script));
            ProcessStartInfo info = new ProcessStartInfo(
                "powershell.exe",
                "-NoProfile -NonInteractive -ExecutionPolicy Bypass -EncodedCommand " + encoded);
            info.UseShellExecute = false;
            info.CreateNoWindow = true;
            using (Process process = Process.Start(info))
            {
                process.WaitForExit(15000);
            }
        }
        catch
        {
            // A shortcut is a convenience; a completed installation is still valid.
        }
    }

    // Records the install under HKCU so Windows "应用和功能" lists it and the
    // in-app uninstall entry (uninstall.exe) can be invoked from the app too.
    private static void WriteUninstallRegistry(string target)
    {
        try
        {
            string exe = Path.Combine(target, "ADI Silhouette.exe");
            string uninstaller = Path.Combine(target, "uninstall.exe");
            using (RegistryKey key = Registry.CurrentUser.CreateSubKey(UninstallRegistryKey))
            {
                key.SetValue("DisplayName", "ADI Silhouette b0.7.4", RegistryValueKind.String);
                key.SetValue("DisplayVersion", "b0.7.4", RegistryValueKind.String);
                key.SetValue("Publisher", "ADI", RegistryValueKind.String);
                key.SetValue("InstallLocation", target, RegistryValueKind.String);
                key.SetValue("DisplayIcon", exe, RegistryValueKind.String);
                key.SetValue("UninstallString", "\"" + uninstaller + "\"", RegistryValueKind.String);
                key.SetValue("NoModify", 1, RegistryValueKind.DWord);
                key.SetValue("NoRepair", 1, RegistryValueKind.DWord);
                key.SetValue("EstimatedSize", EstimateSize(target), RegistryValueKind.DWord);
            }
            WriteLog("Wrote uninstall registry entry at " + UninstallRegistryKey);
        }
        catch (Exception ex)
        {
            WriteLog("Failed to write uninstall registry entry: " + ex.Message);
        }
    }

    private static int EstimateSize(string target)
    {
        long total = 0;
        try
        {
            foreach (string file in Directory.GetFiles(target, "*", SearchOption.AllDirectories))
            {
                total += new FileInfo(file).Length;
            }
        }
        catch { }
        return (int)Math.Min(int.MaxValue / 1024, total / 1024);
    }

    private static string HashFile(string path)
    {
        using (SHA256 sha = SHA256.Create())
        using (FileStream stream = File.OpenRead(path))
        {
            byte[] hash = sha.ComputeHash(stream);
            StringBuilder builder = new StringBuilder(hash.Length * 2);
            foreach (byte b in hash)
            {
                builder.Append(b.ToString("x2"));
            }
            return builder.ToString();
        }
    }

    private static string FormatMb(long bytes)
    {
        return (bytes / (1024.0 * 1024.0)).ToString("0.0") + " MB";
    }

    private static void TryDeleteFile(string path)
    {
        try { if (File.Exists(path)) File.Delete(path); } catch { }
    }

    public static string FormatProgress(long done, long total)
    {
        if (total > 0)
        {
            return FormatMb(done) + " / " + FormatMb(total);
        }
        return FormatMb(done);
    }
}

internal sealed class ProgressPanel : Control
{
    private double value;

    public double Value
    {
        get { return value; }
        set
        {
            this.value = Math.Max(0, Math.Min(100, value));
            Invalidate();
        }
    }

    public ProgressPanel()
    {
        SetStyle(
            ControlStyles.AllPaintingInWmPaint
            | ControlStyles.OptimizedDoubleBuffer
            | ControlStyles.UserPaint
            | ControlStyles.ResizeRedraw,
            true);
        BackColor = Color.FromArgb(22, 24, 30);
    }

    protected override void OnPaint(PaintEventArgs e)
    {
        base.OnPaint(e);
        Graphics g = e.Graphics;
        g.SmoothingMode = SmoothingMode.AntiAlias;
        Rectangle track = new Rectangle(0, 0, Width - 1, Height - 1);
        using (GraphicsPath trackPath = Rounded(track, Height / 2))
        using (SolidBrush brush = new SolidBrush(Color.FromArgb(40, 43, 53)))
        {
            g.FillPath(brush, trackPath);
        }
        if (value <= 0) return;
        int fillWidth = Math.Max(8, (int)Math.Round((Width - 1) * value / 100.0));
        Rectangle fill = new Rectangle(0, 0, fillWidth, Height - 1);
        using (GraphicsPath fillPath = Rounded(fill, Height / 2))
        using (SolidBrush brush = new SolidBrush(Color.FromArgb(213, 139, 202)))
        {
            g.FillPath(brush, fillPath);
        }
    }

    private static GraphicsPath Rounded(Rectangle rect, int radius)
    {
        int d = Math.Max(1, Math.Min(radius * 2, Math.Min(rect.Width, rect.Height)));
        GraphicsPath path = new GraphicsPath();
        path.AddArc(rect.X, rect.Y, d, d, 180, 90);
        path.AddArc(rect.Right - d, rect.Y, d, d, 270, 90);
        path.AddArc(rect.Right - d, rect.Bottom - d, d, d, 0, 90);
        path.AddArc(rect.X, rect.Bottom - d, d, d, 90, 90);
        path.CloseFigure();
        return path;
    }
}

internal sealed class InstallerForm : Form
{
    private readonly Options options;
    private readonly Label statusLabel;
    private readonly Label detailLabel;
    private readonly ProgressBar progressPanel;
    private readonly Button installButton;
    private readonly Button cancelButton;
    private readonly TextBox locationBox;
    private readonly Button browseButton;
    private readonly CheckBox shortcutCheck;
    private readonly CheckBox launchCheck;
    private Thread worker;
    private volatile bool cancelRequested;
    private volatile bool running;
    private volatile WebRequest activeRequest;
    private bool installCompleted;
    private string installedPath = "";
    private bool launchOnConfirm;

    public InstallerForm(Options options)
    {
        this.options = options;
        Text = "安装 ADI Silhouette b0.7.4";
        ClientSize = new Size(560, 400);
        MinimumSize = new Size(576, 437);
        MaximumSize = new Size(576, 437);
        StartPosition = FormStartPosition.CenterScreen;
        BackColor = SystemColors.Control;
        ForeColor = SystemColors.ControlText;
        Font = new Font("Microsoft YaHei UI", 9f);
        FormBorderStyle = FormBorderStyle.FixedDialog;
        MaximizeBox = false;
        MinimizeBox = false;

        Panel headerPanel = new Panel();
        headerPanel.BackColor = Color.White;
        headerPanel.Bounds = new Rectangle(0, 0, 560, 72);
        Controls.Add(headerPanel);

        Panel headerRule = new Panel();
        headerRule.BackColor = SystemColors.ControlDark;
        headerRule.Bounds = new Rectangle(0, 72, 560, 1);
        Controls.Add(headerRule);

        Label brand = new Label();
        brand.Text = "安装 ADI Silhouette b0.7.4";
        brand.Font = new Font("Microsoft YaHei UI", 13f, FontStyle.Bold);
        brand.ForeColor = SystemColors.ControlText;
        brand.BackColor = Color.White;
        brand.AutoSize = true;
        brand.Location = new Point(24, 12);
        Controls.Add(brand);
        brand.BringToFront();

        Label subtitle = new Label();
        subtitle.Text = "请稍候，安装程序会下载并安装 ADI Silhouette。";
        subtitle.ForeColor = SystemColors.GrayText;
        subtitle.BackColor = Color.White;
        subtitle.AutoSize = true;
        subtitle.Location = new Point(26, 43);
        Controls.Add(subtitle);
        subtitle.BringToFront();

        Label intro = new Label();
        intro.Text =
            "安装 ADI Silhouette b0.7.4。\n" +
            "从 GitHub 官方发布页多线程分段下载，完成后校验 SHA-256。";
        intro.ForeColor = SystemColors.ControlText;
        intro.AutoSize = true;
        intro.Location = new Point(24, 86);
        Controls.Add(intro);

        Label locationLabel = new Label();
        locationLabel.Text = "下载并安装到";
        locationLabel.ForeColor = SystemColors.ControlText;
        locationLabel.AutoSize = true;
        locationLabel.Location = new Point(24, 132);
        Controls.Add(locationLabel);

        locationBox = new TextBox();
        locationBox.Name = "installPathBox";
        locationBox.Text = string.IsNullOrWhiteSpace(options.InstallDir)
            ? InstallerCore.InstallDirectory
            : options.InstallDir;
        locationBox.Bounds = new Rectangle(24, 154, 390, 24);
        locationBox.BackColor = SystemColors.Window;
        locationBox.ForeColor = SystemColors.WindowText;
        locationBox.BorderStyle = BorderStyle.FixedSingle;
        locationBox.Font = new Font("Microsoft YaHei UI", 9f);
        Controls.Add(locationBox);

        browseButton = new Button();
        browseButton.Name = "browseInstallPathButton";
        browseButton.Text = "浏览…";
        browseButton.Bounds = new Rectangle(424, 152, 100, 28);
        browseButton.FlatStyle = FlatStyle.Standard;
        browseButton.Click += delegate { BrowseForLocation(); };
        Controls.Add(browseButton);

        Label locationHint = new Label();
        locationHint.Text = "可直接输入路径；不存在的文件夹会自动创建。";
        locationHint.ForeColor = SystemColors.GrayText;
        locationHint.AutoSize = true;
        locationHint.Location = new Point(24, 182);
        Controls.Add(locationHint);

        shortcutCheck = new CheckBox();
        shortcutCheck.Name = "desktopShortcutCheck";
        shortcutCheck.Text = "创建桌面快捷方式";
        shortcutCheck.Checked = options.DesktopShortcut;
        shortcutCheck.AutoSize = true;
        shortcutCheck.ForeColor = SystemColors.ControlText;
        shortcutCheck.BackColor = SystemColors.Control;
        shortcutCheck.Location = new Point(24, 208);
        Controls.Add(shortcutCheck);

        launchCheck = new CheckBox();
        launchCheck.Name = "launchAfterInstallCheck";
        launchCheck.Text = "安装完成后打开 ADI Silhouette";
        launchCheck.Checked = !options.NoLaunch;
        launchCheck.AutoSize = true;
        launchCheck.ForeColor = SystemColors.ControlText;
        launchCheck.BackColor = SystemColors.Control;
        launchCheck.Location = new Point(24, 232);
        Controls.Add(launchCheck);

        statusLabel = new Label();
        statusLabel.Text = "准备就绪。点击「安装」开始。";
        statusLabel.ForeColor = SystemColors.ControlText;
        statusLabel.AutoSize = false;
        statusLabel.Bounds = new Rectangle(24, 264, 500, 22);
        statusLabel.AutoEllipsis = true;
        Controls.Add(statusLabel);

        progressPanel = new ProgressBar();
        progressPanel.Minimum = 0;
        progressPanel.Maximum = 100;
        progressPanel.Style = ProgressBarStyle.Continuous;
        progressPanel.Bounds = new Rectangle(24, 290, 500, 16);
        Controls.Add(progressPanel);

        detailLabel = new Label();
        detailLabel.Text = "b0.7.4";
        detailLabel.ForeColor = SystemColors.GrayText;
        detailLabel.AutoSize = false;
        detailLabel.Bounds = new Rectangle(24, 310, 500, 20);
        detailLabel.AutoEllipsis = true;
        Controls.Add(detailLabel);

        installButton = new Button();
        installButton.Text = "安装";
        installButton.Bounds = new Rectangle(314, 360, 110, 28);
        installButton.FlatStyle = FlatStyle.Standard;
        installButton.Click += delegate { StartInstall(); };
        Controls.Add(installButton);

        cancelButton = new Button();
        cancelButton.Text = "取消";
        cancelButton.Bounds = new Rectangle(434, 360, 100, 28);
        cancelButton.FlatStyle = FlatStyle.Standard;
        cancelButton.Click += delegate
        {
            if (running)
            {
                RequestCancel();
            }
            else if (installCompleted)
            {
                FinishInstallation();
            }
            else
            {
                Close();
            }
        };
        Controls.Add(cancelButton);

        LinkLabel link = new LinkLabel();
        link.Text = "GitHub 发布页";
        link.LinkColor = Color.FromArgb(0, 102, 204);
        link.AutoSize = true;
        link.Location = new Point(24, 368);
        link.LinkClicked += delegate
        {
            try
            {
                Process.Start("https://github.com/wb48105574/adi-silhouette/releases");
            }
            catch { }
        };
        Controls.Add(link);

        AcceptButton = installButton;
        FormClosing += OnFormClosing;
    }

    private void BrowseForLocation()
    {
        if (running || installCompleted) return;
        using (FolderBrowserDialog dialog = new FolderBrowserDialog())
        {
            dialog.Description = "选择 ADI Silhouette 的安装文件夹";
            dialog.ShowNewFolderButton = true;
            string current = locationBox.Text.Trim().Trim('"');
            string existing = "";
            try
            {
                if (current.Length > 0) existing = Path.GetFullPath(Environment.ExpandEnvironmentVariables(current));
            }
            catch { }
            if (existing.Length > 0 && Directory.Exists(existing))
            {
                dialog.SelectedPath = existing;
            }
            else if (existing.Length > 0)
            {
                string parent = Path.GetDirectoryName(existing);
                if (!string.IsNullOrEmpty(parent) && Directory.Exists(parent))
                {
                    dialog.SelectedPath = parent;
                }
            }
            if (dialog.ShowDialog(this) == DialogResult.OK)
            {
                locationBox.Text = AppendAdiSilhouette(dialog.SelectedPath);
            }
        }
    }

    // NSIS-style: whatever folder the user picks, the app always installs into
    // a dedicated ADISilhouette subfolder so it never scatters into a shared
    // directory the user did not intend for it.
    private static string AppendAdiSilhouette(string selected)
    {
        string text = (selected ?? "").Trim().Trim('"');
        if (text.Length == 0) return text;
        string leaf = Path.GetFileName(text.TrimEnd('\\', '/'));
        if (leaf.Equals("ADISilhouette", StringComparison.OrdinalIgnoreCase))
        {
            return text.TrimEnd('\\', '/');
        }
        return text.TrimEnd('\\', '/') + Path.DirectorySeparatorChar + "ADISilhouette";
    }

    private void OnFormClosing(object sender, FormClosingEventArgs e)
    {
        if (running)
        {
            e.Cancel = true;
            RequestCancel();
        }
        else if (installCompleted)
        {
            e.Cancel = true;
            FinishInstallation();
        }
    }

    private bool IsCancelled()
    {
        return cancelRequested;
    }

    private void SetActiveRequest(WebRequest request)
    {
        activeRequest = request;
    }

    private void StartInstall()
    {
        if (running) return;
        string pathError;
        string chosen = InstallerCore.ResolveInstallDirectory(locationBox.Text, out pathError);
        if (pathError != null)
        {
            MessageBox.Show(
                this,
                pathError,
                "ADI Silhouette 安装位置",
                MessageBoxButtons.OK,
                MessageBoxIcon.Warning);
            locationBox.Focus();
            return;
        }
        options.InstallDir = chosen;
        options.DesktopShortcut = shortcutCheck.Checked;
        options.NoLaunch = !launchCheck.Checked;
        locationBox.Text = chosen;
        running = true;
        cancelRequested = false;
        installButton.Enabled = false;
        locationBox.Enabled = false;
        browseButton.Enabled = false;
        shortcutCheck.Enabled = false;
        launchCheck.Enabled = false;
        cancelButton.Enabled = true;
        cancelButton.Text = "取消";
        progressPanel.Value = 0;
        statusLabel.Text = "正在连接官方发布页…";
        detailLabel.Text = "本地 b0.7.4 · 免安装包含卸载程序";

        worker = new Thread(WorkerMain);
        worker.IsBackground = true;
        worker.Start();
    }

    private void WorkerMain()
    {
        InstallerCore core = null;
        try
        {
            core = new InstallerCore(
                options,
                delegate(string text) { Ui(delegate { statusLabel.Text = text; }); },
                delegate(long done, long total)
                {
                    double percent = total > 0 ? (done * 100.0 / total) : 0;
                    string detail =
                        "本地 b0.7.4  ·  " +
                        InstallerCore.FormatProgress(done, total);
                    Ui(delegate
                    {
                        progressPanel.Value = (int)Math.Round(percent);
                        detailLabel.Text = detail;
                    });
                },
                InstallerCore.WriteLog,
                IsCancelled,
                SetActiveRequest);

            core.Run();
            running = false;
            Ui(delegate
            {
                progressPanel.Value = 100;
                if (options.Silent)
                {
                    if (!options.NoLaunch)
                    {
                        LaunchInstalledApp(options.InstallDir);
                    }
                    Close();
                    return;
                }
                installedPath = options.InstallDir;
                launchOnConfirm = !options.NoLaunch;
                installCompleted = true;
                statusLabel.Text = "安装完成。";
                detailLabel.Text =
                    "已安装到：" + options.InstallDir +
                    (options.DesktopShortcut ? "  ·  桌面快捷方式已更新" : "  ·  未创建桌面快捷方式");
                installButton.Visible = false;
                cancelButton.Bounds = new Rectangle(434, 360, 100, 28);
                cancelButton.Text = "确定";
                cancelButton.Enabled = true;
                AcceptButton = cancelButton;
                cancelButton.Focus();
            });
        }
        catch (OperationCanceledException)
        {
            running = false;
            if (core != null) core.CleanupJobDirectory();
            Ui(delegate
            {
                statusLabel.Text = "已取消。安装未完成，可以关闭这个窗口。";
                installButton.Enabled = true;
                locationBox.Enabled = true;
                browseButton.Enabled = true;
                shortcutCheck.Enabled = true;
                launchCheck.Enabled = true;
                cancelButton.Text = "关闭";
            });
        }
        catch (Exception ex)
        {
            running = false;
            if (core != null) core.CleanupJobDirectory();
            InstallerCore.WriteLog("ERROR: " + ex);
            Ui(delegate
            {
                statusLabel.Text = "安装失败：" + FirstLine(ex.Message);
                installButton.Enabled = true;
                locationBox.Enabled = true;
                browseButton.Enabled = true;
                shortcutCheck.Enabled = true;
                launchCheck.Enabled = true;
                cancelButton.Enabled = true;
                cancelButton.Text = "关闭";
                if (!options.Silent)
                {
                    MessageBox.Show(
                        this,
                        "安装没有完成。\n\n" + ex.Message + "\n\n请重新点击「安装」再试。",
                        "ADI Silhouette 安装引导",
                        MessageBoxButtons.OK,
                        MessageBoxIcon.Warning);
                }
            });
        }
    }

    private void FinishInstallation()
    {
        if (!installCompleted) return;
        installCompleted = false;
        try
        {
            if (launchOnConfirm && installedPath.Length > 0)
            {
                InstallerCore.WriteLog("User confirmed. Launching installed app.");
                LaunchInstalledApp(installedPath);
            }
            else
            {
                InstallerCore.WriteLog("User confirmed. Closing without launch.");
            }
        }
        finally
        {
            Close();
        }
    }

    private void LaunchInstalledApp(string target)
    {
        try
        {
            Process.Start(new ProcessStartInfo(Path.Combine(target, "ADI Silhouette.exe"))
            {
                WorkingDirectory = target,
                UseShellExecute = true
            });
        }
        catch (Exception ex)
        {
            InstallerCore.WriteLog("Launch failed: " + ex);
            MessageBox.Show(
                this,
                "安装已完成，但启动应用失败。请从桌面快捷方式手动打开。\n\n" + ex.Message,
                "ADI Silhouette",
                MessageBoxButtons.OK,
                MessageBoxIcon.Warning);
        }
    }

    private void RequestCancel()
    {
        if (!running) return;
        cancelRequested = true;
        cancelButton.Enabled = false;
        cancelButton.Text = "正在取消…";
                statusLabel.Text = "正在取消…";
        WebRequest request = activeRequest;
        if (request != null)
        {
            try { request.Abort(); } catch { }
        }
    }

    private void Ui(Action action)
    {
        if (IsDisposed) return;
        if (InvokeRequired)
        {
            try { BeginInvoke(action); } catch { }
        }
        else
        {
            action();
        }
    }

    private static string FirstLine(string text)
    {
        if (string.IsNullOrEmpty(text)) return "未知错误";
        int i = text.IndexOf('\n');
        return i >= 0 ? text.Substring(0, i).Trim() : text;
    }
}

internal static class Program
{
    [STAThread]
    private static int Main(string[] args)
    {
        Options options = Options.Parse(args);
        ServicePointManager.SecurityProtocol =
            (SecurityProtocolType)3072 | (SecurityProtocolType)768 | (SecurityProtocolType)192;
        ServicePointManager.DefaultConnectionLimit = 64;

        if (options.Silent)
        {
            InstallerCore core = null;
            try
            {
                core = new InstallerCore(
                    options,
                    InstallerCore.WriteLog,
                    null,
                    InstallerCore.WriteLog,
                    null,
                    null);
                core.Run();
                return 0;
            }
            catch (Exception ex)
            {
                if (core != null) core.CleanupJobDirectory();
                InstallerCore.WriteLog("SILENT FAILED: " + ex);
                return 1;
            }
        }

        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        Application.Run(new InstallerForm(options));
        return 0;
    }
}
