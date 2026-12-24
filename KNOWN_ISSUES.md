# UniX 已知问题与后续优化清单（Collaborator Backlog）

本文档记录 `v1.1.0`（基线提交 `c8b094e`）真机实测与高校同学日常使用反馈出的待修复 Bug 及体验迭代方向，便于协作者认领并拆分为 PR 跟进。

---

## 1. [已修复] [Bug][NWPU] 翱翔门户同步考试安排始终只显示 2 门，官网实际已有更多新增考试

- **修复状态**：已修复并验证（v1.1.0，`29f399f` / `6514d27`）
- **根因与修复内容**：
  - 将西工大教务采集脚本外置为 [nwpu-jwxt.js](android/app/src/main/assets/nwpu-jwxt.js) 并补充 Node VM 沙箱单测；
  - 新增 `examFetchOk` 标记、多源合并抓取（默认页 + 显式当前学期 `?semester=` + `/student/for-std/exam-arrange` 兜底）及嵌入式 JSON / 多表格 / 卡片解析；
  - 放宽时间解析（兼容 `~`/`-`/`至`/全角冒号/秒/待定未排期）并在 [nwpuParsers.ts](src/services/nwpuParsers.ts) 新增 `parseNwpuExamsRows` 去重排序与非法日期拒判，[nwpuPortal.ts](src/services/nwpuPortal.ts) 仅在采集成功时更新考试列表，避免清空缓存。

---

## 2. [已修复] [Bug][NWPU] 翱翔门户原生账号密码 + 官方短信验证码登录后拉取不到课表与教务信息（网页 WebView 登录正常）

- **修复状态**：已修复并验证（v1.1.0，`29f399f` / `6514d27`）
- **根因与修复内容**：
  - [NwpuPortalPlugin.java](android/app/src/main/java/com/zhixiaoyuan/stage3/NwpuPortalPlugin.java) `requestJson()` 同时携带 `x-id-token` / `x-cas-token`（并对 `axxt` 附加 `Authorization: Bearer`），移除 `syncSchedule()` 内误删 30 天令牌的 `clearToken(prefs)` 调用；
  - `syncJwxtBundle()` 改走官方 `/student/sso-login` 入口，隐藏 WebView 首跳携带 `x-id-token` / `X-Id-Token` / `x-cas-token` 头并在检测到 UIS 密码框时 3.5s 快速回退提示；补齐 `handleOnDestroy()` 资源回收与弹窗返回键历史回退；
  - [nwpuPortal.ts](src/services/nwpuPortal.ts) 补充 `nwpuSessionGeneration` / `nwpuSyncSerial` 并发保护与写入前重读最新快照；[useAuraStore.tsx](src/state/useAuraStore.tsx) 新增 `applyNwpuSchedule`（`mergeScopedCourses` 保留手动加课与考试项）。

---

## 3. [已修复] [Enhancement] 优化课表左右滑动切周的过渡动画与跟手连续性

- **修复状态**：已修复并验证（v1.1.0，`29f399f` / `6514d27`）
- **优化内容**：
  - [MeridianTimelinePage.tsx](src/pages/MeridianTimelinePage.tsx) 升级为带 `setPointerCapture` 的连续动量翻页：1:1 跟手阻尼 + `useTransform` 缩放视差 + 左右相邻周悬浮预览提示，松手后按滑动速度滑出并从对侧弹性滑入；
  - 同步升级底部 [BottomDock.tsx](src/components/BottomDock.tsx) 与 [PrismSegmentedControl.tsx](src/components/PrismSegmentedControl.tsx) 流畅度：[liquidGlassDropletWebGL.ts](src/services/liquidGlassDropletWebGL.ts) 改为 2 的幂次 Mipmap 三线性硬件 LOD 雾化（片段采样从 90 taps/px 降至 10 taps/px，GPU 提速约 9×）、收紧 `PRISM_SPRINGS.follow`、`touch-none` 消除 WebView 缓冲延迟、`getCoalescedEvents()` 采样与跳过不可见 DOM 写入。

---

## 4. [已修复] [Bug] 考试与一次性事件“入课表”后铺满 `1-20 周` 及浅色版权卡发黑

- **修复状态**：已修复并验证（v1.1.0，`29f399f` / `6514d27`）
- **修复内容**：
  - 新增 [singleEventSchedule.ts](src/utils/singleEventSchedule.ts) 与 `useAuraStore.tsx` 的 `upsertExamCourse` / `healLegacyExamCourses`，考试与一次性事件严格落到对应单周当天，并自动治愈旧版残留与云端复活的 `1-20 周` 副本；
  - 补齐 `index.css` 浅色 `.bg-surface/*` 覆盖并更新 [ProfileSheet.tsx](src/components/ProfileSheet.tsx) 版权卡至 `v1.1.0`；
  - `versionCode` 升至 `35`，`MainActivity.java` 在覆盖升级时自动清理旧 WebView 静态资源缓存（保留 `localStorage` 与会话）。

---

## 5. [待设计] [Design] 去除界面“AI 生成感”，向克制耐看的原生工具审美迭代

- **用户反馈**：北化等同学在真实日常使用中反馈**功能本身反响很不错**，但界面视觉仍偏向“AI 生成面板感”。
- **主要“AI 味”来源**：
  1. **霓虹渐变与发光边框过多**：多处同时出现青色/翡翠绿/琥珀色发光边框、流光背景（[AmbientAurora.tsx](src/components/AmbientAurora.tsx)）与发光状态点，削弱了课表和学术信息主体的聚焦度；
  2. **卡片与微胶囊嵌套过密**：部分卡片仍存在多余半透明描边与装饰性 Pill，信息密度与留白不够克制；
  3. **排版阶梯偏向展示而非日常工具**：对比 Apple Calendar / Things / Craft / FlClash 等成熟原生工具，色彩与层级仍显浮夸。
- **建议迭代方向**：
  - **收束色彩与背景**：深色回归沉稳中性炭黑/暖灰、浅色回归干净纸白与低饱和灰阶，主题色仅用于核心 CTA 与当前活跃态，大幅弱化或移除非必要光晕；
  - **以排版替代“卡片套卡片”**：减少多余边框与装饰微标签，用字号、字重、对齐和留白建立高级感；
  - **保留高辨识度物理交互**：继续保留并打磨广受好评的底部液态玻璃水滴折射与原生线性马达微振手感。
