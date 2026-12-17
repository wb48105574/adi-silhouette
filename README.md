# ADI Silhouette

**让声音，留下剪影。**

ADI Silhouette 是一款为 Windows 打造的音频频谱 / 波形可视化工具：导入一首歌，实时调出喜欢的频谱形态，导出带透明通道的 MOV 或 PNG 序列，直接叠到封面、视频或 PV 上。

## 下载

### Beta 0.7.3（预发布）

> 这是当前测试中的 Beta 版本，不是正式版。正式版 0.1.0 继续保留在下方。

- **安装引导（推荐）**：[ADI-Silhouette-Setup-v0.7.3-beta.exe](https://github.com/wb48105574/adi-silhouette/releases/download/v0.7.3-beta/ADI-Silhouette-Setup-v0.7.3-beta.exe)，约 60 KB。
- **免安装完整包**：[adi-silhouette-v0.7.3-beta-portable.7z](https://github.com/wb48105574/adi-silhouette/releases/download/v0.7.3-beta/adi-silhouette-v0.7.3-beta-portable.7z)，约 109 MiB。
- **校验文件**：[SHA256SUMS-v0.7.3-beta.txt](https://github.com/wb48105574/adi-silhouette/releases/download/v0.7.3-beta/SHA256SUMS-v0.7.3-beta.txt)。
- **更新说明**：[Beta 0.7.3 更新内容](docs/README-beta-0.7.3.txt) · [Release 页面](https://github.com/wb48105574/adi-silhouette/releases/tag/v0.7.3-beta)

### 正式版 0.1.0

最新正式版见 [Releases](https://github.com/wb48105574/adi-silhouette/releases)。每个版本只提供两个下载，按需要选一个即可：

- **安装引导（推荐）**：`ADI-Silhouette-Setup.exe`，约 41 KB。引导程序从 GitHub 官方 Release 直接下载完整免安装包，支持断点续传与 SHA-256 校验；连接持续有进度时自动重试会一直续传，只有连续多次没有新进度才停止。安装时可以：
  - 选择「下载并安装到」的文件夹（默认 `%LOCALAPPDATA%\ADISilhouette`，可直接输入或浏览选择）；
  - 选择是否创建桌面快捷方式（默认勾选）；
  - 选择安装完成后是否打开 ADI Silhouette（默认勾选）。
  安装完成后，原窗口会显示「安装完成。」和「确定」按钮，不会另弹完成对话框；点击「确定」后关闭窗口，若勾选了「安装完成后打开 ADI Silhouette」则同时启动软件。
- **免安装完整包**：`adi-silhouette-portable.7z`，约 109 MiB。使用 7-Zip / Bandizip 解压后运行 `ADI Silhouette.exe`，不写注册表，不创建快捷方式。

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
