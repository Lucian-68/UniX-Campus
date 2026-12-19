<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/unix-hero-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="docs/assets/unix-hero-light.svg" />
    <img alt="UniX — 液态玻璃光学质感 × AI 高校空间学业工作台" src="docs/assets/unix-hero-dark.svg" width="100%" />
  </picture>
</p>

<p align="center">
  <a href="https://github.com/moming-Q/Unix/releases/tag/v1.0.0"><img src="https://img.shields.io/badge/Release-v1.0.0-0891B2?style=flat-square" alt="Release v1.0.0" /></a>
  <img src="https://img.shields.io/badge/Platform-Web%20%7C%20Android-0E7490?style=flat-square" alt="Platform Web | Android" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-GPL--3.0-155E75?style=flat-square" alt="License GPL-3.0" /></a>
</p>

<p align="center">
  <strong>液态玻璃光学质感 × AI 高校空间学业工作台</strong> — 支持西北工业大学（翱翔门户）与北京化工大学（正方教务 / 北化在线）原生直连同步。
</p>

<p align="center">
  <a href="https://github.com/moming-Q/Unix/releases/download/v1.0.0/UniX-NWPU-Aoxiang.apk"><strong>⬇ 下载西工大翱翔版 APK（16.79 MB）</strong></a>
  &nbsp;&nbsp;·&nbsp;&nbsp;
  <a href="https://github.com/moming-Q/Unix/releases/download/v1.0.0/UniX-BUCT-Beihua.apk"><strong>⬇ 下载北化专属版 APK（16.79 MB）</strong></a>
  &nbsp;&nbsp;·&nbsp;&nbsp;
  <a href="https://github.com/moming-Q/Unix/releases/tag/v1.0.0">查看 Release 说明与 SHA-256</a>
</p>

<p align="center">
  <img src="docs/assets/liquid-glass-dark-macro.png" alt="深色底栏 3× 液态玻璃微距实拍" width="49%" />
  <img src="docs/assets/liquid-glass-light-macro.png" alt="浅色底栏 3× 液态玻璃微距实拍" width="49%" />
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/divider-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="docs/assets/divider-light.svg" />
    <img alt="" src="docs/assets/divider-dark.svg" width="100%" />
  </picture>
</p>

## 核心特性

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/unix-bento-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="docs/assets/unix-bento-light.svg" />
    <img alt="UniX 核心特性 2x2 玻璃卡片" src="docs/assets/unix-bento-dark.svg" width="100%" />
  </picture>
</p>

- **水滴划过底栏时的真实彩虹折射与零重叠**：仅对单颗悬浮水滴开启轻量 WebGL 画布（约 `25k px`，移动 GPU 耗时 `< 0.2ms`），以两通道 GLSL（`liquidGlassDropletWebGL.ts`）将底栏与切换器实体上下边框弯曲折射为 5 波段连续光谱，配合 8-tap Vogel 渐变边缘模糊与双 GPU 反向剪裁窗，静止态自动停绘交回原生 DOM。
- **跟手的果冻弹性与逐格干脆微振**：由解析二阶弹簧（`PrismSpring`）统一驱动位移、抬起膨胀与果冻拉伸，支持轻拂预测与边缘橡皮筋回弹；原生 `UniXHapticsPlugin` 直驱 Android 硬件 `Vibrator`（`USAGE_TOUCH` + `PRIMITIVE_TICK` / `EFFECT_TICK`），按下无冗余首振，滑过每个选块边界即触发单次清脆颗粒感。
- **打开即同步的高校课表与学业看板**：自动拉取当前学期课表、GPA / 加权均分、考务倒计时、西工大宿舍电费与校园网费、以及北化在线 MEOL 待交作业 DDL，并可将作业一键推入审阅台管理。
- **五大空间视图与多模态 AI 助手**：内置 3D 飞卡审阅台、时间轨 / 周网格双视图课表（含冲突检测与一键自愈）、3D 折叠卷宗资料库与象牙纸暗房精读，支持自定义 DeepSeek（含视觉模型识图）及 OpenAI 兼容端点解析拍照通知与 Excel / CSV / JSON 课表。

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/divider-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="docs/assets/divider-light.svg" />
    <img alt="" src="docs/assets/divider-dark.svg" width="100%" />
  </picture>
</p>

## 界面实拍

| 子午线课表视图 | 3D 卷宗资料库 | 北化校园（深色） | 北化校园（浅色） |
| :---: | :---: | :---: | :---: |
| ![子午线课表](docs/assets/meridian-timeline.png) | ![课程资料库](docs/assets/wallet-vault.png) | ![北化深色](docs/assets/buct-campus-dark.png) | ![北化浅色](docs/assets/buct-campus-light.png) |

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/divider-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="docs/assets/divider-light.svg" />
    <img alt="" src="docs/assets/divider-dark.svg" width="100%" />
  </picture>
</p>

## 支持高校与适配新学校

两版 Android 安装包采用独立包名与桌面标识，可在同一台手机并存安装；其他高校用户可直接使用通用课表导入（Excel / CSV / JSON / AI 识图）或按下方指引接入本校教务。

| 版本 | Android 包名 | 接入系统 | 已支持能力 |
| :--- | :--- | :--- | :--- |
| **西工大翱翔版** | `com.zhixiaoyuan.stage3` | 翱翔门户 + 教务系统 | 长安/友谊双校区作息课表、官方 GPA 与加权均分、宿舍电费、校园网费、考务倒计时 |
| **北化专属版** | `com.zhixiaoyuan.buct` | 正方教务 + 北化在线 MEOL | 校园网直连 / WebVPN 双通道课表与成绩、GBK 编码适配提取待交作业 DDL 并推入审阅台 |

### 3 步为你的高校适配 UniX（欢迎提交 PR）

1. **声明学校构建配置**：在 [`src/config/schoolEdition.ts`](src/config/schoolEdition.ts) 注册学校标识，并在 [`android/app/build.gradle`](android/app/build.gradle) 分配独立 `applicationId` 与 `appLabel`。
2. **编写纯函数数据解析器**：参考 [`src/services/nwpuParsers.ts`](src/services/nwpuParsers.ts) / [`src/services/buctParsers.ts`](src/services/buctParsers.ts) 编写作息节次、周次、课表与成绩解析函数，并在 `tests/` 下补充对应的 Node 单元测试。
3. **实现原生直连插件与页面**：参考 `NwpuPortalPlugin.java` / `BuctPortalPlugin.java` 实现登录会话与数据同步桥接，在 [`MainActivity.java`](android/app/src/main/java/com/zhixiaoyuan/stage3/MainActivity.java) 注册即可复用全部液态玻璃与空间视图。

想直接发起本校适配讨论或提交需求？请查阅 [贡献指南 (CONTRIBUTING.md)](CONTRIBUTING.md) 或使用 [新高校适配申请模板](https://github.com/moming-Q/Unix/issues/new?template=school_adapter.yml)。

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/divider-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="docs/assets/divider-light.svg" />
    <img alt="" src="docs/assets/divider-dark.svg" width="100%" />
  </picture>
</p>

## 快速开始与构建

技术栈：`React 19` · `TypeScript 5` · `Vite 8` · `Tailwind CSS 3` · `Motion 14` · `WebGL GLSL` · `Capacitor 8 Android`（含 58 项单元测试与 108 项 Playwright 移动端 E2E 回归，详见 [CHANGELOG.md](CHANGELOG.md)）。

### 本地 Web 开发

```bash
# Node.js >= 20
npm install
npm run dev      # 启动开发预览 http://127.0.0.1:4173
npm test         # 运行 58 项单元测试
npm run build    # 构建生产包
```

### 双校 Android APK 构建

预先配置 Android SDK 与 JDK 17+，在 `android/local.properties` 指定 `sdk.dir`：

```powershell
# 西工大翱翔版 (com.zhixiaoyuan.stage3)
Remove-Item Env:VITE_SCHOOL_EDITION -ErrorAction SilentlyContinue
npm run build; npx cap sync android
cd android; .\gradlew.bat :app:assembleDebug

# 北化专属版 (com.zhixiaoyuan.buct)
cd ..; $env:VITE_SCHOOL_EDITION = "buct"
npm run build; npx cap sync android
cd android; .\gradlew.bat :app:assembleDebug -PschoolEdition=buct
```

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/divider-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="docs/assets/divider-light.svg" />
    <img alt="" src="docs/assets/divider-dark.svg" width="100%" />
  </picture>
</p>

## 开源协议、致谢与免责声明

- **开源协议**：本项目采用 **[GNU General Public License v3.0 (GPL-3.0)](LICENSE)** 协议开源，Copyright © 2026 **moming-Q**。二次分发、修改或演示请遵循 GPL-3.0 协议并保留原作者与上游版权声明。
- **上游致谢与合规声明**：
  - 液态玻璃双通道折射色散着色器、弹簧曲线与色调梯阶适配自 [chen08209/prism_ui](https://github.com/chen08209/prism_ui)（GNU GPL-3.0），交互手感对标 [concord-net/FlClash](https://github.com/concord-net/FlClash)（GNU GPL-3.0）。
  - 全部内置字体均通过 `@fontsource` 引入 **SIL OFL 1.1** 开源字体（Noto Sans SC、Roboto Flex、Space Grotesk、JetBrains Mono），详见 [`NOTICE`](NOTICE) 与 [`public/font-licenses.txt`](public/font-licenses.txt)。
- **高校非官方声明**：西工大与北化教务直连插件均为独立重写实现，账号会话仅保存在用户本地设备并与官方门户直连通信；本项目并非任何高校官方应用，相关名称与商标归对应高校所有。
