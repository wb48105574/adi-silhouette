# 发布流程

## 版本前缀

- 正式版：`v` + 数字版本（如 `v0.1.0`），资产名固定为 `adi-silhouette-portable.7z`、`ADI-Silhouette-Setup.exe`、`SHA256SUMS.txt`。
- Alpha：`a` + 数字版本（旧 Beta 0.7.3 已更名为 `a0.7.3`）；Beta：`b` + 数字版本（当前 `b0.7.4`）。测试版 Release 打 prerelease 标记，资产名带同一前缀，如 `adi-silhouette-b0.7.4-portable.7z`、`ADI-Silhouette-Setup-b0.7.4.exe`、`SHA256SUMS-b0.7.4.txt`。
- 软件内页脚/版本、安装引导标题与内置文件名、卸载器显示的版本和 `version.txt` 必须使用同一个前缀标识。更新检查的 Beta 通道只提供 `b` 版本；Alpha 和正式版仍可作为旧版本回滚目标。

每个正式版 Release 只保留三个固定名称的资产：

| 资产 | 用途 |
| --- | --- |
| `adi-silhouette-portable.7z` | 完整的免安装包，约 109 MiB |
| `ADI-Silhouette-Setup.exe` | 约 70 KB 的下载安装引导，从同一个 Release 拉取并校验便携包 |
| `SHA256SUMS.txt` | 便携包与引导程序的 SHA-256 校验值 |

## 为什么这样发布

GitHub 对单个 Release 资产有 2 GiB 限制，但国内访问 `release-assets.githubusercontent.com` 往往只有几十 KB/s；完整包越大，下载越容易失败。安装引导约 70 KB，本身可以直接从 GitHub 页面保存；它先用 1 KB Range 探测公开镜像（ghfast.top / gh-proxy.org / gh-proxy.com / ghproxy.net）和官方源，再选可用源。默认始终校对安装器内置 SHA-256，自定义 `/base:` 不改写。默认用 Windows 自带 curl.exe 把完整包按 Range 拆成 8 个独立分段并行下载、每段续传、全部到齐后合并并校验 SHA-256；进度包含正在写入的 `.tmp`。每个安装器进程使用自己的随机 job 目录，避免多个安装器争抢同一个 `.part` 文件。分段失败（连续 4 次无进度）回退单连接 curl 续传，再回退内置 HTTP 下载器。

不要把完整包或引导程序上传到 Gitee 之类的第三方加速盘作为替代。

## 打包步骤

1. 在 `package.json` 中确认正式版本号（例如 `0.1.0`），并先准备好正式版的 `dist/ADISilhouette` 目录，其中包含 `version.txt`。
2. 运行：

   ```powershell
   powershell -NoProfile -ExecutionPolicy Bypass -File scripts/package-release.ps1
   ```

   需要 Bandizip 的 `bz.exe`（或 7-Zip 的 `7z.exe`）和 .NET Framework 的 `csc.exe`。脚本会：
   - 校验 `version.txt` 与 `package.json` 版本相同，并拒绝 `-beta` 版本；
   - 复制应用、仅保留 `en-US / zh-CN / zh-TW` 三个 locale；
   - 以 7z LZMA2 最高压缩级别生成约 109 MiB 的 `release/adi-silhouette-portable.7z`；
   - 编译约 41 KB 的 `release/ADI-Silhouette-Setup.exe`；
   - 生成 `release/SHA256SUMS.txt`。

3. 在 GitHub Release 页面（或 API）上传以上三个文件。名称必须保持不变；旧版的全量 zip、全量 Setup 和旧校验文件应从该 Release 删除，避免用户点错大文件。
4. 安装引导与源码里的版本号保持独立：引导读取的是 `SHA256SUMS.txt` 里列出的便携包哈希，因此固定下载地址始终是 Release 最新正式版的三个固定文件名。

## 发布前验证

- 用 `resources\\7zr.exe x -y release\\adi-silhouette-portable.7z`（或 7-Zip / Bandizip）解压，确认 `ADISilhouette/version.txt` 是正式版本号，`renderer/app.js` 没有 Beta 功能开关。
- 测试版的安装引导内置 `resources\\7zr.exe`（7-Zip 26.04）作为 `7zr.exe` 资源用于解压，不再依赖 Windows 自带 `tar.exe` 的 LZMA 支持；修改安装器源码后必须仍带 `/resource:resources\\7zr.exe,7zr.exe` 编译。
- 安装引导支持 `/silent`、`/base:<url>`、`/payload:<name>`、`/checksums:<name>`、`/dir:<path>`、`/no-shortcut`、`/launch`、`/no-launch`、`/local`；`/local` 才使用同目录的 7z 与校验文件，默认始终从 GitHub 发布页做分段下载。可用本地 Range HTTP 服务测试分段、续传与 SHA-256 校验。
- 安装向导应显示「下载并安装到」「创建桌面快捷方式」（默认勾选）和「安装完成后打开 ADI Silhouette」（默认勾选）三项；选择已有其他文件的目录时必须拒绝覆盖，不能删除用户文件。
- 安装完成后不应弹出独立完成 MessageBox；原窗口应显示「安装完成。」与「确定」按钮。点击「确定」才关闭窗口：若勾选「安装完成后打开 ADI Silhouette」，此时才启动软件；未勾选则直接关闭、不启动。未点击确定直接关闭窗口时不应启动软件。
- 创建桌面快捷方式时更新用户桌面的 `ADI Silhouette.lnk`；取消勾选时不要创建或改动已有快捷方式。安装应保留 `%APPDATA%\\ADI Silhouette\\presets.json` 中的用户预设。
