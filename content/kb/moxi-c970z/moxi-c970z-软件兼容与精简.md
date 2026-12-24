---
publish: true
title: MOXI C970Z 软件兼容与精简
description: MOXI C970Z 精简清单、兼容手写软件与电磁笔测试
date: 2026-12-22
tags:
  - kb
  - moxi-c970z
  - 硬件
  - 墨水屏
---

# MOXI C970Z 软件兼容与精简

设备本身见 [MOXI C970Z 墨水屏设备](moxi-c970z-墨水屏设备.md)。设备为 Android 4.0.4/API 15、单核 i.MX 6SoloLite；精简通过临时 root（见 [MOXI C970Z 临时 root 与刷机边界](moxi-c970z-临时root与刷机边界.md)）执行，重启后 root 失效但禁用状态保留。

## 精简清单（2026-12-20）

- 用 root 执行 `pm disable` 禁用 16 个包（状态写入 `/data`，可逆：`pm enable <pkg>`；`pm list packages -d` 可查）：
  - 测试/Ota：`com.onyx.android.production.test`、`com.onyx.test`、`com.onyx.android.onyxotaservice`
  - 系统冗余：`com.android.exchange`、`com.android.music`、`com.android.musicfx`、`com.android.gallery`、`com.android.soundrecorder`、`com.android.providers.calendar`、`com.android.providers.drm`、`com.android.vpndialogs`、`com.android.backupconfirm`、`com.android.sharedstoragebackup`、`com.android.htmlviewer`、`com.android.quicksearchbox`、`com.google.android.location`
- 必须保留：启动器 `com.cy.chineseonline`（`/system/app/ca_launcher.apk`，`.activity.WelcomeActivity`；系统无 Launcher2）；`com.onyx`（`/system/app/ContentBrowser-release.apk`，Onyx 阅读器）、`com.onyx.android.data`、`com.onyx.android.tscalibration`。
- 主机脚本：独立仓 `https://github.com/VasantLong/moxi-c970z/blob/main/device/debloat.sh`（`adb push` 到 `/data/local/tmp/debloat.sh` 后经 `https://github.com/VasantLong/moxi-c970z/blob/main/scripts/root-exec.sh` 执行）。

## 手写软件兼容性

- **Handrite 1.70 可用**：包名 `my.handrite`，Uptodown app id 177353 / file id 1234527075，APK 1.1MB，md5 `cf273c7cfe9f59fc72098de9bf47e7e3`。安装后 `monkey -p my.handrite -c android.intent.category.LAUNCHER 1` 启动 `.notebookindex.NotebookIndex`，进程稳定；中文界面，默认目录 `/mnt/sdcard/handrite`。APK 不入仓，原文件留在 `~/tmp/pi-sync/moxi/apk/Handrite-1.70.apk`。
- **FiiNote 12.9.0 (build 29) 不可用**：Aptoide 版 4.8MB，md5 `40c28b9670db794378c080bdd9a4960e`，Aptoide 元数据标 minSdk 8 但实际含现代 AndroidX；启动崩溃：`java.lang.VerifyError: a/a`，dalvik `VFY: rejecting opcode 0x6e` / `rejected La/a;.c (...JobInfoSchedulerService;)`。已卸载。
- 其他候选（未实测）：LectureNotes、老版本 Squid/INKredible、Onyx 老版 Neo Reader/Scribble；旧 Android 对高 targetSdk/AndroidX APK 兼容性差，优先 2013–2015 年版本。

## 操作与电磁笔测试

- Android 4.0.4 的 `input` 命令只有 `text`/`keyevent`，无 `tap`；关闭弹窗用 `input keyevent 4`，坐标点击需 `sendevent` 或实体触摸。
- 设备有 `getevent`；电磁笔节点 `/dev/input/event2`（`hanvon_tp`，`ABS_PRESSURE` 0–1023），电容触摸为 `/dev/input/event1`（`fts_ts`）。
- 2026-12-20 状态：已用 root `sendevent` 向 `/dev/input/event2` 注入压感笔迹并成功在 Handrite 中产生笔迹（落入顶部文本流）；已注入 key 221/222 验证 Handrite 不响应。实际笔尾/侧键事件尚未抓包，用户按键时可用 `getevent -lt /dev/input/event2` 复核。
- 下载记录：Uptodown 下载需浏览器过 Cloudflare Turnstile 后点 `#detail-download-button`；Chrome 中文 locale 文件落到 `~/下载/handrite-1-70.apk`。

## Handrite 书写模型与原厂手写组件

- **Handrite 是文本流手写编辑器，不是自由画布**：单次点按为定位光标，连续两下才画点；停止书写后自动插入当前文本光标处。实测用 root 向 `/dev/input/event2` 注入笔迹（落点在页面下半部），笔迹被插入顶部文本行光标位置；因此虽可在页面任意空白处下笔输入，但笔迹不按屏幕绝对坐标留白布局，不适合自由排版/批注。
- **电磁笔侧键/笔尾键**：`hanvon_tp` 暴露 Linux key 221 `SCRIBBLER`、222 `ERASER`；`/system/framework/framework.odex` 包含 Onyx 自定义 `KEYCODE_SCRIBBLER` / `KEYCODE_ERASER`。注入这两个键进 Handrite 无任何 UI 变化（截图对比仅时钟变化）；`ca_launcher` dex 引用 `KEYCODE_ERASER` / `KEYCODE_PEN` / `SCRIBBLE_ERASER`，按键应只在原厂阅读/手写组件生效，Handrite 不处理。
- **“随手写”核对**：`ContentBrowser-release.apk`、`ca_launcher-full.apk`、`OnyxData-release.apk`、`OnyxBootPicSetup-release.apk`、`Handrite-1.70.apk` 的 resources/dex/manifest（UTF-8 与 UTF-16）均无“随手写”字符串；原厂只有 `com.onyx` 内 `手写备忘`（`NotesActivity`，非导出；root 用 `am start -n com.onyx/com.onyx.content.browser.activity.NotesActivity` 可启动，标题「笔记」，空列表）及 launcher 的 `手写`/`摘记`/`读书笔记` 入口；`ScribbleActivity` 类存在但不在 manifest。用户看到的“随手写”应是这类内置入口。

## 设备端 busybox 与 moxi-adb（2026-12-22）

- `https://github.com/VasantLong/moxi-c970z/blob/main/scripts/fetch-tools.sh` 另下载静态 ARM32 busybox 到 `tools/busybox-armv7l`（`BUSYBOX_URL` 可覆盖，校验 ELF32 ARM）；`https://github.com/VasantLong/moxi-c970z/blob/main/scripts/moxi-adb.sh` 统一带 `-s`/超时：`install-busybox` 推送 `/data/local/tmp/busybox` 并验证、`bsh '<cmd>'` 走 busybox sh、`getprop [regex]` 主机侧过滤、其余透传 adb。`device/*.sh` 仍禁用设备缺失 applet（grep/head/tail/cp/strings/uiautomator，单测扫描）。
- 状态：主机侧与假 adb 契约测试通过；真机推送/运行验证待 MOXI 开机。applet 用 `/data/local/tmp/busybox <applet>` 显式调用（不依赖 standalone shell）。

## 相关

- [MOXI C970Z 墨水屏设备配置与接入](moxi-c970z-墨水屏设备.md)
- [MOXI C970Z 原厂手写补丁工程](moxi-c970z-手写补丁工程.md) — 补丁组件、构建/验证环境与笔尾自动橡皮
