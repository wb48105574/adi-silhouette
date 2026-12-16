# ADI Silhouette

**让声音，留下剪影。**

ADI Silhouette 是一款为 Windows 打造的音频频谱 / 波形可视化工具：导入一首歌，实时调出喜欢的频谱形态，导出带透明通道的 MOV 或 PNG 序列，直接叠到封面、视频或 PV 上。

## 下载

请选择离你最近、能正常访问的线路。两条线路的文件内容完全相同，SHA256 见下方。

| 线路 | 说明 | 文件 |
| --- | --- | --- |
| GitHub（海外 / 有代理） | 官方原始发布，权威来源 | [安装版 Setup.exe](https://github.com/wb48105574/adi-silhouette/releases/download/v0.1.0/adi-silhouette-v0.1.0-Setup.exe) · [免安装版 portable.zip](https://github.com/wb48105574/adi-silhouette/releases/download/v0.1.0/adi-silhouette-v0.1.0-portable.zip) |
| Gitee（中国大陆推荐） | 国内直连，速度快；因 Gitee 单附件上限 100 MB，安装包拆成 2 个分卷 | [Gitee Release 页面](https://gitee.com/adi-m/adi-silhouette/releases/tag/v0.1.0) |

### Gitee 分卷下载与合并

Gitee 镜像提供以下附件（可直接点击下载）：

- 安装版分卷：[adi-silhouette-v0.1.0-Setup.exe.part1](https://gitee.com/adi-m/adi-silhouette/releases/download/v0.1.0/adi-silhouette-v0.1.0-Setup.exe.part1) · [.part2](https://gitee.com/adi-m/adi-silhouette/releases/download/v0.1.0/adi-silhouette-v0.1.0-Setup.exe.part2)
- 免安装版分卷：[adi-silhouette-v0.1.0-portable.zip.part1](https://gitee.com/adi-m/adi-silhouette/releases/download/v0.1.0/adi-silhouette-v0.1.0-portable.zip.part1) · [.part2](https://gitee.com/adi-m/adi-silhouette/releases/download/v0.1.0/adi-silhouette-v0.1.0-portable.zip.part2)
- 合并脚本：[merge-setup.bat](https://gitee.com/adi-m/adi-silhouette/releases/download/v0.1.0/merge-setup.bat) · [merge-portable.bat](https://gitee.com/adi-m/adi-silhouette/releases/download/v0.1.0/merge-portable.bat)
- 校验文件：[SHA256SUMS-gitee.txt](https://gitee.com/adi-m/adi-silhouette/releases/download/v0.1.0/SHA256SUMS-gitee.txt)

把同一组的两个分卷放到同一个文件夹，双击对应的合并脚本即可：

- `merge-setup.bat` → 生成 `adi-silhouette-v0.1.0-Setup.exe`
- `merge-portable.bat` → 生成 `adi-silhouette-v0.1.0-portable.zip`

脚本会自动合并并校验 SHA256，校验通过才可以使用。也可以手动合并：

```bat
copy /b adi-silhouette-v0.1.0-Setup.exe.part1 + adi-silhouette-v0.1.0-Setup.exe.part2 adi-silhouette-v0.1.0-Setup.exe
```

### 校验

合并后的完整文件 SHA256：

```
56df9a48391a22be9f3add958f499be630ac11494c16abe2ce2cd71832087e0c  adi-silhouette-v0.1.0-Setup.exe
68a9b1583d6aac4c0044481c7281dd44a7485d7e46a75aa5f1d24d483104219b  adi-silhouette-v0.1.0-portable.zip
```

Windows 校验命令（PowerShell）：

```powershell
Get-FileHash -Algorithm SHA256 .\adi-silhouette-v0.1.0-Setup.exe
```

国内网络直连 GitHub Release 附件经常超时或只有几十 KB/s，这不是文件损坏。国内用户请优先使用 Gitee 线路；海外用户使用 GitHub 线路即可。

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
