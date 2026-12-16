using System;
using System.Diagnostics;
using System.IO;
using System.Windows.Forms;

internal static class BetaLauncher
{
    [STAThread]
    private static void Main()
    {
        Environment.SetEnvironmentVariable("ELECTRON_RUN_AS_NODE", null);
        string baseDirectory = AppDomain.CurrentDomain.BaseDirectory;
        string appPath = Path.GetFullPath(
            Path.Combine(
                baseDirectory,
                "..",
                "dist",
                "ADISilhouette",
                "ADI Silhouette.exe"
            )
        );

        if (!File.Exists(appPath))
        {
            MessageBox.Show(
                "Beta build not found:\n" + appPath,
                "ADI Silhouette Beta",
                MessageBoxButtons.OK,
                MessageBoxIcon.Error
            );
            return;
        }

        Process.Start(
            new ProcessStartInfo(appPath)
            {
                WorkingDirectory = Path.GetDirectoryName(appPath),
                UseShellExecute = true
            }
        );
    }
}
