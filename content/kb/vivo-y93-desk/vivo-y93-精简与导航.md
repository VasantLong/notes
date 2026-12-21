---
publish: true
title: vivo Y93 精简内置应用与导航手势排障
description: vivo Y93 精简内置应用与导航手势排障记录
date: 2026-12-17
tags:
  - kb
  - vivo-y93-desk
  - 硬件
  - android
---

# vivo Y93 精简内置应用与导航手势排障

设备与 ADB 基础见 [vivo Y93（V1818A）设备配置与 ADB 接入](vivo-y93-设备与adb接入.md)。

## 导航手势（保持原习惯）

- 设置：`navigation_gesture_on=1`、`system_navigation_keys_enabled=0`、`user_rotation=1`（横屏）；`connect.sh` 仍保留 `policy_control immersive.full=mark.via`。
- 横屏 rotation=1 时**物理底边 = 逻辑右边缘**（1520×720 逻辑坐标）：右边缘 `y≈600` 上滑=快捷中心（控制中心），`y≈360` 上滑=Home，`y≈360` 慢长滑（~1500ms）=后台多任务，`y≈80` 上滑=返回。竖屏时底边 左/中/右 = 控制中心/主页/返回。
- 回归自检脚本：`~/.local/share/y93-debloat/check_gestures.sh`（覆盖 control_center、recents、home、back 四项，全部 PASS 才继续）。

## 关键故障：UpSlide 与 DEAD 绑定

- `com.vivo.upslide`（`/system/priv-app/UpSlide/UpSlide.apk`）管导航手势、控制中心与 RecentsActivity，**不可删**。
- 重装/恢复 UpSlide 后，SystemUI/桌面到 `UpSlideService` 的连接可能变成 `CR DEAD`（`dumpsys activity services com.vivo.upslide | grep ConnectionRecord`），此时手势/控制中心/后台失灵。处理：`adb shell am crash com.android.systemui` 让 SystemUI 重启重绑（桌面用 `am force-stop com.bbk.launcher2` 后按 Home 重起）；或重启手机。
- 失效症状曾包括：3 键 Home 不出后台、左键不出控制中心；Via 自身全屏叠加系统栏隐身。

## Via 全屏

- Via 菜单 → 工具箱 → 全屏（资源 `ic_menu_fullscreen`）。全屏模式下系统栏隐藏、工具栏约 10 秒后自动隐藏（顶部下滑可临时拉出）。
- `adb shell pm clear mark.via` 会清掉 Via 全屏设置（需重同意协议并重新点 工具箱→全屏）；`connect.sh --relaunch` 会重推副屏页面文件。

## 最终精简（回滚后分三批）

- 第一轮 71 包全卸暴露问题后全量回滚；`com.redteamobile.virtual.softsim` 与 `com.baidu.input` 是 data 应用，`cmd package install-existing` 无法恢复。
- 最终卸载 66 包（每批后 `check_gestures.sh` 全 PASS）：
  - batch1 媒体/内容/生活可见应用 36 个（`com.vivo.game`、`com.vivo.weather`、`com.vivo.email`、`com.vivo.wallet`、`com.bbk.theme` 等）
  - batch2 工具/商店/浏览器 16 个（`com.android.bbkmusic`、`com.android.BBKClock`、`com.android.browser`、`com.bbk.appstore`、`com.iqoo.secure` 等）
  - batch3 常驻后台 vivo 服务 14 个（`com.vivo.space`、`com.vivo.aiengine`、`com.vivo.assistant`、`com.bbk.account`、`com.vivo.pushservice`、`com.vivo.globalsearch` 等）
- 保留：`com.vivo.upslide`、`com.vivo.smartshot`（超级截屏）、`com.vivo.sos`、Google 套件、`com.vivo.gallery`、`com.android.notes`、`com.sohu.inputmethod.sogou.vivo`（默认输入法）。
- 清单与恢复：`~/.local/share/y93-debloat/{batch1,batch2,batch3,final_removed}.txt`；`restore.sh` 现读 `final_removed.txt`（`cmd package install-existing --user 0 <pkg>`）。
- 测试注意：临时 `systemctl --user stop vivo-y93-connect.timer` 可避免 23:00–07:00 睡觉时段熄屏（测完要 `start` 恢复）。

## 相关

- [vivo Y93（V1818A）设备配置与 ADB 接入](vivo-y93-设备与adb接入.md)
- [vivo Y93 解锁与 root 路线（外部方案）](vivo-y93-解锁root路线.md)
