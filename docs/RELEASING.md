# 发布流程

每个正式版 Release 只保留三个固定名称的资产：

| 资产 | 用途 |
| --- | --- |
| `adi-silhouette-portable.7z` | 完整的免安装包，约 109 MiB |
| `ADI-Silhouette-Setup.exe` | 约 45 KB 的下载安装引导，从同一个 Release 拉取并校验便携包 |
| `SHA256SUMS.txt` | 便携包与引导程序的 SHA-256 校验值 |

## Beta 预发布

Beta 版使用带 `-beta` 的独立标签，并在 GitHub Release 上勾选 **预发布（prerelease）**，不要覆盖正式版的 tag、安装包或校验文件。

以 Beta 0.7.3 为例：

- 标签：`v0.7.3-beta`
- 资产：`ADI-Silhouette-Setup-v0.7.3-beta.exe`、`adi-silhouette-v0.7.3-beta-portable.7z`、`SHA256SUMS-v0.7.3-beta.txt`
- 打包脚本：`scripts/package-beta073.ps1`；界面里的 `BUILD_VERSION` 为 `0.7.3`，`package.json` 的正式版本基线仍保持 `0.1.0`
- 安装引导优先使用同目录的便携包和校验文件；找不到时才从该 Beta 标签的 Release 下载

正式版 `v0.1.0` 的 Release 与资产保持不动。Beta 安装包、便携包等大文件不提交到源码仓库，只放在对应预发布中。

## 为什么这样发布

GitHub 对单个 Release 资产有 2 GiB 限制，但国内访问 `release-assets.githubusercontent.com` 往往只有几十 KB/s；完整包越大，下载越容易失败。安装引导只下载约 45 KB，本身可以直接从 GitHub 页面保存；它再用 Range 分块、断点续传从 GitHub 官方 Release 拉取完整便携包。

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
   - 编译约 45 KB 的 `release/ADI-Silhouette-Setup.exe`；
   - 生成 `release/SHA256SUMS.txt`。

3. 在 GitHub Release 页面（或 API）上传以上三个文件。名称必须保持不变；旧版的全量 zip、全量 Setup 和旧校验文件应从该 Release 删除，避免用户点错大文件。
4. 安装引导与源码里的版本号保持独立：引导读取的是 `SHA256SUMS.txt` 里列出的便携包哈希，因此固定下载地址始终是 Release 最新正式版的三个固定文件名。

## 发布前验证

- 用 Windows 自带 `tar.exe -xf release\\adi-silhouette-portable.7z` 解压，确认 `ADISilhouette/version.txt` 是正式版本号，`renderer/app.js` 没有 Beta 功能开关。
- 安装引导支持 `/silent`、`/base:<url>`、`/payload:<name>`、`/checksums:<name>`、`/dir:<path>`、`/no-shortcut`、`/launch`、`/no-launch`，可用本地 HTTP 服务测试断点续传与 SHA-256 校验。
- 安装向导应显示「下载并安装到」「创建桌面快捷方式」（默认勾选）和「安装完成后打开 ADI Silhouette」（默认勾选）三项；选择已有其他文件的目录时必须拒绝覆盖，不能删除用户文件。
- 安装完成后不应弹出独立完成 MessageBox；原窗口应显示「安装完成。」与「确定」按钮。点击「确定」才关闭窗口：若勾选「安装完成后打开 ADI Silhouette」，此时才启动软件；未勾选则直接关闭、不启动。未点击确定直接关闭窗口时不应启动软件。
- 创建桌面快捷方式时更新用户桌面的 `ADI Silhouette.lnk`；取消勾选时不要创建或改动已有快捷方式。安装应保留 `%APPDATA%\\ADI Silhouette\\presets.json` 中的用户预设。
