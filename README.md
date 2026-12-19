# UniX — 液态玻璃光学质感 × AI 高校空间学业工作台

<p align="center">
  <img src="https://img.shields.io/badge/License-GPL--3.0-blue.svg" alt="License: GPL-3.0" />
  <img src="https://img.shields.io/badge/Author-moming--Q-06B6D4.svg" alt="Author: moming-Q" />
  <img src="https://img.shields.io/badge/Platform-Web%20%7C%20Android%20(Capacitor%208)-10B981.svg" alt="Platform: Web | Android" />
</p>

<p align="center">
  <strong>实时双通道 GLSL 液态玻璃水滴光学引擎 · 120fps 物理弹簧与线性马达微振 · 西工大 / 北化双校原生教务直连</strong>
</p>

> **版权声明**：本项目源码、UI 视觉设计与展示截图版权归 **© 2026 moming-Q**（[github.com/moming-Q/Unix](https://github.com/moming-Q/Unix)）所有，遵循 **GNU General Public License v3.0 (GPL-3.0)** 协议开源。任何转载、演示、修改或二次分发**必须保留原作者版权声明、源码 SPDX 头及展示图水印**，并以相同 GPL-3.0 协议开放源码，严禁去除水印或闭源商用。

**UniX** 是一款面向中国高校学生打造的跨端（Web + Capacitor Android）AI 学业工作台。前端深度融合 **Apple HIG** 空间极简留白美学与 **Prism UI (`liquid_glass.frag`, GPL-3.0)** 实时物理折射色散着色器，集成了 **3D 飞卡审阅台、双视图子午线课表、3D 卷宗资料库与暗房精读、AI 多模态日程解析**，并原生内置 **西北工业大学（翱翔门户）** 与 **北京化工大学（正方教务 + 北化在线 MEOL）** 双校独立构建版本。

---

## 核心特性

### 1. 实时双通道 WebGL 液态玻璃引擎（对标 FlClash 光学质感）
- **真物理折射与 5 波段连续光谱色散**：遵循 GPL-3.0 协议移植并扩展 `chen08209/prism_ui/shaders/liquid_glass.frag` 核心光学模型，在仅覆盖单颗悬浮水滴的轻量 WebGL 画布（~25k 像素，移动 GPU 耗时 < 0.2ms）内执行两通道实时渲染：
  - **Pass 1 (`lens`)**：将底栏与分段切换器的实体上下亮边框实时外向折射，形成自然弯曲的红→橙→黄→绿→青→蓝连续光谱虹彩。
  - **Pass 2 (`lensContent`)**：结合黄金角 8-tap Vogel 采样盘渐变边缘模糊（`rimBlur`）与真实底景 `uGround` 混合，实现图标与文字沿液滴曲面壁柔和包裹变形，中心纯澈零雾感。
- **解析二阶弹簧 + 果冻形变 + 零重叠双 GPU 剪裁窗**：支持任意手势拖动、快速轻拂预测（Fling Projection）与过拉橡皮筋回弹，静止态自动停绘零耗电并无缝交回原生 Retina DOM。
- **Android 原生 X 轴线性马达微振**：通过自研 Capacitor 插件 `UniXHapticsPlugin` 调用硬件级 `HapticFeedbackConstants.SEGMENT_FREQUENT_TICK / CLOCK_TICK`，按下无冗余首振，仅在滑过每个选块边界或切换页面时输出约 4ms 干脆微振反馈。

### 2. 五大空间视图与 AI 多模态工作流
- **审阅台（3D Swipe Deck）**：手势左右滑卡审批 AI 解析出的课程、作业与考务提案，支持卡片内联微调时间地点与 24H 日轨遥测。
- **课表（Meridian Timeline & 周网格双视图）**：支持「时间轨视图」与「周网格课表」一键丝滑切换、20 周学期导航、冲突检测与一键自愈调度，支持 Excel / CSV / JSON / 粘贴文本离线导入。
- **校园中心（NWPU / BUCT 原生直连）**：
  - **西工大翱翔版 (`com.zhixiaoyuan.stage3`)**：通过独立重写的原生 `NwpuPortalPlugin` 直连官方翱翔门户与教务系统，自动同步长安/友谊双校区作息课表、官方 GPA 与加权均分、宿舍电费/校园网费及考试倒计时。
  - **北化专属版 (`com.zhixiaoyuan.buct`)**：通过独立重写的原生 `BuctPortalPlugin` 直连正方教务（支持校园网直连 / WebVPN 切换）与北化在线 MEOL 平台，支持 GBK 编码自适配提取待交作业 DDL 并一键推入审阅台。
- **课程资料（3D Folio Vault & 暗房精读）**：3D 折叠卷宗管理、Spotlight 检索、知识星图与象牙纸质感暗房精读视图，支持 OCR / 原文高亮溯源与内联校准。
- **导入与 AI 快捷助手（Intake & Quick AI Drawer）**：支持 DeepSeek（含视觉模型识图）及 OpenAI 兼容端点自定义配置，支持拍照/上传文件/粘贴通知实时解析并生成结构化学习计划。

---

## 界面实拍（含防盗版权水印）

> 以下实拍截图均已压制 `© 2026 moming-Q · UniX · GPL-3.0` 版权水印，未经许可请勿涂抹、裁切水印或挪作他用。

| 深色底栏 3× 液态玻璃微距 | 浅色底栏 3× 液态玻璃微距 |
| :---: | :---: |
| ![深色液态玻璃微距](docs/assets/liquid-glass-dark-macro.png) | ![浅色液态玻璃微距](docs/assets/liquid-glass-light-macro.png) |

| 子午线课表视图 | 3D 卷宗资料库 | 北化校园（深色） | 北化校园（浅色） |
| :---: | :---: | :---: | :---: |
| ![子午线课表](docs/assets/meridian-timeline.png) | ![课程资料库](docs/assets/wallet-vault.png) | ![北化深色](docs/assets/buct-campus-dark.png) | ![北化浅色](docs/assets/buct-campus-light.png) |

---

## 技术栈

- **前端框架**：React 19 + TypeScript 5 + Vite 8 + Tailwind CSS 3 + Motion 14
- **图形与动效**：原生 WebGL GLSL ES 1.00 双通道液态玻璃着色器 + 解析二阶弹簧引擎 (`PrismSpring`)
- **移动端封装**：Capacitor 8 Android（自研 `NwpuPortalPlugin`、`BuctPortalPlugin`、`UniXHapticsPlugin` 与本地通知调度）
- **认证与测试**：Node Test Runner（57 项单元测试）+ Playwright 4 层全量移动端 E2E 回归（108 项用例）+ 可选独立 Python SQLite 认证服务 (`auth-service/`)

---

## 快速开始

### 1. 本地 Web 开发与测试

```bash
# 安装依赖（Node.js >= 20）
npm install

# 启动本地开发服务器 (http://127.0.0.1:4173)
npm run dev

# 运行 57 项单元测试
npm test

# 构建生产包
npm run build
```

> 可选环境变量请参考 [`.env.example`](.env.example)，切勿将任何 API Key 或个人账号凭据提交至仓库。

### 2. 构建双校 Android APK

需预先配置 Android SDK 与 JDK 17+，并在 `android/local.properties` 中设置 `sdk.dir`：

```powershell
# 构建西工大翱翔版 (com.zhixiaoyuan.stage3)
Remove-Item Env:VITE_SCHOOL_EDITION -ErrorAction SilentlyContinue
npm run build
npx cap sync android
cd android
.\gradlew.bat :app:assembleDebug

# 构建北化专属版 (com.zhixiaoyuan.buct)
cd ..
$env:VITE_SCHOOL_EDITION = "buct"
npm run build
npx cap sync android
cd android
.\gradlew.bat :app:assembleDebug -PschoolEdition=buct
```

---

## 版权合规、第三方开源致谢与免责声明

完整第三方开源许可与版权归属清单请查阅根目录 [`NOTICE`](NOTICE) 与 [`public/font-licenses.txt`](public/font-licenses.txt)：

| 组件 / 参考 | 协议 | 说明 |
| :--- | :--- | :--- |
| [chen08209/prism_ui](https://github.com/chen08209/prism_ui) | **GNU GPL-3.0** | `liquidGlassDropletWebGL.ts`、`liquidGlassOptics.ts`、`prismSpring.ts`、`prismTheme.ts` 移植/适配其液态玻璃着色器与弹簧色彩体系，本项目依法采用 **GNU GPL-3.0** 协议开源并保留上游版权头。 |
| [concord-net/FlClash](https://github.com/concord-net/FlClash) | **GNU GPL-3.0** | 液态玻璃底栏微距质感与跨槽线性马达微振交互对标参考（未复用其源码）。 |
| Noto Sans SC / Roboto Flex / Space Grotesk / JetBrains Mono | **SIL OFL 1.1** | 全站仅通过 `@fontsource` 打包 SIL OFL 1.1 开源字体，不含任何闭源或专有字体文件。 |
| 西工大 / 北化原生教务插件 | **独立重写（GPL-3.0）** | `NwpuPortalPlugin.java` 与 `BuctPortalPlugin.java` 为独立从零编写的本地客户端协议适配，不包含任何未授权第三方代码。 |

### 非官方免责声明
- “西北工业大学 / NWPU / 翱翔门户”及“北京化工大学 / BUCT / 北化在线”等相关名称、标识与商标均归各自高校所有。
- 本项目为学生个人发起的开源学习与效率工具，**并非任何高校官方应用**；用户学号与会话 Cookie 仅存储于用户本地设备并与官方门户直连通信，作者与本仓库不收集、不上传任何个人账号凭据。

---

## License

本项目采用 **[GNU General Public License v3.0 (GPL-3.0)](LICENSE)** 协议开源。  
Copyright © 2026 **moming-Q**. All rights reserved under GPL-3.0.
