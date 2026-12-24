# 贡献指南（Contributing to UniX）

欢迎任何高校同学与开发者参与 **UniX** 的共建——无论是修复 Bug、打磨液态玻璃与动效细节，还是为你的学校适配教务直连插件。

---

## 1. 本地开发与验证

需要 **Node.js >= 20**（构建 Android APK 另需 JDK 17+ 与 Android SDK）：

```bash
npm install
npm run dev      # 本地预览 http://127.0.0.1:4173
npm test         # 运行全部单元测试（必须 100% 通过）
npm run build    # TypeScript 类型检查 + Vite 生产构建
```

---

## 2. 为新高校适配教务直连（推荐贡献方式）

UniX 将学校适配层与通用空间 UI 彻底解耦，接入一所新学校通常只需 3 个模块：

1. **声明学校元数据清单**
   - 在 `src/config/schoolRegistry.ts` 中添加学校元数据、作息时间表预设与门户类型（若学校采用金智 EHall，可直接复用 `portalType: 'wisedu'`）。
   - 若需独立包名构建变体，可同步在 `src/config/schoolEdition.ts` 与 `android/app/build.gradle` 中配置独立 `applicationId` 与 `appLabel`。
2. **纯函数解析与单元测试**
   - 参考 `src/services/nwpuParsers.ts`（翱翔 / 树维教务）、`src/services/buctParsers.ts`（正方教务 + 北化在线 MEOL）或 `src/services/wiseduParsers.ts`（金智 EHall），将作息节次、周次表达、课表、成绩与考务解析为纯 TypeScript 函数。
   - 在 `tests/` 目录补充单元测试（使用脱敏的模拟数据，**切勿提交任何真实学号、姓名、宿舍号、Cookie 或密码**）。
3. **原生直连插件与页面**
   - 参考 `NwpuPortalPlugin.java` / `BuctPortalPlugin.java` / `WiseduPortalPlugin.java`（及对应 `android/app/src/main/assets/*.js` 采集脚本）实现仅在本地设备与官方门户间直连通信的 Capacitor 插件，并在 `MainActivity.java` 中注册。
   - 若学校使用常见教务系统（正方、强智、树维、金智等），欢迎在 Issue 中直接说明系统类型，方便复用已有解析器。

---

## 3. 提交规范与版权合规

- **Commit 信息**：推荐使用 Conventional Commits（如 `feat(campus): ...`、`fix(haptics): ...`、`docs: ...`）。
- **开源协议**：本项目采用 **GNU GPL-3.0** 协议开源。提交 PR 即表示你同意你的贡献按 GNU GPL-3.0 协议发布；如引入第三方代码或字体，必须确保与 GPL-3.0 兼容并在 [`NOTICE`](NOTICE) 中如实注明来源与协议，**禁止引入未开源授权或闭源专有字体/代码**。
- **隐私红线**：PR 与测试用例中严禁包含真实个人学号、密码、API Key、教务 Cookie 或真实截图中的个人敏感信息。
