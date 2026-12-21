---
publish: true
title: vivo Y93/U1 解锁与 root 路线（外部方案）
description: Y93/U1 解锁 root：EDL 改 devinfo + 内核反检测 patch
date: 2026-12-15
tags:
  - kb
  - vivo-y93-desk
  - 硬件
  - android
---

# vivo Y93/U1 解锁与 root 路线（外部方案）

来源：LeadroyaL《vivo U1 Root 方案——用 8 年前的 0day 圆 8 年前的梦》（2026-09-13），<https://leadroyal.cn/p/2613/>。设备为 vivo U1（V1818A，Y93 马甲），系统与本文设备同代：Android 8.1.0、Funtouch OS 9、5.10.45、安全补丁 2021-03-01、内核 4.9.82-perf+（编译 2025-09-03）。作者声称已解锁并 root 成功；本次未在 minihub 连接的设备上实测。

## 解锁路线（EDL 9008 + firehose）

1. 拆机断开电池排线，短接主板测试点进入 9008；用 mac + `bkerler/edl` 与泄露的 firehose（edl 仓库 `Loaders/vivo/000bf0e100000000_60ba997fef6da9f0_fhprg_peek.bin`，MD5 `aa7a973783e5944efddcfbed7540a94a`）。常见另一份 firehose MD5 `2f37225263d8b7824aceb88e85f55fc0`。
2. 读分区表与 `devinfo` 成功，但常规 `program` API 写入被拒：firehose 先校验签名（`emmcid=...&key=elk&op=qfil` 的 RSA 签名），无授权时 `Unauthorized tag ''`。
3. 作者逆向发现 `patch` API 缺少同样签名校验（0day），用它直接改 devinfo 扇区，把解锁标志置 1。
4. 关键 XML：`patch` 命令、`SECTOR_SIZE_IN_BYTES="512"`、`filename="DISK"`、`physical_partition_number="0"`、偏移 16 与 24 各写 `size_in_bytes="4"`、`value="1"`；本机 `start_sector=819456`（**不保证通用**，换机需自行分析 devinfo 起始扇区）。`edl xml set-unlocked-and-critical.xml`，失败时拆成两个单 patch XML。
5. 成功后 `fastboot getvar unlocked` 返回 `unlocked: yes`，`oem device-info` 显示 Device unlocked: true / critical unlocked: true。会清空数据（需自行备份）。

## 解锁后的 root：绕过 vivo 内核反检测

直接刷 Magisk 会卡 logo/反复重启，因为 vivo 内核加了 P1–P6 多处检查。补丁针对 `PD1818_A_5.10.45` / Linux 4.9.82-perf+；offset 相对 **gzip 解压后的 raw kernel**，不是 boot.img 偏移：

| 编号 | raw kernel offset | 原字节               | 补丁后               | 说明                                                |
| ---- | ----------------- | -------------------- | -------------------- | --------------------------------------------------- |
| P1   | 0x1dc8fc          | 1f cc 01 71          | 1f dc 01 71          | 请求路径 basename 的 su 匹配改为 wu                 |
| P2   | 0x1e46d0          | 5f cc 01 71          | 5f dc 01 71          | 实际 dentry 名称的 su 匹配改为 wu                   |
| P3   | 0x15219f8         | 92 cf c2 c9 cd dd da | 92 cf c2 c9 ce c0 db | 编码字符串 /system → /syswxl                        |
| P4   | 0xf19474          | b6 04 00 35          | 16 00 80 52          | cbnz w22 → mov w22,#0，清零 check_flags             |
| P5   | 0x1c1bc           | 7f 00 07 eb          | ff 03 1f eb          | cmp x3,x7 → cmp xzr,xzr（影响 magisk≥25）           |
| P6   | 0x1c238           | a6 60 1c 39          | bf 60 1c 39          | PID 1 native exec 标志写 0（影响 64 位 magiskinit） |

- 版本对应：magisk≤24（32 位）需 P1–P4；magisk≥25（32 位）需 P1–P5；magisk=24（64 位）需 P1–P4 + P6；magisk≥25（64 位）需 P1–P6。省事则全 patch。
- 作者更新/片段见 <https://github.com/4accccc/vivo-4.x-kernel-autopatch/discussions/1>。
- 进入 fastboot 的硬件键：插 USB，长按音量加+音量减+电源键断电，松开后再次长按组合键。

## 风险与判断

- 需要拆机短接、泄露 firehose、EDL 直接改分区，**变砖风险高**；解锁后无现成 ROM，只能自改 boot 刷 Magisk/GSI。
- 该路线与官方 OTA 无关；当前设备保持原厂 `5.10.45` 与锁定状态时，日常 ADB 用途不受影响。

## 相关

- [vivo Y93（V1818A）设备配置与 ADB 接入](vivo-y93-设备与adb接入.md)
