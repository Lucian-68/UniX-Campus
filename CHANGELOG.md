# 更新日志（Changelog）

## [v1.1.0] - 2026-12-23

### 单一通用多校架构与金智 EHall 引擎（西电 / 西交）
- **运行时高校切换中心（`schoolRegistry.ts`）**：统一打包为单一通用 APK（`com.zhixiaoyuan.stage3`，`16.87 MB`），支持首次启动引导、校园页顶部芯片与个人中心实时切换 **西北工业大学 / 北京化工大学 / 西安电子科技大学 / 西安交通大学 / 通用高校模式**，底栏图标与 WebGL 液态玻璃折射纹理自动重烘培。
- **双校冬夏作息自适应**：内置西电 11 节冬夏双作息与西交 50 分钟 11 节冬夏双作息，自动按月份切换并支持手动切换。
- **洁净室金智 Wisedu EHall 原生采集引擎（`WiseduPortalPlugin.java` + `assets/wisedu-ehall.js`）**：借鉴 PR #1 合并的北化同步范式，实现外置 JS 采集器 + Node `vm` 沙箱测试（免疫老页面污染 `Array.prototype`）、Live WebView 复用保留 `sessionStorage`、过期会话与 5xx 故障严格隔离、隐私脱敏结构诊断导出、源作用域增量合并（保留手动添加课程与单次考试）及严格考试时间规范化解析。
- **融合 PR #1（`ab5cb62`）北化教务深度修复**：保留并接入 `assets/buct-jw.js`、`pendingJw` Live WebView 复用、`sessionGeneration/syncSerial` 并发代际防护、`mergeBuctCourses` 与 `-PbuctTest` 独立测试包选项。

### 前端瘦身、120Hz 触控手感与 Android 桌面小组件
- **首屏拆包提速**：配置 Vite 分块与页面/弹窗按需懒加载，核心入口 JS 从 `1,014 KB` 压降至 `366.6 KB`（gzip `115.88 KB`），并清理全部二级弹窗与阅读器中的冗余英文装饰微字。
- **全局 120Hz 手势统一**：新增课表双视图方向锁死左右滑切周（含首末周边缘橡皮筋回弹与过阈微振）、`useSheetSwipeDismiss` 弹层跟手下拉阻尼关闭、校园页下拉弹性刷新，以及 `SwipeDeck3D` 高速甩卡防掉帧调优。
- **Android 原生 4×2 桌面课表小组件（`UniXTimetableWidgetProvider`）**：深浅自适应磨砂卡片，离线实时计算本周课程、当前/下节课倒计时与教室，点击直达 `#/timeline`。

### 后端协同能力（`auth-service/server.py`）
- 新增工作区云端快照同步（`GET/PUT /api/v1/workspace`，乐观锁 `revision` + `409` 三选一冲突解决与 `ETag 304`）、动态学校配置热更接口（`GET /api/v1/schools/registry` + `schools_registry.json`）、账号 `schoolId` 持久化、按 `(IP, email)` 登录防爆破限流与完整 `unittest` 集成测试。

## [v1.0.0] - 2026-12-19

### 光学与交互引擎
- **实时双通道 WebGL 液态玻璃（`liquidGlassDropletWebGL.ts`）**：遵循 GNU GPL-3.0 协议适配 `prism_ui/shaders/liquid_glass.frag`，仅覆盖单颗悬浮水滴（~25k px，GPU 耗时 `< 0.2ms`），实时折射底栏与分段切换器上下边框形成连续 5 波段光谱虹彩，配 8-tap Vogel 渐变边缘模糊与双 GPU 反向剪裁窗实现 0% 图标重叠。
- **解析二阶弹簧与果冻形变（`prismSpring.ts`）**：统一驱动滑块移动、抬起膨胀、果冻拉伸与过拉橡皮筋回弹，极速 12 连点压测 `p95 = 10.1ms`、零闪黑、零布局跳动。
- **原生硬件 X 轴线性马达微振（`UniXHapticsPlugin.java`）**：通过 Capacitor `registerPlugin('UniXHaptics')` 绑定原生插件，直驱 Android `Vibrator`（`USAGE_TOUCH` + `PRIMITIVE_TICK` / `EFFECT_TICK`）；移除按下首振与抬手二振，仅在滑过相邻选块边界或点击切换至新标签时触发单次干脆微振。
- **Apple HIG 全站微字去噪**：剔除顶栏英文装饰标签与冗余小字，优化深浅双色模式留白层次。

### 双校独立 Android 版本对比
- **西工大翱翔版（`UniX-NWPU-Aoxiang.apk` · `com.zhixiaoyuan.stage3` · 16.79 MB）**：直连西北工业大学翱翔门户与教务系统，支持长安/友谊双校区作息自动映射、课表同步、官方 GPA / 加权均分、宿舍电费、校园网费与考务倒计时。
- **北化专属版（`UniX-BUCT-Beihua.apk` · `com.zhixiaoyuan.buct` · 16.79 MB）**：直连北京化工大学正方教务（支持校园网直连 / WebVPN 切换）与北化在线 MEOL，支持 GBK 编码自适配提取待交作业 DDL 并一键推入审阅台。

### 开源合规与质量保障
- 正式采用 **GNU GPL-3.0** 协议开源，补齐根目录 `NOTICE`、全仓 SPDX 版权头、应用内版权声明卡与展示图防盗水印。
- 清理 6 MB 未使用的遗留字体资源，仅打包 SIL OFL 1.1 开源字体，双校 APK 均通过 `apksigner v2` 校验、58 项单元测试与 108 项 4 层 Playwright E2E 回归。
