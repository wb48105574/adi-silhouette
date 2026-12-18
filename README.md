# ADI Silhouette

**让声音，留下剪影。**

ADI Silhouette 是一款为 Windows 打造的音频频谱 / 波形可视化工具：导入一首歌，实时调出喜欢的频谱形态，导出带透明通道的 MOV 或 PNG 序列，直接叠到封面、视频或 PV 上。

## 下载

最新正式版见 [Releases](https://github.com/wb48105574/adi-silhouette/releases)。每个版本只提供两个下载，按需要选一个即可：

**版本前缀**：正式版用 `v`（当前 `v0.1.0`）；Alpha 用 `a`（已发布的旧版为 `a0.7.3`，原 `v0.7.3-beta` 名称已更名）；Beta 用 `b`（当前 `b0.7.4`）。软件内页脚/版本、安装引导、卸载器和下载文件名使用同一个标识。

- 最新测试版 **Beta b0.7.4**：见 [b0.7.4 Release](https://github.com/wb48105574/adi-silhouette/releases/tag/b0.7.4)，下载文件为 `ADI-Silhouette-Setup-b0.7.4.exe`、`adi-silhouette-b0.7.4-portable.7z` 和 `SHA256SUMS-b0.7.4.txt`。
- 旧测试版 **Alpha a0.7.3**：见 [a0.7.3 Release](https://github.com/wb48105574/adi-silhouette/releases/tag/a0.7.3)，下载文件为 `ADI-Silhouette-Setup-a0.7.3.exe`、`adi-silhouette-a0.7.3-portable.7z` 和 `SHA256SUMS-a0.7.3.txt`。
- 正式版 **v0.1.0**：见 [v0.1.0 Release](https://github.com/wb48105574/adi-silhouette/releases/tag/v0.1.0)，下载文件为 `ADI-Silhouette-Setup.exe`、`adi-silhouette-portable.7z` 和 `SHA256SUMS.txt`。

- **安装引导（推荐）**：`ADI-Silhouette-Setup.exe`（Beta/Alpha 文件名带对应前缀，如 `ADI-Silhouette-Setup-b0.7.4.exe`），约 650 KB。引导程序先从 GitHub Release 的可用下载源（ghfast.top / gh-proxy.org / gh-proxy.com / ghproxy.net，最后回退官方源）中选择一个，再用 Windows 自带的 curl 将文件分成 8 段并行下载、每段独立断点续传，全部到齐后合并并校验 SHA-256（安装器内置的官方哈希，不信任镜像）；进度显示包含正在写入的 `.tmp`。每个安装器使用独立任务目录，同时运行多个安装器不会互相占用文件。校验通过后由安装器内置的官方 7-Zip `7zr.exe` 解压（不依赖 Windows 自带的 `tar.exe`），失败或取消会清理本次任务的临时文件。安装时可以：
  - 选择「下载并安装到」的文件夹（默认 `%LOCALAPPDATA%\ADISilhouette`，可直接输入或浏览选择）；
  - 选择是否创建桌面快捷方式（默认勾选）；
  - 选择安装完成后是否打开 ADI Silhouette（默认勾选）。
  安装完成后，原窗口会显示「安装完成。」和「确定」按钮，不会另弹完成对话框；点击「确定」后关闭窗口，若勾选了「安装完成后打开 ADI Silhouette」则同时启动软件。
- **免安装完整包**：`adi-silhouette-portable.7z`（Beta/Alpha 文件名带对应前缀，如 `adi-silhouette-b0.7.4-portable.7z`），约 109 MiB。使用 7-Zip / Bandizip 解压后运行 `ADI Silhouette.exe`，不写注册表，不创建快捷方式。

同一 Release 里还提供 `SHA256SUMS.txt`，可用于核对下载文件的完整性。

## 功能

- 导入 MP3 / WAV / FLAC / M4A，自动分析 60fps 频谱
- 频谱模式：底部横向柱状、上下镜像柱状
- 波形模式：时域波形、起音 / 释放、同步偏移、节拍脉冲
- 可调：颜色、单色 / 双色渐变、柱宽、粗细、圆角、高度、柱数、频率范围、灵敏度、平滑与频响曲线
- 可视化预览：拖动吸附、滚轮缩放、平移画面、尺寸读数
- 导出 16:9：1080p / 2K / 4K，30 / 60fps
- 默认 **MOV / QTRLE + Alpha**，可选 ProRes 4444 + Alpha、PNG 序列 + Alpha
- 预设保存 / 加载，自动记住上次参数与界面主题
- 自动检查新版本：在软件内弹窗确认并直接下载新版安装下载器
- 原生界面：深色主线和浅色「纸感 · 编辑」主题

## 目录结构

- `main.js` — Electron 主进程
- `preload.js` — 安全桥接
- `renderer/` — 界面、预览、交互
- `shared/` — 频谱分析、布局、绘制算法
- `main/` — FFmpeg 转码、导出 Worker、预设读写
- `docs/THIRD_PARTY_NOTICES.txt` — 第三方组件声明

## 开发

```powershell
pnpm install
pnpm start
```

需要 Node.js 22+ 和 pnpm。

导出功能使用 FFmpeg。开发时需要把 FFmpeg 放到：

```text
resources/ffmpeg.exe
```

FFmpeg 二进制不提交进仓库。

## 构建

```powershell
pnpm dist
```

便携版 EXE 会输出到 `dist/`。

正式版 Release 的打包、7z 压缩和安装引导编译由 `scripts/package-release.ps1` 完成，上传约定见 [`docs/RELEASING.md`](docs/RELEASING.md)。

## License

MIT
