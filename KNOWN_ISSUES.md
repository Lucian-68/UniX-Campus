# UniX 已知问题与后续优化清单（Collaborator Backlog）

本文档记录 `v1.1.0`（基线提交 `c8b094e`）真机实测与高校同学日常使用反馈出的待修复 Bug 及体验迭代方向，便于协作者认领并拆分为 PR 跟进。

---

## 1. [Bug][NWPU] 翱翔门户同步考试安排始终只显示 2 门，官网实际已有更多新增考试

- **现象**：在西工大翱翔门户页反复点击同步后，「考试安排」列表始终只显示 2 门课程，但直接打开教务网站查看考试安排时已有更多新增考试。
- **怀疑根因与代码定位**：
  1. **时间正则过严导致静默丢弃行**：[NwpuPortalPlugin.java](android/app/src/main/java/com/zhixiaoyuan/stage3/NwpuPortalPlugin.java)（`buildJwxtCollectorScript`，约 L821–835）拉取 `/student/for-std/exam-arrange/info/{sid}` 后，仅解析 `#exams tbody tr`，并强匹配 `(\d{4}-\d{2}-\d{2})\s+(\d{1,2}:\d{2})\s*~\s*(\d{1,2}:\d{2})`；一旦新增考试时间为 `待定`、使用 `-` / `至` 分隔、带秒数或日期格式不同，`if (!tm) return;` 会静默丢弃整条记录。
  2. **多表格 / 学期参数 / 无 `span` 单元格未覆盖**：请求未显式携带当前学期 `semester` 参数，且仅提取 `td:nth-child(2) span`，未兼容其他表格/分页或纯文本 `td` 单元格。
- **建议修复方向**：
  - 借鉴 PR #1（`1555863`）在北化考试同步中的做法（[buctParsers.ts](src/services/buctParsers.ts) + [buct-jw.js](android/app/src/main/assets/buct-jw.js)）：放宽考试时间与待定考场解析、保留 `originalTime`、动态按结束分钟判断 `finished`；
  - 将西工大采集脚本外置到 `android/app/src/main/assets/` 并补充覆盖多格式 HTML 变体的 Node VM 单元测试。

---

## 2. [Bug][NWPU] 翱翔门户原生账号密码 + 官方短信验证码登录后拉取不到课表与教务信息（网页 WebView 登录正常）

- **现象**：使用西工大翱翔门户「App 内原生输入账号密码 + 短信验证码」通道，能正常收到学校官方短信验证码并完成登录认证，但进入后课表、成绩等教务信息显示不出或拉取失败；改用「跳转官方网页（WebView）登录」通道则全部正常。
- **怀疑根因与代码定位**：
  1. **原生登录清空 WebView Cookie 且 `idToken` 跨站换票链路失效**：
     - [NwpuPortalPlugin.java](android/app/src/main/java/com/zhixiaoyuan/stage3/NwpuPortalPlugin.java) `loginVerifySms()`（L237）调用了 `clearWebViewCookiesBlocking()`，本地仅保存 `token.nwpu.edu.cn` 下发的 `idToken`；
     - `syncSchedule()` 请求 `axxt.nwpu.edu.cn/third-api/v1/learn-space/...` 时仅带了 `x-cas-token` 请求头（L1208）；若该接口返回空课表或鉴权不匹配，回退至 `syncJwxtBundle({ preferWebCookie: false })`；
     - `syncJwxtBundle()`（L410–415）与 `authenticatedServiceUrl()`（L1183–1197）拼接 `https://uis.nwpu.edu.cn/cas/login?service=https://jwxt.nwpu.edu.cn/student/home&idToken=...`——但教务 SSO 入口应为 `/student/sso-login`，且新版西工大 UIS 可能要求通过请求头（如 `x-id-token`）或移动端换票接口传递令牌，导致隐藏 WebView 卡在 `uis.nwpu.edu.cn` 直至 30s 超时返回 `needsInteractiveLogin: true`。
  2. **前端假连接状态**：[nwpuPortal.ts](src/services/nwpuPortal.ts)（L520–530、L643）在写入 token 后即置 `connected: true`，采集失败时页面停留在“已连接但无数据”的空壳态，未明确提示或引导补齐教务 WebView 会话。
- **建议修复方向**：
  - 核对 `axxt.nwpu.edu.cn` 课表接口所需认证头（`x-id-token` / `Authorization` / `x-cas-token`）与学期列表响应格式；
  - 修正 `authenticatedServiceUrl()` 对 `jwxt.nwpu.edu.cn/student/sso-login` 的换票方式（或通过 `WebView.loadUrl(url, headers)` 注入令牌头），使原生通道可真实建立教务与一卡通有效 Cookie；
  - 当原生通道仍触发 `needsInteractiveLogin` 时，在 UI 层给出明确一键补登录入口，避免静默空页。

---

## 3. [Enhancement] 优化课表左右滑动切周的过渡动画与跟手连续性

- **现象**：课表时间轨与周网格双视图已支持左右滑动切周（[MeridianTimelinePage.tsx](src/pages/MeridianTimelinePage.tsx) L305–395 & L498–517），但真机滑动时的视觉过渡动效仍不够自然。
- **当前实现局限**：
  - 仅对单个 `timetable-week-swipe-stage` 容器做最大 `±110px` 阻尼偏移，松手切周时直接替换 `weekOffset` 并执行 `weekSwipeX.set(±28) -> animate(0)` 跳切回弹；
  - 缺乏上一周 / 当前周 / 下一周并排连续滑动的视口切换感，松手瞬间存在轻微闪跳。
- **建议优化方向**：
  - 改为三槽位虚拟横向 Pager（或轻量化前后周预览层 + 方向感知滑入滑出），让拖拽位移与松手速度（`vx`）无缝衔接到目标周；
  - 保留 `setPointerCapture` 与垂直滚动锁，兼顾 120Hz 流畅度与课程卡片防误触。

---

## 4. [Design] 去除界面“AI 生成感”，向克制耐看的原生工具审美迭代

- **用户反馈**：北化等同学在真实日常使用中反馈**功能本身反响很不错**，但界面视觉仍偏向“AI 生成面板感”。
- **主要“AI 味”来源**：
  1. **霓虹渐变与发光边框过多**：多处同时出现青色/翡翠绿/琥珀色发光边框、流光背景（[AmbientAurora.tsx](src/components/AmbientAurora.tsx)）与发光状态点，削弱了课表和学术信息主体的聚焦度；
  2. **卡片与微胶囊嵌套过密**：部分卡片仍存在多余半透明描边与装饰性 Pill，信息密度与留白不够克制；
  3. **排版阶梯偏向展示而非日常工具**：对比 Apple Calendar / Things / Craft / FlClash 等成熟原生工具，色彩与层级仍显浮夸。
- **建议迭代方向**：
  - **收束色彩与背景**：深色回归沉稳中性炭黑/暖灰、浅色回归干净纸白与低饱和灰阶，主题色仅用于核心 CTA 与当前活跃态，大幅弱化或移除非必要光晕；
  - **以排版替代“卡片套卡片”**：减少多余边框与装饰微标签，用字号、字重、对齐和留白建立高级感；
  - **保留高辨识度物理交互**：继续保留并打磨广受好评的底部液态玻璃水滴折射与原生线性马达微振手感。
