# 更新日志（Changelog）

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
