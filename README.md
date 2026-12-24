<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/unix-hero-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="docs/assets/unix-hero-light.svg" />
    <img alt="UniX — 液态玻璃光学质感 × AI 高校空间学业工作台" src="docs/assets/unix-hero-dark.svg" width="100%" />
  </picture>
</p>

<p align="center">
  <a href="https://github.com/moming-Q/UniX-Campus/releases/tag/v1.1.0"><img src="https://img.shields.io/badge/Release-v1.1.0-0891B2?style=flat-square" alt="Release v1.1.0" /></a>
  <img src="https://img.shields.io/badge/Platform-Web%20%7C%20Android-0E7490?style=flat-square" alt="Platform Web | Android" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-GPL--3.0-155E75?style=flat-square" alt="License GPL-3.0" /></a>
</p>

<p align="center">
  <strong>液态玻璃光学质感 × AI 高校空间学业工作台</strong> — 单一通用安装包运行时切换 <strong>西北工业大学 / 北京化工大学 / 西安电子科技大学 / 西安交通大学</strong> 与通用高校模式。
</p>

<p align="center">
  <a href="https://github.com/moming-Q/UniX-Campus/releases/download/v1.1.0/UniX-Universal-v1.1.0.apk"><strong>↓ 下载通用多校正式版 APK（v1.1.0 · 16.88 MB）</strong></a>
  &nbsp;&nbsp;·&nbsp;&nbsp;
  <a href="https://github.com/moming-Q/UniX-Campus/releases/tag/v1.1.0">Release v1.1.0 说明与 SHA-256</a>
  &nbsp;&nbsp;·&nbsp;&nbsp;
  <a href="CHANGELOG.md">更新日志 (CHANGELOG)</a>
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

- **水滴划过底栏时的真实彩虹折射与零重叠**：仅对单颗悬浮水滴开启轻量 WebGL 画布（约 `25k px`，移动 GPU 耗时 `< 0.2ms`），采用无分支 5-tap 光谱柔雾双通道 GLSL 着色器（`10 taps/px`，彻底消除 Adreno / Mali 移动 GPU 下的 mipmap 黑虚线环），配合双 GPU 反向剪裁窗实现 0% 图标重叠，静止态自动停绘交回原生 DOM。
- **跟手的果冻弹性与 4 档线性马达微振**：由解析二阶弹簧（`PrismSpring`）统一驱动位移、抬起膨胀与果冻拉伸，支持轻拂速度钳位预测与边缘橡皮筋回弹；原生 `UniXHapticsPlugin` 对标 FlClash 采用 `DecorView` + 4 档线性马达反馈（3s 偏好缓存），按下无冗余首振，滑过每个选块边界即触发单次干脆颗粒感。
- **单一通用多校运行时直连与单周考试精准入表**：内置 [`schoolRegistry.ts`](src/config/schoolRegistry.ts) 运行时切换 **西北工业大学 / 北京化工大学（直连 / WebVPN + MEOL）/ 西安电子科技大学 / 西安交通大学（洁净室金智 Wisedu EHall）**；自动同步课表、GPA、考务、电费、网费与待交作业。考试与一次性事件统一走 `upsertExamCourse` 精确写入对应单周当天，并自动治愈旧版残留与云端复活的 `1-20 周` 副本。
- **零跳动 120Hz 切周、桌面小组件与云端同步**：课表双视图支持零外边距跳动（`deltaY = 0.00px`）的 120Hz 并排左右滑切周与连滑防抖；内置 Android 原生 **4×2 桌面课表小组件**、支持 `revision` 乐观锁与 `ETag 304` 的工作区云端快照同步，以及自定义 DeepSeek（含视觉模型识图）与 OpenAI 兼容端点解析拍照通知及 Excel / CSV / JSON 课表。

## 界面实拍

| 子午线课表视图 | 3D 卷宗资料库 | 北化校园（深色） | 北化校园（浅色） |
| :---: | :---: | :---: | :---: |
| ![子午线课表](docs/assets/meridian-timeline.png) | ![课程资料库](docs/assets/wallet-vault.png) | ![北化深色](docs/assets/buct-campus-dark.png) | ![北化浅色](docs/assets/buct-campus-light.png) |

## 支持高校与适配新学校

`v1.1.0` 起默认发布单一通用多校安装包（`com.zhixiaoyuan.stage3`），安装后可在首次引导、校园页顶部芯片或个人中心随时切换高校（同时保留可选的 `-PschoolEdition=buct` / `-PbuctTest` 独立包名构建选项）。

| 高校 / 模式 | 运行包名 | 接入系统 | 已支持能力 |
| :--- | :--- | :--- | :--- |
| **西北工业大学（NWPU）** | `com.zhixiaoyuan.stage3` | 翱翔门户 + 教务系统（`nwpu-jwxt.js`） | 长安/友谊冬夏双作息课表、官方 GPA 与班级排名、多源考务完整抓取、单周考试入表、宿舍电费与校园网费 |
| **北京化工大学（BUCT）** | `com.zhixiaoyuan.stage3`（可选独立 `com.zhixiaoyuan.buct`） | 正方教务（`buct-jw.js`）+ 北化在线 MEOL | 校园网直连 / WebVPN 双通道、Live WebView 复用、GBK 编码适配提取待交作业 DDL 并推入审阅台 |
| **西安电子科技大学（XDU）** | `com.zhixiaoyuan.stage3` | 金智 Wisedu EHall（`wisedu-ehall.js`） | 11 节冬夏双作息自动切换、课表 / 成绩 / 考务本地采集与隐私脱敏结构诊断导出 |
| **西安交通大学（XJTU）** | `com.zhixiaoyuan.stage3` | 金智 Wisedu EHall（`wisedu-ehall.js`） | 50 分钟 11 节冬夏双作息自动切换、课表 / 成绩 / 考务本地采集与隐私脱敏结构诊断导出 |
| **通用高校模式** | `com.zhixiaoyuan.stage3` | 离线导入 + AI 识图 | 支持 Excel / CSV / JSON / 粘贴文本 / 截图识课表，手动添课一键切换单周/全学期 |

### 3 步为你的高校适配 UniX（欢迎提交 PR）

1. **声明学校元数据清单**：在 [`src/config/schoolRegistry.ts`](src/config/schoolRegistry.ts) 注册学校标识、作息时间表预设与门户类型（若本校采用金智 EHall，可直接复用 `portalType: 'wisedu'`）。
2. **编写纯函数数据解析器**：参考 [`src/services/nwpuParsers.ts`](src/services/nwpuParsers.ts) / [`src/services/buctParsers.ts`](src/services/buctParsers.ts) / [`src/services/wiseduParsers.ts`](src/services/wiseduParsers.ts) 编写作息节次、周次、课表与成绩解析函数，并在 `tests/` 下补充 Node 单元测试（可配合 `vm` 沙箱验证采集脚本）。
3. **实现原生直连插件与页面**：参考 `NwpuPortalPlugin.java` / `BuctPortalPlugin.java` / `WiseduPortalPlugin.java` 实现登录会话与数据同步桥接，在 [`MainActivity.java`](android/app/src/main/java/com/zhixiaoyuan/stage3/MainActivity.java) 注册即可复用全部液态玻璃、桌面小组件与空间视图。

想直接发起本校适配讨论或提交需求？请查阅 [贡献指南 (CONTRIBUTING.md)](CONTRIBUTING.md) 或使用 [新高校适配申请模板](https://github.com/moming-Q/UniX-Campus/issues/new?template=school_adapter.yml)。

## 快速开始与构建

技术栈：`React 19` · `TypeScript 5` · `Vite 8` · `Tailwind CSS 3` · `Motion 14` · `WebGL GLSL` · `Capacitor 8 Android`（含 **84 项单元测试与 VM 沙箱回归**及 **22 项移动端 Playwright E2E 回归**，详见 [CHANGELOG.md](CHANGELOG.md)）。

### 本地 Web 开发

```bash
# Node.js >= 20
npm install
npm run dev      # 启动开发预览 http://127.0.0.1:4173
npm test         # 运行 84 项单元测试与 VM 沙箱回归
npm run build    # 构建生产包
```

### Android APK 构建

预先配置 Android SDK 与 JDK 17+，在 `android/local.properties` 指定 `sdk.dir`：

```powershell
# 通用多校正式版 (com.zhixiaoyuan.stage3 — 推荐，支持运行时切换全部高校)
Remove-Item Env:VITE_SCHOOL_EDITION -ErrorAction SilentlyContinue
npm run build; npx cap sync android
cd android; .\gradlew.bat :app:assembleDebug

# 可选：北化独立包名版本 (com.zhixiaoyuan.buct，可叠加 -PbuctTest)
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
- **高校非官方声明**：西工大、北化、西电、西交教务直连插件均为独立重写实现，账号会话仅保存在用户本地设备并与官方门户直连通信；本项目并非任何高校官方应用，相关名称与商标归对应高校所有。
