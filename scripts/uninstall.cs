// ADI Silhouette - uninstaller (WinForms, csc v4)
//
// Removes an installed ADI Silhouette copy:
//   - stops any running "ADI Silhouette" process;
//   - deletes the install directory (the directory this exe lives in);
//   - removes the HKCU uninstall registry entry and the desktop shortcut;
//   - optionally deletes user data (%APPDATA%\ADI Silhouette) or keeps it.
//
// Modes:
//   (none)                  standalone: show a confirmation window with a
//                           "keep user data" / "delete user data" choice.
//   --from-app --keep-data  launched from the app's settings "uninstall"
//                           entry; the app already confirmed, and user data
//                           must be kept. Shows a progress window only.
//   --from-app --delete-data  same, but delete user data too.
//
// Build:
//   csc /target:winexe /codepage:65001 /out:release_beta071\uninstall.exe
//       /win32icon:build\icon.ico scripts\uninstall.cs
//       /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:System.Core.dll
//
// Self-delete: the running uninstaller cannot delete its own image, so after
// removing everything else it spawns a detached cmd.exe that waits briefly,
// deletes uninstall.exe and the now-empty install directory, then exits.

using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Text;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

internal sealed class UninstallOptions
{
    public bool FromApp;
    public bool DeleteUserData;

    public static UninstallOptions Parse(string[] args)
    {
        UninstallOptions o = new UninstallOptions();
        foreach (string raw in args)
        {
            string a = raw.Trim();
            if (a.Equals("--from-app", StringComparison.OrdinalIgnoreCase)
                || a.Equals("/from-app", StringComparison.OrdinalIgnoreCase))
            {
                o.FromApp = true;
            }
            else if (a.Equals("--delete-data", StringComparison.OrdinalIgnoreCase)
                || a.Equals("/delete-data", StringComparison.OrdinalIgnoreCase))
            {
                o.DeleteUserData = true;
            }
            else if (a.Equals("--keep-data", StringComparison.OrdinalIgnoreCase)
                || a.Equals("/keep-data", StringComparison.OrdinalIgnoreCase))
            {
                o.DeleteUserData = false;
            }
        }
        return o;
    }
}

internal static class UninstallCore
{
    private const string UninstallRegistryKey =
        @"Software\Microsoft\Windows\CurrentVersion\Uninstall\ADISilhouette";

    public static string InstallDirectory
    {
        get { return AppDomain.CurrentDomain.BaseDirectory; }
    }

    // Keep the uninstaller in step with the release that installed it. The
    // version label (b0.7.4 / a0.7.3) lives in version.txt next to the app.
    public static string DisplayName
    {
        get
        {
            try
            {
                string file = Path.Combine(InstallDirectory, "version.txt");
                if (File.Exists(file))
                {
                    string version = File.ReadAllText(file).Trim();
                    if (version.Length > 0) return "ADI Silhouette " + version;
                }
            }
            catch { }
            return "ADI Silhouette";
        }
    }

    public static string UserDataDirectory
    {
        get
        {
            // Electron userData = %APPDATA%\<productName>. The app ships with
            // productName "ADI Silhouette".
            return Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),
                "ADI Silhouette");
        }
    }

    private static void WriteLog(string message)
    {
        try
        {
            string logDir = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "ADISilhouetteSetup");
            Directory.CreateDirectory(logDir);
            File.AppendAllText(
                Path.Combine(logDir, "uninstall.log"),
                "[" + DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss") + "] " + message + Environment.NewLine,
                Encoding.UTF8);
        }
        catch
        {
            // Logging is best-effort.
        }
    }

    public static void Run(UninstallOptions options, Action<string> status)
    {
        Action<string> Set = delegate(string text)
        {
            WriteLog("STATUS: " + text);
            if (status != null) status(text);
        };

        Set("正在停止 ADI Silhouette…");
        StopRunningApp();

        if (options.DeleteUserData)
        {
            Set("正在删除用户数据…");
            TryDeleteDirectory(UserDataDirectory);
        }
        else
        {
            WriteLog("User data kept at " + UserDataDirectory);
        }

        Set("正在删除桌面快捷方式…");
        TryDeleteShortcut();

        Set("正在删除注册信息…");
        DeleteUninstallRegistryKey();

        Set("正在删除程序文件…");
        DeleteInstallFiles();

        Set("卸载完成。");
        WriteLog("Uninstall finished. deleteUserData=" + options.DeleteUserData);
    }

    private static void StopRunningApp()
    {
        Process[] processes = Process.GetProcessesByName("ADI Silhouette");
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
                // A process that won't die here is handled by file-delete retries.
            }
        }
        Thread.Sleep(800);
        WriteLog("Stopped running ADI Silhouette processes.");
    }

    private static void TryDeleteShortcut()
    {
        try
        {
            string desktop = Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory);
            string shortcut = Path.Combine(desktop, "ADI Silhouette.lnk");
            if (File.Exists(shortcut)) File.Delete(shortcut);
        }
        catch
        {
            // Shortcut removal is best-effort.
        }
    }

    private static void DeleteUninstallRegistryKey()
    {
        try
        {
            Registry.CurrentUser.DeleteSubKeyTree(UninstallRegistryKey, false);
            WriteLog("Removed uninstall registry entry " + UninstallRegistryKey);
        }
        catch
        {
            // The key may already be absent; never fail the uninstall for it.
            WriteLog("Uninstall registry entry already absent or could not be removed.");
        }
    }

    private static void TryDeleteDirectory(string path)
    {
        if (!Directory.Exists(path)) return;
        try
        {
            Directory.Delete(path, true);
        }
        catch
        {
            WriteLog("Could not fully delete " + path + " (may be locked).");
        }
    }

    private static void DeleteInstallFiles()
    {
        string self = Process.GetCurrentProcess().MainModule.FileName;
        string dir = InstallDirectory;

        // Delete every file except this running uninstaller.
        foreach (string file in Directory.GetFiles(dir, "*", SearchOption.AllDirectories))
        {
            try
            {
                if (string.Equals(file, self, StringComparison.OrdinalIgnoreCase)) continue;
                File.SetAttributes(file, FileAttributes.Normal);
                File.Delete(file);
            }
            catch
            {
                WriteLog("Could not delete " + file + " (may be locked).");
            }
        }

        // Delete empty subdirectories (deepest first).
        foreach (string sub in Directory.GetDirectories(dir, "*", SearchOption.AllDirectories))
        {
            try { Directory.Delete(sub, true); }
            catch { /* skip non-empty/locked */ }
        }

        ScheduleSelfDelete(self, dir);
    }

    // Spawn a detached cmd that waits for this process to exit, then deletes
    // uninstall.exe and the install directory (removing anything still left).
    private static void ScheduleSelfDelete(string self, string dir)
    {
        try
        {
            string tmp = Path.Combine(Path.GetTempPath(), "adi-uninstall-" + Guid.NewGuid().ToString("N") + ".cmd");
            string body =
                "@echo off\r\n" +
                ":retry\r\n" +
                "del /f /q \"" + self + "\" >nul 2>&1\r\n" +
                "if exist \"" + self + "\" (\r\n" +
                "  ping -n 2 127.0.0.1 >nul\r\n" +
                "  goto retry\r\n" +
                ")\r\n" +
                "rmdir /s /q \"" + dir + "\" >nul 2>&1\r\n" +
                "del /f /q \"" + tmp + "\" >nul 2>&1\r\n";
            File.WriteAllText(tmp, body, Encoding.GetEncoding(0)); // OEM codepage for cmd
            ProcessStartInfo info = new ProcessStartInfo("cmd.exe", "/c \"" + tmp + "\"");
            info.UseShellExecute = false;
            info.CreateNoWindow = true;
            info.WindowStyle = ProcessWindowStyle.Hidden;
            // The child inherits its working directory. Without moving it
            // outside the install folder, cmd.exe itself keeps that folder
            // busy and the final rmdir (even after the files are gone) fails.
            info.WorkingDirectory = Path.GetTempPath();
            Process.Start(info);
            WriteLog("Scheduled self-delete via " + tmp);
        }
        catch (Exception ex)
        {
            WriteLog("Could not schedule self-delete: " + ex.Message);
        }
    }
}

internal sealed class UninstallForm : Form
{
    private readonly UninstallOptions options;
    private readonly Label statusLabel;
    private readonly RadioButton keepRadio = null;
    private readonly RadioButton deleteRadio = null;
    private readonly Button confirmButton;
    private readonly Button cancelButton = null;
    private Thread worker;
    private bool finished;

    public UninstallForm(UninstallOptions options)
    {
        this.options = options;
        Text = "卸载 " + UninstallCore.DisplayName;
        ClientSize = new Size(480, options.FromApp ? 182 : 252);
        StartPosition = FormStartPosition.CenterScreen;
        BackColor = SystemColors.Control;
        ForeColor = SystemColors.ControlText;
        Font = new Font("Microsoft YaHei UI", 9f);
        FormBorderStyle = FormBorderStyle.FixedDialog;
        MaximizeBox = false;
        MinimizeBox = false;

        Panel headerPanel = new Panel();
        headerPanel.BackColor = Color.White;
        headerPanel.Bounds = new Rectangle(0, 0, 480, 56);
        Controls.Add(headerPanel);

        Label brand = new Label();
        brand.Text = "卸载 " + UninstallCore.DisplayName;
        brand.Font = new Font("Microsoft YaHei UI", 12.5f, FontStyle.Bold);
        brand.ForeColor = SystemColors.ControlText;
        brand.BackColor = Color.White;
        brand.AutoSize = true;
        brand.Location = new Point(20, 15);
        Controls.Add(brand);
        brand.BringToFront();

        statusLabel = new Label();
        statusLabel.Text = options.FromApp
            ? "请再次确认：点击「卸载」后才会移除 ADI Silhouette。"
            : "请选择是否保留用户数据，然后点击「卸载」。";
        statusLabel.ForeColor = SystemColors.ControlText;
        statusLabel.AutoSize = false;
        statusLabel.Bounds = new Rectangle(20, options.FromApp ? 72 : 72, 440, 22);
        Controls.Add(statusLabel);

        int y = options.FromApp ? 136 : 206;

        if (!options.FromApp)
        {
            keepRadio = new RadioButton();
            keepRadio.Text = "保留用户数据（预设和设置）";
            keepRadio.Checked = true;
            keepRadio.AutoSize = true;
            keepRadio.ForeColor = SystemColors.ControlText;
            keepRadio.BackColor = SystemColors.Control;
            keepRadio.Location = new Point(24, 106);
            Controls.Add(keepRadio);

            deleteRadio = new RadioButton();
            deleteRadio.Text = "删除用户数据（预设和设置，不可恢复）";
            deleteRadio.AutoSize = true;
            deleteRadio.ForeColor = SystemColors.ControlText;
            deleteRadio.BackColor = SystemColors.Control;
            deleteRadio.Location = new Point(24, 132);
            Controls.Add(deleteRadio);

            Label hint = new Label();
            hint.Text = "用户数据位于 %APPDATA%\\ADI Silhouette";
            hint.ForeColor = SystemColors.GrayText;
            hint.AutoSize = true;
            hint.Location = new Point(24, 162);
            Controls.Add(hint);
        }
        else
        {
            Label decision = new Label();
            decision.Text = options.DeleteUserData
                ? "个人数据：一并删除（不可恢复）"
                : "个人数据：保留预设和设置";
            decision.ForeColor = SystemColors.GrayText;
            decision.AutoSize = true;
            decision.Location = new Point(24, 104);
            Controls.Add(decision);
        }

        confirmButton = new Button();
        confirmButton.Text = "卸载";
        confirmButton.Bounds = new Rectangle(246, y, 100, 28);
        confirmButton.FlatStyle = FlatStyle.Standard;
        confirmButton.Click += delegate { ConfirmOrClose(); };
        Controls.Add(confirmButton);

        cancelButton = new Button();
        cancelButton.Text = "取消";
        cancelButton.Bounds = new Rectangle(354, y, 96, 28);
        cancelButton.FlatStyle = FlatStyle.Standard;
        cancelButton.Click += delegate { Close(); };
        Controls.Add(cancelButton);

        // Even when launched from the app's dialog, show this confirmation
        // window and wait for an explicit click on "卸载" before deleting.
        AcceptButton = confirmButton;
        CancelButton = cancelButton;
    }

    private void ConfirmOrClose()
    {
        if (finished)
        {
            Close();
            return;
        }
        if (!options.FromApp)
        {
            options.DeleteUserData = deleteRadio.Checked;
        }
        StartUninstall();
    }

    private void StartUninstall()
    {
        if (worker != null) return;
        confirmButton.Enabled = false;
        if (cancelButton != null) cancelButton.Enabled = false;
        if (keepRadio != null) keepRadio.Enabled = false;
        if (deleteRadio != null) deleteRadio.Enabled = false;
        statusLabel.Text = "正在卸载…";

        worker = new Thread(Run);
        worker.IsBackground = true;
        worker.Start();
    }

    private void Run()
    {
        try
        {
            UninstallCore.Run(
                options,
                delegate(string text) { Ui(delegate { statusLabel.Text = text; }); });
            Ui(delegate
            {
                finished = true;
                statusLabel.Text = "卸载完成。";
                confirmButton.Text = "关闭";
                confirmButton.Enabled = true;
                confirmButton.Location = new Point(354, options.FromApp ? 136 : 206);
                if (cancelButton != null) cancelButton.Visible = false;
                confirmButton.Focus();
            });
        }
        catch (Exception ex)
        {
            UninstallCore_Log(ex);
            Ui(delegate
            {
                finished = true;
                statusLabel.Text = "卸载未完全完成：" + ex.Message;
                confirmButton.Text = "关闭";
                confirmButton.Enabled = true;
                confirmButton.Location = new Point(354, options.FromApp ? 136 : 206);
                if (cancelButton != null) cancelButton.Visible = false;
            });
        }
    }

    private static void UninstallCore_Log(Exception ex)
    {
        // Keep the log call local to this form's failure path.
        try
        {
            string logDir = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "ADISilhouetteSetup");
            Directory.CreateDirectory(logDir);
            File.AppendAllText(
                Path.Combine(logDir, "uninstall.log"),
                "[" + DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss") + "] ERROR: " + ex + Environment.NewLine,
                Encoding.UTF8);
        }
        catch { }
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
}

internal static class Program
{
    [STAThread]
    private static int Main(string[] args)
    {
        UninstallOptions options = UninstallOptions.Parse(args);
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        Application.Run(new UninstallForm(options));
        return 0;
    }
}
