// ADI Silhouette - official download bootstrap installer
// Small WinForms launcher: downloads the portable 7z from the GitHub Release
// page with HTTP Range resume, verifies its SHA-256, extracts it with tar.exe
// and installs it under %LOCALAPPDATA%\ADISilhouette (or a user-chosen folder).
//
// Build:
//   csc /target:winexe /codepage:65001 /out:release\ADI-Silhouette-Setup.exe
//       /win32icon:build\icon.ico scripts\bootstrap-installer.cs
//       /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:System.Core.dll
//
// Optional switches:
//   /silent              install without showing the window
//   /base:<url>          override the latest-release download base URL (for tests)
//   /payload:<name>      override payload file name (default: adi-silhouette-portable.7z)
//   /checksums:<name>    override checksum file name (default: SHA256SUMS.txt)
//   /no-launch           do not start the app after a silent install (for tests)
//   /dir:<path>          install to a custom folder
//   /no-shortcut         do not create/update the desktop shortcut

using System;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Windows.Forms;

internal sealed class Options
{
    public bool Silent;
    public bool NoLaunch;
    public string InstallDir = "";
    public bool DesktopShortcut = true;
    public string BaseUrl = "https://github.com/wb48105574/adi-silhouette/releases/latest/download/";
    public string PayloadName = "adi-silhouette-portable.7z";
    public string ChecksumName = "SHA256SUMS.txt";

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
        }
        return o;
    }
}

internal sealed class InstallerCore
{
    private const string UserAgent = "ADI-Silhouette-Setup/1.0 (+https://github.com/wb48105574/adi-silhouette)";
    private const int MaxAttempts = 40;
    private static readonly object LogLock = new object();

    private readonly Options options;
    private readonly Action<string> status;
    private readonly Action<long, long> progress;
    private readonly Action<string> log;
    private readonly Func<bool> isCancelled;
    private readonly Action<WebRequest> setActiveRequest;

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
        string partPath = Path.Combine(CacheDirectory, options.PayloadName + ".part");
        log(
            "Start. base=" + options.BaseUrl + " payload=" + options.PayloadName +
            " part=" + partPath + " target=" + target +
            " shortcut=" + options.DesktopShortcut +
            " launch=" + (!options.NoLaunch));

        SetStatus("正在连接 GitHub 官方发布页…");
        string expectedHash = FetchExpectedHash();
        log("Expected SHA-256: " + expectedHash);
        SetStatus("正在准备下载…");
        string verifiedPath = DownloadWithResume(partPath, expectedHash);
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
            log("Installed to " + target);
            TryDeleteFile(verifiedPath);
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
                string text = DownloadSmallText(options.ChecksumUrl);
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

    private string DownloadWithResume(string partPath, string expectedHash)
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
            "下载没有完成。已保留的临时文件会在下次启动时继续断点下载。\n" +
            "也可以从 GitHub 发布页手动下载 " + options.PayloadName + " 后解压使用。");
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

        string tarPath = Path.Combine(Environment.SystemDirectory, "tar.exe");
        if (!File.Exists(tarPath))
        {
            throw new InvalidOperationException(
                "无法找到 Windows 自带的解压工具 tar.exe。请使用 Windows 10/11 运行，或下载免安装 7z 后手动解压。");
        }
        ProcessStartInfo info = new ProcessStartInfo(
            tarPath,
            "-xf \"" + archivePath + "\" -C \"" + root + "\"");
        info.UseShellExecute = false;
        info.CreateNoWindow = true;
        info.RedirectStandardError = true;
        info.RedirectStandardOutput = true;
        using (Process process = Process.Start(info))
        {
            string error = process.StandardError.ReadToEnd();
            process.StandardOutput.ReadToEnd();
            if (!process.WaitForExit(180000))
            {
                try { process.Kill(); } catch { }
                throw new IOException("解压超时。");
            }
            if (process.ExitCode != 0)
            {
                throw new IOException("解压失败：" + error.Trim());
            }
        }
        return root;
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
    private readonly ProgressPanel progressPanel;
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
        Text = "安装 ADI Silhouette";
        ClientSize = new Size(600, 442);
        MinimumSize = new Size(616, 479);
        MaximumSize = new Size(616, 479);
        StartPosition = FormStartPosition.CenterScreen;
        BackColor = Color.FromArgb(17, 18, 22);
        ForeColor = Color.FromArgb(244, 243, 248);
        Font = new Font("Microsoft YaHei UI", 9.5f);
        FormBorderStyle = FormBorderStyle.FixedDialog;
        MaximizeBox = false;
        MinimizeBox = false;

        Panel topStripe = new Panel();
        topStripe.BackColor = Color.FromArgb(213, 139, 202);
        topStripe.Bounds = new Rectangle(0, 0, 600, 3);
        Controls.Add(topStripe);

        Label brand = new Label();
        brand.Text = "ADI Silhouette";
        brand.Font = new Font("Microsoft YaHei UI", 20f, FontStyle.Bold);
        brand.ForeColor = Color.FromArgb(250, 249, 252);
        brand.AutoSize = true;
        brand.Location = new Point(32, 27);
        Controls.Add(brand);

        Label subtitle = new Label();
        subtitle.Text = "官方下载安装引导  ·  0.1.0";
        subtitle.ForeColor = Color.FromArgb(213, 139, 202);
        subtitle.AutoSize = true;
        subtitle.Location = new Point(35, 75);
        Controls.Add(subtitle);

        Label intro = new Label();
        intro.Text =
            "直连 GitHub 官方 Release，不经过第三方加速线路。\n" +
            "只下载这个小引导程序；安装时自动分块续传免安装包，\n" +
            "断线后从已下载的位置继续，完成后校验 SHA-256。";
        intro.ForeColor = Color.FromArgb(175, 179, 193);
        intro.AutoSize = true;
        intro.Location = new Point(35, 112);
        Controls.Add(intro);

        Label locationLabel = new Label();
        locationLabel.Text = "下载并安装到";
        locationLabel.ForeColor = Color.FromArgb(215, 217, 226);
        locationLabel.AutoSize = true;
        locationLabel.Location = new Point(32, 174);
        Controls.Add(locationLabel);

        locationBox = new TextBox();
        locationBox.Name = "installPathBox";
        locationBox.Text = string.IsNullOrWhiteSpace(options.InstallDir)
            ? InstallerCore.InstallDirectory
            : options.InstallDir;
        locationBox.Bounds = new Rectangle(32, 197, 390, 28);
        locationBox.BackColor = Color.FromArgb(24, 26, 33);
        locationBox.ForeColor = Color.FromArgb(240, 240, 247);
        locationBox.BorderStyle = BorderStyle.FixedSingle;
        locationBox.Font = new Font("Microsoft YaHei UI", 9.5f);
        Controls.Add(locationBox);

        browseButton = new Button();
        browseButton.Name = "browseInstallPathButton";
        browseButton.Text = "浏览…";
        browseButton.Bounds = new Rectangle(430, 195, 72, 30);
        browseButton.FlatStyle = FlatStyle.Flat;
        browseButton.FlatAppearance.BorderColor = Color.FromArgb(73, 78, 96);
        browseButton.FlatAppearance.BorderSize = 1;
        browseButton.BackColor = Color.FromArgb(30, 33, 43);
        browseButton.ForeColor = Color.FromArgb(235, 235, 243);
        browseButton.Cursor = Cursors.Hand;
        browseButton.Click += delegate { BrowseForLocation(); };
        Controls.Add(browseButton);

        Label locationHint = new Label();
        locationHint.Text = "可直接输入路径；不存在的文件夹会自动创建。";
        locationHint.ForeColor = Color.FromArgb(119, 124, 140);
        locationHint.Font = new Font("Microsoft YaHei UI", 8.5f);
        locationHint.AutoSize = true;
        locationHint.Location = new Point(32, 228);
        Controls.Add(locationHint);

        shortcutCheck = new CheckBox();
        shortcutCheck.Name = "desktopShortcutCheck";
        shortcutCheck.Text = "创建桌面快捷方式";
        shortcutCheck.Checked = options.DesktopShortcut;
        shortcutCheck.AutoSize = true;
        shortcutCheck.ForeColor = Color.FromArgb(235, 235, 243);
        shortcutCheck.BackColor = Color.Transparent;
        shortcutCheck.Location = new Point(32, 252);
        shortcutCheck.Cursor = Cursors.Hand;
        Controls.Add(shortcutCheck);

        launchCheck = new CheckBox();
        launchCheck.Name = "launchAfterInstallCheck";
        launchCheck.Text = "安装完成后打开 ADI Silhouette";
        launchCheck.Checked = !options.NoLaunch;
        launchCheck.AutoSize = true;
        launchCheck.ForeColor = Color.FromArgb(235, 235, 243);
        launchCheck.BackColor = Color.Transparent;
        launchCheck.Location = new Point(32, 276);
        launchCheck.Cursor = Cursors.Hand;
        Controls.Add(launchCheck);

        statusLabel = new Label();
        statusLabel.Text = "准备就绪。点击「下载并安装」开始。";
        statusLabel.ForeColor = Color.FromArgb(242, 241, 247);
        statusLabel.AutoSize = false;
        statusLabel.Bounds = new Rectangle(32, 310, 536, 24);
        statusLabel.AutoEllipsis = true;
        Controls.Add(statusLabel);

        progressPanel = new ProgressPanel();
        progressPanel.Bounds = new Rectangle(32, 340, 536, 10);
        Controls.Add(progressPanel);

        detailLabel = new Label();
        detailLabel.Text = "官方源：github.com/wb48105574/adi-silhouette";
        detailLabel.ForeColor = Color.FromArgb(119, 124, 140);
        detailLabel.Font = new Font("Microsoft YaHei UI", 8.5f);
        detailLabel.AutoSize = false;
        detailLabel.Bounds = new Rectangle(32, 356, 536, 20);
        detailLabel.AutoEllipsis = true;
        Controls.Add(detailLabel);

        installButton = new Button();
        installButton.Text = "下载并安装";
        installButton.Bounds = new Rectangle(32, 384, 150, 36);
        installButton.FlatStyle = FlatStyle.Flat;
        installButton.FlatAppearance.BorderSize = 0;
        installButton.BackColor = Color.FromArgb(198, 108, 188);
        installButton.ForeColor = Color.White;
        installButton.Font = new Font("Microsoft YaHei UI", 9.5f, FontStyle.Bold);
        installButton.Cursor = Cursors.Hand;
        installButton.Click += delegate { StartInstall(); };
        Controls.Add(installButton);

        cancelButton = new Button();
        cancelButton.Text = "关闭";
        cancelButton.Bounds = new Rectangle(194, 384, 86, 36);
        cancelButton.FlatStyle = FlatStyle.Flat;
        cancelButton.FlatAppearance.BorderColor = Color.FromArgb(66, 70, 86);
        cancelButton.FlatAppearance.BorderSize = 1;
        cancelButton.BackColor = Color.FromArgb(24, 26, 33);
        cancelButton.ForeColor = Color.FromArgb(224, 225, 233);
        cancelButton.Cursor = Cursors.Hand;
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
        link.Text = "GitHub 发布页  →";
        link.LinkColor = Color.FromArgb(213, 139, 202);
        link.ActiveLinkColor = Color.FromArgb(240, 190, 232);
        link.AutoSize = true;
        link.Location = new Point(480, 396);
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
                locationBox.Text = dialog.SelectedPath;
            }
        }
    }

    private void OnFormClosing(object sender, FormClosingEventArgs e)
    {
        if (running)
        {
            e.Cancel = true;
            RequestCancel();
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
        statusLabel.Text = "正在连接 GitHub 官方发布页…";
        detailLabel.Text = "官方源：github.com/wb48105574/adi-silhouette";

        worker = new Thread(WorkerMain);
        worker.IsBackground = true;
        worker.Start();
    }

    private void WorkerMain()
    {
        try
        {
            InstallerCore core = new InstallerCore(
                options,
                delegate(string text) { Ui(delegate { statusLabel.Text = text; }); },
                delegate(long done, long total)
                {
                    double percent = total > 0 ? (done * 100.0 / total) : 0;
                    string detail =
                        "官方源：github.com/wb48105574/adi-silhouette  ·  " +
                        InstallerCore.FormatProgress(done, total);
                    Ui(delegate
                    {
                        progressPanel.Value = percent;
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
                cancelButton.Bounds = new Rectangle(32, 384, 150, 36);
                cancelButton.Text = "确定";
                cancelButton.Enabled = true;
                cancelButton.BackColor = Color.FromArgb(198, 108, 188);
                cancelButton.ForeColor = Color.White;
                cancelButton.FlatAppearance.BorderSize = 0;
                cancelButton.Font = new Font("Microsoft YaHei UI", 9.5f, FontStyle.Bold);
                AcceptButton = cancelButton;
                cancelButton.Focus();
            });
        }
        catch (OperationCanceledException)
        {
            running = false;
            Ui(delegate
            {
                statusLabel.Text = "已取消。已下载的部分会保留，下次继续断点下载。";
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
                        "安装没有完成。\n\n" + ex.Message +
                        "\n\n已下载的部分会保留，修复网络后重新点击「下载并安装」即可续传。",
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
        statusLabel.Text = "正在取消…已下载的部分会保留。";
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
            try
            {
                InstallerCore core = new InstallerCore(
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
