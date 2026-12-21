---
publish: true
title: vivo Y93（V1818A）设备配置与 ADB 接入
description: vivo Y93（V1818A）设备配置、ADB 接入与现状
date: 2026-12-17
tags:
  - kb
  - vivo-y93-desk
  - 硬件
  - android
---

# vivo Y93（V1818A）设备配置与 ADB 接入

USB 接入 minihub 的备用 Android 手机：不能刷机（bootloader 锁 + 厂商签名校验），但可走 ADB 做转发、副屏、摄像头或测试机。

## 设备配置

| 项目        | 值                                                                                |
| ----------- | --------------------------------------------------------------------------------- |
| 型号 / 代号 | vivo Y93：V1818A / PD1818（马甲 vivo U1 也标 V1818A）                             |
| SoC / 架构  | 骁龙 439（SDM439），arm64-v8a                                                     |
| 内存        | 3GB RAM（ADB 实测可用约 1.4GB）                                                   |
| 存储        | 64GB；/data 51G（可用约 36G）                                                     |
| 屏幕        | 720×1520，320dpi                                                                  |
| 电池        | 82%（2026-12-16 充电中），health=good；长期插电注意电池老化                       |
| 系统        | Funtouch OS 9（Android 8.1.0，SDK 27）                                            |
| 软件版本    | PD1818_A_5.10.45（build OPM1.171019.026，release-keys）                           |
| 安全补丁    | 2021-03-01；内核 4.9.82-perf+，编译时间 2025-09-03                                |
| 分区特性    | Treble=true，有 /vendor，非 A/B 单槽                                              |
| 锁状态      | bootloader 锁定：flash.locked=1、verifiedboot=green、verity=enforcing；无 root/su |
| 网络        | 手机自身可上网（ping 通）                                                         |

ADB 与 fastboot 走 USB 连接 minihub，设备序列号 `<serial>`（每次连接可能变化）。用途候选：通知/短信转发到飞书、常亮桌面副屏、IP 摄像头、Termux 轻节点、Android 8.1 兼容测试机。

## minihub 上的 ADB/Fastboot

无 sudo，从 apt 拆包到用户目录即可用（无需改系统）：

```bash
mkdir -p ~/tmp/adb-dl && cd ~/tmp/adb-dl
apt-get download fastboot android-libbase android-libboringssl \
  android-libcutils android-liblog android-libziparchive android-libsparse
for f in *.deb; do dpkg-deb -x "$f" ~/.local/opt/adb-pkg; done
# 最新 adb 从 dl.google.com 下 platform-tools 解压到 ~/.local/opt/platform-tools
```

`~/.local/bin/fastboot`：设置 `LD_LIBRARY_PATH="$HOME/.local/opt/adb-pkg/usr/lib/x86_64-linux-gnu/android"` 后 exec `~/.local/opt/adb-pkg/usr/bin/fastboot`；`~/.local/bin/adb` 现直接 exec `~/.local/opt/platform-tools/adb`（37.0.3）。验证 `adb devices` 显示 `device` 而非 `unauthorized`。

无线 ADB：USB 连着时执行 `adb tcpip 5555`（或由 connect.sh 检查 `service.adb.tcp.port` 自动补），之后 `adb connect 192.0.2.8:5555`；手机重启后 `tcpip` 失效，需再插一次 USB。

手机端开启路径：设置 → 关于手机 → 连点「版本号」7 次（不是「Android 版本」，后者是 Oreo 彩蛋）→ 开发者选项 → USB 调试；首次连接在手机上允许 RSA 指纹。

## 解锁与升级现状

- 打开 OEM 解锁开关后 `sys.oem_unlock_allowed=1`、`get_unlock_ability=1`，但 bootloader 仍拒绝解锁：`fastboot flashing unlock` / `oem unlock` 报 unknown command or device is lock；第三方 vivo 定制 fastboot 的 `vivo_bsp unlock_vivo` 报 `check Signature Fail`、`bbk unlock_vivo` 报 `unclock fail.`。重新开机后 unlocked:no，数据未清空。
- 官方无 LineageOS / Pixel ROM；不要把 PD1818CF/B/G 等海外/标准/马甲机型包刷进 PD1818_A。
- 当前 `PD1818_A_5.10.45` 已是国行最终版：ROM 功能 2021 年停更，安全补丁停在 2021-03，仅内核维护到 2025-09。系统升级 App 包名 `com.bbk.updater`（4.5.1.8_8），服务器对老机型基本已失效。
- 网上 2026-09 出现同机型（vivo U1/V1818A）的 EDL 0day 解锁+root 方案，属高风险外部路线，见相关词条。文章链接与要点已整理在 [vivo Y93/U1 解锁 root 路线](vivo-y93-解锁root路线.md)。
- **当前决定**：暂不拆机解锁，保持原厂系统与锁定状态，走 ADB 用途；常亮副屏已落地，短信/通知转发后续再做。

## 常亮副屏（无线 ADB + 本地文件推送）

**代码** `https://github.com/VasantLong/vivo-y93-desk`：`index.html`（深色仪表盘）、`server.py`（每 5s 生成 `status.js` 并经 ADB push；`127.0.0.1:8090` HTTP 调试端点）、`connect.sh`（无线 ADB / 推页面 / 屏幕设置 / 拉起 Via）、`sleep.conf`（睡觉时段）、`holidays.txt`（法定节假日表）、`phone.ip` / `phone.device`（当前手机地址与序列号）。

**机制**：手机 Via 打开本地 `file:///sdcard/Android/data/mark.via/files/y93/index.html`；minihub 覆盖推送同目录 `status.js`，页面每 5s 动态插入 `<script src="status.js?t=...">` 轮询（file:// 下 query 生效）。不用 HTTP 服务或 `adb reverse`（无线 reverse 不可用；ufw 不放行 LAN 端口）。Via 须先 `am force-stop mark.via` 再 `am start -a VIEW -c BROWSABLE -c DEFAULT -d file:///.../index.html -n mark.via/.Shell`。文件在 Via 自己的 `Android/data` 目录，adb shell 可写、Via 可读。手机重启会失去 `adb tcpip 5555`，connect.sh 插 USB 时自动重开；有 USB 时刷新 `phone.ip`。

**服务**：用户态 `vivo-y93-dashboard.service`（server+推送，Restart=always）、`vivo-y93-connect.service` + `vivo-y93-connect.timer`（60s `connect.sh --quiet`）。connect.sh 幂等设置 `stay_on_while_plugged_in 7`、屏幕永不休眠、亮度 80、横屏（`accelerometer_rotation=0`/`user_rotation=1`，`Y93_ROTATION=3` 反向）、`policy_control immersive.full=mark.via`。

精简内置包、导航手势排障与 Via 全屏见 [vivo Y93 精简内置应用与导航手势排障](vivo-y93-精简与导航.md)。

**布局**：1520×720 横屏左栏大时钟，右栏「负载/内存/磁盘」三联卡 +（DeepSeek 余额｜手机电池｜pi 会话）三卡 + 服务条（6 项）；竖屏为时钟 + 合并卡 + 两列余额/电池 + pi 会话 + 服务条（换行），body 底部留 `15vh` 避开 Via 底部工具栏。面板只有主数值与标签；Via 工具栏占顶部一条（可滑动隐藏，彻底去掉需 kiosk 浏览器）。

**指标**：

- 负载/内存/磁盘：`/proc/loadavg`、`/proc/meminfo`、`statvfs("/")`；`/proc` 遍历 `comm=pi` 区分交互会话与 `PI_FEISHU_DAEMON=1` 飞书桥。
- 手机电池：`adb shell dumpsys battery`（level/temp_c/status_text/ac/usb）。
- DeepSeek 余额：`~/.pi/agent/auth.json` 的 `deepseek.key` 调 `GET https://api.deepseek.com/user/balance`，5 分钟缓存（`status.js` 只含数值，不含 key）。
- 服务健康：Engram 7437 / Immich 2283 / Gitea 8080 / AgentsView `192.0.2.123:8787` / Syncthing 8384 / Ninja 代理（探测 19190/9190 `/api/kernel/status` 的 `running:true`，不可达回落 127.0.0.1:7897）。
- DeepSeek 峰谷：北京时间工作日（非 `holidays.txt`）09–12/14–18 高峰（橙），其余含周末节假日空闲（青）；年度覆盖由 `scripts/y93-holidays-probe.sh` 检查。
- 标红阈值：余额 < ¥1、电池 ≤ 20%、内存 ≥ 85%、磁盘 ≥ 90%、负载 > CPU 核数（`status.js` 含 `deepseek_peak`、`cpu_count` 字段）。

**事件场景**：入口 `y93-notify [--level info|warn|critical] [--ttl 秒] <标题> [正文]`（软链到 `~/.local/bin`）→ `POST 127.0.0.1:8090/api/event`，`--clear` → `/api/clear`，`GET /api/scene`；状态机在 `server.py` 内存（critical>warn>info 抢占；TTL 10/20/60 夹 1–3600s；睡觉丢弃 info/warn，critical 调 `connect --wake`，过期/清除 `--sleep`；timer 查 `/api/scene` 有 critical 不熄）。`status.js` 带 `scene` 与 `config`（`config.json` 在 app 目录（services/thresholds/event_ttl/interval，mtime 热重载，坏 JSON 沿用上一份）；事件即写即推，页面轮询 2s，`/?scene=` 预览。4 探针失败分支与 `~/.pi/notify.json` `mirrorCmd: y93-notify` 接入。测试 `python3 -m unittest`。

**睡觉熄屏**：23:00–07:00 自动熄屏并暂停 `status.js` 发布，配置与验证见[词条](vivo-y93-副屏睡觉时段熄屏.md)。

**待办**：供电已接 AC；可选换 kiosk 浏览器隐藏 Via 工具栏；短信/通知转发后续再做。

## 相关

- [vivo Y93 副屏睡觉时段熄屏](vivo-y93-副屏睡觉时段熄屏.md)
- [vivo Y93/U1 解锁 root 路线](vivo-y93-解锁root路线.md)
- [vivo Y93 精简内置应用与导航手势排障](vivo-y93-精简与导航.md)
- minihub 主机速查与访问入口
