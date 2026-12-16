# ADI Silhouette

**让声音，留下剪影。**

ADI Silhouette 是一款为 Windows 打造的音频频谱 / 波形可视化工具：导入一首歌，实时调出喜欢的频谱形态，导出带透明通道的 MOV 或 PNG 序列，直接叠到封面、视频或 PV 上。

## 下载

中国大陆直连 GitHub 附件经常超时或失败，请优先使用下面的**加速链接**。它们转发自同一个 GitHub 文件，内容与官方完全一致（SHA256 见下）。若加速线路临时不可用，可再试备用线路或 GitHub 原始链接。

**安装版 Setup.exe**（安装后从桌面「ADI Silhouette」打开）

- [加速线路 1](https://ghfast.top/https://github.com/wb48105574/adi-silhouette/releases/download/v0.1.0/adi-silhouette-v0.1.0-Setup.exe) · [加速线路 2](https://gh-proxy.org/https://github.com/wb48105574/adi-silhouette/releases/download/v0.1.0/adi-silhouette-v0.1.0-Setup.exe) · [GitHub 原始链接](https://github.com/wb48105574/adi-silhouette/releases/download/v0.1.0/adi-silhouette-v0.1.0-Setup.exe)

**免安装版 portable.zip**（解压后运行 `ADI Silhouette.exe`，无需安装）

- [加速线路 1](https://ghfast.top/https://github.com/wb48105574/adi-silhouette/releases/download/v0.1.0/adi-silhouette-v0.1.0-portable.zip) · [加速线路 2](https://gh-proxy.org/https://github.com/wb48105574/adi-silhouette/releases/download/v0.1.0/adi-silhouette-v0.1.0-portable.zip) · [GitHub 原始链接](https://github.com/wb48105574/adi-silhouette/releases/download/v0.1.0/adi-silhouette-v0.1.0-portable.zip)

**校验文件 SHA256SUMS-v0.1.0.txt**：[加速下载](https://ghfast.top/https://github.com/wb48105574/adi-silhouette/releases/download/v0.1.0/SHA256SUMS-v0.1.0.txt) · [GitHub 原始链接](https://github.com/wb48105574/adi-silhouette/releases/download/v0.1.0/SHA256SUMS-v0.1.0.txt)

海外用户或已配置代理时，直接用 GitHub 原始链接即可。所有正式版本见 [Releases](https://github.com/wb48105574/adi-silhouette/releases)。

### 校验

下载完成后可核对 SHA256：

```
56df9a48391a22be9f3add958f499be630ac11494c16abe2ce2cd71832087e0c  adi-silhouette-v0.1.0-Setup.exe
68a9b1583d6aac4c0044481c7281dd44a7485d7e46a75aa5f1d24d483104219b  adi-silhouette-v0.1.0-portable.zip
```

Windows 校验命令（PowerShell）：

```powershell
Get-FileHash -Algorithm SHA256 .\adi-silhouette-v0.1.0-Setup.exe
```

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

## License

MIT
