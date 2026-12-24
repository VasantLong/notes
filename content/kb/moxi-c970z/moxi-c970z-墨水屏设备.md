---
publish: true
title: MOXI C970Z 墨水屏设备配置与接入
description: MOXI C970Z 墨水屏配置、ADB、电磁笔与存储
date: 2026-12-20
tags:
  - kb
  - moxi-c970z
  - 硬件
  - 墨水屏
---

# MOXI C970Z 墨水屏设备配置与接入

MOXI C970Z（品牌 `ChineseAll`，Onyx 系底层组件）是一台 Android 4.0.4 墨水屏阅读器：Freescale i.MX 6SoloLite / 1GB RAM / 825×1200 屏，硬件带汉王电磁笔数字化层（`hanvon_tp`）。可通过 USB ADB（序列号 `<usb-serial>`）或 Wi-Fi ADB（`192.0.2.83:5555`）接入 minihub；USB 切入后易掉线（`<usb-serial> offline`），实际长操作走无线。已获临时 root、精简系统并安装 Handrite 1.70；电磁笔已识别，原厂内置笔记组件。

## 设备配置

| 项目        | 值                                                                                                             |
| ----------- | -------------------------------------------------------------------------------------------------------------- |
| 型号 / 品牌 | MOXI C970Z / ChineseAll（`ro.product.display=eink`）                                                           |
| 系统        | Android 4.0.4（API 15），构建 C970Z.2017-10-11（2017-10-11）                                                   |
| 内核        | Linux 3.0.35（GCC 4.4.3）                                                                                      |
| SoC         | Freescale i.MX 6SoloLite EVK Board，ARMv7 rev10（Cortex-A9 系）                                                |
| 内存 / 存储 | RAM 约 1GB（999092 kB）；/system 961M，/data 1007M，/cache 495M，/mnt/hidden 10G（约 7G 已用），/mnt/sdcard 1G |
| 屏幕        | 825×1200 墨水屏，app 825×1152，竖屏                                                                            |
| 触摸 / 笔   | 电容触摸 `fts_ts`；电磁笔 `hanvon_tp`                                                                          |
| 网络        | Wi-Fi `wlan0` 192.0.2.83/24，MAC aa:bb:cc:dd:ee:ff                                                             |
| 电池        | 锂电池，AC 供电，2026-12-20 时 98%（4183 mV）                                                                  |
| 序列号      | Android serial `<serial>`；USB 描述符序列号 `<usb-serial>`                                                     |

## USB 与 ADB 接入

- USB VID:PID `18d1:0d02`，配置两个接口：Mass Storage（SCSI Bulk-Only，2 个 LUN 均 `Media removed` / 0 字节，Linux File-CD Gadget）与 ADB（`ff/42/01`）。
- **USB ADB offline 根因**：`service.adb.tcp.port=5555` 使 adbd 走 TCP，USB ADB 端点不消费主机数据（CNXN 写超时）；`sys.usb.config=mass_storage,adb`、`init.svc.adbd=running` 仍正常。
- 恢复 USB ADB：`adb -s 192.0.2.83:5555 usb`（清 TCP 端口并重启 adbd），或重启设备（`persist.adb.tcp.port` 为空）。
- 2026-12-20 实测：`adb usb` 后 USB 端点短暂在线即 `offline`；无线 `192.0.2.83:5555` 自动重连为 `device`，实际操作用 `-s 192.0.2.83:5555`。设备 shell 极简（无 `head`/`uname`/`grep`，用 `cat` + 主机侧过滤）。
- 网络 adbd 是运行时属性，重启失效；连接前先扫描 `192.0.2.0/24` 的 5555 端口可自动发现设备。
- 调试：USB 适合 logcat/传文件（不依赖 Wi-Fi/DHCP），但本机 Wi-Fi ADB 拉 12MB APK 超 60s；无线适合脱离线缆。二者互斥：`adb usb` 切 USB，USB 在线时 `adb tcpip 5555` 切回无线。

## 电磁笔与书写软件

- 硬件支持电磁笔：`/proc/bus/input/devices` 的 `hanvon_tp`（Bus 0013）暴露 `BTN_TOOL_PEN`、`BTN_TOOL_RUBBER`、`BTN_TOUCH`，`ABS_X` 0–1200、`ABS_Y` 0–825、`ABS_PRESSURE` 0–1023；`hanvon_tp.kl` 定义 `SCRIBBLER`(221) / `ERASER`(222) 键。配合电容触摸 `fts_ts`，属于汉王无源电磁笔方案（含压感，笔/橡皮由事件区分）。
- 实测验证：`adb -s 192.0.2.83:5555 shell getevent -lp /dev/input/event2` 看能力；`getevent -lt /dev/input/event2` 落笔时应出现 `ABS_PRESSURE` 变化。
- 预装只有阅读/书城壳 `com.cy.chineseonline` 与 Onyx 组件（ContentBrowser、OnyxData、OtaService、TsCalibration、ProductionTest），**无独立手写 App**；但 `com.onyx` 内置 `手写备忘`/非导出 `NotesActivity`（root 可启动「笔记」列表），详见软件兼容词条。
- 已实测：Handrite 1.70（`my.handrite`，Uptodown，1.1MB）可安装并稳定启动；FiiNote 12.9.0 (build 29) 启动即崩（`VerifyError`，AndroidX 不兼容），已卸载。详情、精简清单与测试记录见 [MOXI C970Z 软件兼容与精简](moxi-c970z-软件兼容与精简.md)。

## 原厂手写组件

- 书香中国阅读器（`SmartReader`）菜单已通过补丁 APK 启用「摘记 / 读书笔记 / 手写 / 橡皮」并修复橡皮擦；补丁组件、构建验证与使用方式见 [MOXI C970Z 原厂手写补丁工程](moxi-c970z-手写补丁工程.md)。补丁、构建与设备脚本独立成仓：`VasantLong/moxi-c970z`（`https://github.com/VasantLong/moxi-c970z`）。

## 存储与数据

- 分区（16GB eMMC `mmcblk0`）：用户可见 `/mnt/sdcard` 为 p4（1.1GB vfat，已用约 16M）；`/mnt/hidden` 为 p10（11.5GB ext4，已用约 7G）；`/system` p5（961M）、`/data` p7（1007M，已用 37M）、`/cache` p6（495M）。外置卡槽 `/mnt/extsd` 当前无卡；`/mnt/hidden` 与 `/data` 为 system 私有权限，shell 无法读取（无 root）。
- `/mnt/sdcard` 仅出厂预置文件：`wf/` 12 个墨水屏波形固件（ED068OG1/ED080TC1/ED097OC4 等，约 10MB）、`svox/` 12 个 TTS 语音包（约 6MB）、`Books/file.utp`（约 48KB，FBReader 文献库 SQLite DB：11 条俄文经典元数据 + 227 条 `sample` 等出厂样书记录，对应文件已不在）；其余目录为空。
- `/mnt/sdcard/Android/data/leancloud/dontpanic.cp` 为 16 字节 LeanCloud 标记（`["Y29tLm9ueXg="]` = base64 `com.onyx`），2026-12-20 首次联网运行生成。
- `/mnt/hidden` 的 7GB 已用内容 shell 无权限确认，推测为预置书库/私有资源，需 root 或厂商工具。

## 相关

- [MOXI C970Z 临时 root 与刷机边界](moxi-c970z-临时root与刷机边界.md) — 临时 root 原理、Android 升级与刷机可行性
- [vivo Y93 设备配置与 ADB 接入](vivo-y93-设备与adb接入.md) — 另一台 USB/无线 ADB 设备
- minihub 主机速查与访问入口 — host 网络与入口
