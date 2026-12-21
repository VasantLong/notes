---
publish: true
title: vivo Y93 副屏睡觉时段熄屏
description: vivo Y93 副屏睡觉时段自动熄屏配置与验证
date: 2026-12-16
tags:
  - kb
  - vivo-y93-desk
  - 硬件
  - android
---

# vivo Y93 副屏睡觉时段熄屏

副屏常驻桌面会整夜亮屏；用本地时间窗口在睡觉时段熄屏，时段外自动恢复常亮与 Via 页面。代码在 `https://github.com/VasantLong/vivo-y93-desk`。

## 配置

- `https://github.com/VasantLong/vivo-y93-desk/blob/main/sleep.conf`：`Y93_SLEEP_START=23:00`、`Y93_SLEEP_END=07:00`（默认；可跨午夜；改完下一次轮询即生效，无需重启服务）。
- `connect.sh`（60s timer）在睡觉时段：设 `stay_on_while_plugged_in 0`、`screen_off_timeout 30000`；仅当 `Display Power: state=ON` 时发 `input keyevent 223`（KEYCODE_SLEEP，不能用 26 以免误开屏）；跳过页面推送、唤醒和 Via 拉起。时段外走原逻辑，恢复 `stay_on 7`、超时拉满并唤醒/拉起 Via。
- `server.py` 的 5s 发布循环在睡觉时段跳过（不生成也不推送 `status.js`），避免整夜 adb 轮询；本地 HTTP 调试端点仍可用。
- 睡觉时段内手动点亮屏幕，下一轮 60s 轮询会再次熄灭。

## 验证（2026-12-16）

- 临时窗口实测：`connect.sh` 熄屏后 `Display Power: state=OFF`、`mWakefulness=Asleep`、`stay_on_while_plugged_in=0`；跨 2 次 60s timer 保持 OFF，无线 ADB（192.0.2.8:5555）在线，`status.js` mtime 不变（发布已暂停）。
- 恢复窗口后手跑 `connect.sh`：秒内回到 `state=ON`、`mark.via/.Shell` 前台、`stay_on=7`、`screen_off_timeout=2147483647`，发布循环恢复。

## 相关

- [vivo Y93（V1818A）设备配置与 ADB 接入](vivo-y93-设备与adb接入.md)
