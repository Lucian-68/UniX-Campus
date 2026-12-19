# UniX 本地通知验证记录

## 构建证据

- `npm run build`：通过，TypeScript 与 Vite production build 均成功。
- `npx cap sync android`：通过，检测到 `@capacitor/local-notifications@8.3.1`。
- `GRADLE_USER_HOME=D:\\unix-gradle-home .\\gradlew.bat assembleDebug --no-daemon --console=plain`：通过。
- APK：`android/app/build/outputs/apk/debug/app-debug.apk`。
- 交付副本：`UniX-v0.1.0-debug.apk`。
- 包名：`com.zhixiaoyuan.stage3`。
- 版本：`versionName 0.1.0`，`versionCode 26`。
- SHA-256：`160DEE893BADD661FB8D97FE5A6DD541905EEA7EA901F36B7CE12DCBE55115F1`。

## 静态检查

- 合并 Manifest 包含 `POST_NOTIFICATIONS`、`RECEIVE_BOOT_COMPLETED`、`WAKE_LOCK` 以及 Local Notifications 的发布、清除、重启恢复组件。
- APK 使用现有 U 形 UniX 标志作为通知小图标资源。
- 通知频道为 `UniX 课程` 与 `UniX 待处理事项`，高重要性、无声音、无震动、无提示灯。
- 调度使用 `isExactNotification: false`，不会主动申请精确闹钟权限。
- 工作区以登录用户 id 分区保存，未修改认证服务或云函数项目。

## 设备验证边界

本次环境完成了编译、同步、Manifest、资源和 APK 元数据验证；没有连接 Android 真机或模拟器，因此顶部横幅、系统设置权限页和设备重启后的实际呈现仍需在目标 Android 设备上做一次手工验收。Android 系统可能保留用户对通知频道声音、震动和重要性的后续修改。
