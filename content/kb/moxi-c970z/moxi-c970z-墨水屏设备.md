---
publish: true
title: MOXI C970Z 墨水屏设备配置与接入
description: MOXI C970Z 墨水屏配置、ADB、电磁笔、root 与精简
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

- 书香中国阅读器（[SmartReader]）菜单已通过补丁 APK 启用「摘记 / 读书笔记 / 手写 / 橡皮」并修复橡皮擦；使用方式与补丁细节见 [MOXI C970Z 软件兼容与精简](moxi-c970z-软件兼容与精简.md)。补丁、构建与设备脚本独立成仓：`VasantLong/moxi-c970z`（`https://github.com/VasantLong/moxi-c970z`）。

## 存储与数据

- 分区（16GB eMMC `mmcblk0`）：用户可见 `/mnt/sdcard` 为 p4（1.1GB vfat，已用约 16M）；`/mnt/hidden` 为 p10（11.5GB ext4，已用约 7G）；`/system` p5（961M）、`/data` p7（1007M，已用 37M）、`/cache` p6（495M）。外置卡槽 `/mnt/extsd` 当前无卡；`/mnt/hidden` 与 `/data` 为 system 私有权限，shell 无法读取（无 root）。
- `/mnt/sdcard` 仅出厂预置文件：`wf/` 12 个墨水屏波形固件（ED068OG1/ED080TC1/ED097OC4 等，约 10MB）、`svox/` 12 个 TTS 语音包（约 6MB）、`Books/file.utp`（约 48KB，FBReader 文献库 SQLite DB：11 条俄文经典元数据 + 227 条 `sample` 等出厂样书记录，对应文件已不在）；其余目录为空。
- `/mnt/sdcard/Android/data/leancloud/dontpanic.cp` 为 16 字节 LeanCloud 标记（`["Y29tLm9ueXg="]` = base64 `com.onyx`），2026-12-20 首次联网运行生成。
- `/mnt/hidden` 的 7GB 已用内容 shell 无权限确认，推测为预置书库/私有资源，需 root 或厂商工具。

## Android 升级

- 官方 OTA 不可用：`/system/etc/ota.conf` 指向内网 `192.0.2.88:10888`（原厂内网，外部不可达）；`OnyxOtaService` 查本地 `/cache/update.zip`、`/extsd/update.zip`、`/update.zip`，系统为 release-keys 签名构建。
- 未检索到 C970Z 的公开固件或第三方 ROM；SoC 为单核 Cortex-A9（i.MX 6SoloLite），依赖专用墨水屏驱动（`dispd`/`onyx_tpd`/EMFW），无厂商源码。Android 4.0.4（2017-10 构建）基本是终版。
- 结论：不能在线升级 Android；除非有厂商签名 `update.zip` 或自制整套 BSP/ROM（风险极高），保持 4.0.4 装旧版 APK 是现实路线。
- 刷机环境（2026-12-20 探测）：`/system` ext4 只读，`/vendor`(p8, 16MB) rw；`ro.bootloader=unknown`，无 `/system/bin/fastboot` 或 recovery；内核 cmdline `video=mxcepdcfb:E97_V110,bpp=16 video=mxc_elcdif_fb:off tps65185_bus=2`（i.MX EPD 帧缓冲 + tps65185 电源）。重装需原厂签名 update.zip 或 root 分区镜像并确认恢复通道；第三方系统无现成镜像，自建 BSP/驱动不可选。

## Root 状态（2026-12-20 已获临时 root）

- 现状：通过 Dirty COW 临时提权成功，重启恢复；未永久 root。`adb root` 仍被拒（production build / `ro.secure=1` / `ro.debuggable=0`），无内置 `su`。
- 关键发现：Linux 3.0.35 的 `/proc/self/mem` 无 `mem_write` 符号，写入返回 `EINVAL`，标准 Dirty COW PoC 失效；改用 `ptrace(PTRACE_POKEDATA)` 走 `access_process_vm` 触发，需 `clone(CLONE_VM)` 子进程共享 mm（独立线程组可被 ptrace）+ 线程循环 `madvise(MADV_DONTNEED)`。
- 目标 `/system/bin/run-as`（`-rwsr-s--- root shell`），仅改页缓存两个 4 字节字（文件 offset = vaddr - 0x8000）：
  - `0x2f10`：`cbnz r3,0xaf1a` → `b 0xaf1a`（`03 e0 00 bf`），绕过 debuggable 检查；
  - `0x369c`：setresuid 包装入口改 `movs r0,#0; bx lr`（`00 20 70 47`），跳过降权（setresgid 仍执行，euid=0）。
- 验证：`run-as com.onyx /data/local/tmp/payload /data/local/tmp/check_root.sh` 得到 `uid=0(root) gid=0(root)`、`Uid: 0 0 0 0`、`CapEff: ffffffffffffffff`，可写 `/data`；payload 先 `setuid32(0)`/`setgid32(0)`。
- 持久性/风险：仅改页缓存，未写 `/system`；重启恢复原 `run-as`，需重跑 `ptracepatch`（`https://github.com/VasantLong/moxi-c970z/blob/main/scripts/build-exploit.sh` 产出 `work/exploit/ptracepatch`，`https://github.com/VasantLong/moxi-c970z/blob/main/scripts/root-exec.sh` 自动推送执行；设备路径 `/data/local/tmp/ptracepatch`）。原 `run-as` 备份可按仓库 README pull 到 `work/run-as.orig`。永久 root 需 remount `/system` 写盘；无公开 ROM，不建议改分区。

## 相关

- [vivo Y93 设备配置与 ADB 接入](vivo-y93-设备与adb接入.md) — 另一台 USB/无线 ADB 设备
- minihub 主机速查与访问入口 — host 网络与入口
