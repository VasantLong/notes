---
publish: true
title: MOXI C970Z 原厂手写诊断与修复
description: C970Z 原厂手写按钮、触屏与笔迹错位根因及修复记录
date: 2026-12-20
tags:
  - kb
  - moxi-c970z
  - 硬件
  - 墨水屏
---

# MOXI C970Z 原厂手写诊断与修复

设备与补丁安装见 [MOXI C970Z 墨水屏设备](moxi-c970z-墨水屏设备.md)、[MOXI C970Z 软件兼容与精简](moxi-c970z-软件兼容与精简.md)。本文记录书香中国原厂手写补丁上线后暴露的问题、排查证据与修复顺序（2026-12-20）。

## 现象（用户反馈）

- 触屏经常没反应，尤其笔记页点按/短划与按钮连续点按。
- 点「手写」后按钮不显示「关闭手写」；点「橡皮」能显示「关闭橡皮」。
- 读书笔记页（ReadingNoteActivity）没有明显的退出入口。
- 电磁笔竖向书写时笔迹跑到屏幕另一侧，随后闪屏/跳位。

## 排查证据与根因

- 输入驱动正常：`hanvon_tp` event2 为 ABS_X 0–1200、ABS_Y 0–825、PRESSURE 0–1023；`fts_ts` event1 为 ABS_MT_POSITION_X/Y 0–1200/0–825；无触摸报错。问题在应用逻辑与 EPD 坐标。
- **1 秒点击防抖**：`SmartReader.onClick`、`ReadingNoteActivity.onClick` 开头判断 `elapsedRealtime()-mLastClickTime < 1000` 直接 return，连续点击被吞。
- **BrushView 丢掉 ACTION_DOWN**：构造时 `isStart=0`；ACTION_DOWN 若 `isStart==0` 只置 1 后返回，ACTION_MOVE 首次才 `onTouchDown` 并置 2；点/短笔/无 MOVE 的划动完全不落笔。
- **阅读页点按不翻页**：翻页依赖滑动阈值；普通点按只有底部菜单区域响应。
- **日志刷屏**：每次 MOVE 打印 `E/TAG getHistorySize:... BrushView.onTouchMove`，单核 i.MX6 上拖慢输入响应。
- **手写按钮文字不刷新**：`SmartReader.onClick` 手写分支先 `setText(close_handwriting)`，随即 `setState(PEN)`→`setPen()`→`enablePost(view,0)` 进入 EPD 直写模式，UI post 刷新被抑制；橡皮分支 `enablePost(view,1)` 恢复 post 刷新，所以「关闭橡皮」正常。
- **笔记页退出**：无页面内返回按钮；`ReadingNoteActivity.onKeyDown` 收到 `KEYCODE_BACK(4)` 时，有改动则 `dialogSaveFile()`，否则 `finish()`。设备 gpio-keys 有 BACK(158/412)。
- **笔迹错位/闪屏（关键）**：逻辑显示 825×1200，但 Surface 实际 1200×825，`ro.sf.hwrotation=270`、`SurfaceOrientation=3`；输入映射为 screen x = 825 - rawY，screen y = rawX。`BrushView` 把 `MotionEvent.getX()/getY()` 逻辑坐标直接传给反射的 Onyx 原生 `View.startStroke/addStrokePoint/finishStroke`，未做坐标变换；原生直写层按未旋转面板坐标落点，导致错位/旋转。之后 GC/DW 用 `bmp_fg` Canvas 正确坐标重绘，画面跳回并闪屏。
- **实测验证**：注入逻辑水平线 `x=325..625, y=400`，屏幕立即显示为竖线 `x=424..426, y=324..575`，正好符合 `x'=825-y, y'=x`；即硬件直写层把逻辑坐标当面板坐标。正常刷新后的截图与逻辑坐标一致。
- **enablePost 缓存不区分 View**：`EpdControllerManager.enablePostValue` 为静态全局，只在值变化时反射调用原生 `EpdController.enablePost(view,type)`；`ReaderView` 与 `ReadingNoteView` 切换会漏发或错配刷新模式。

```mermaid
flowchart LR
  A["逻辑坐标 (Lx, Ly)"] --> B["修复前：直接传 startStroke / addStrokePoint / finishStroke"]
  B --> C["原生直写按面板坐标落点 825×1200"]
  C --> D["笔迹错位/旋转 → 正确坐标重绘后跳回并闪屏"]
  A --> E["修复后：先换算 (Px, Py) = (Ly, 825 - Lx)"]
  E --> F["原生直写与刷新坐标一致"]
```

## 修复方案（按优先级）

1. 原生直写坐标变换：传给 `startStroke/addStrokePoint/finishStroke` 前把逻辑坐标 (Lx,Ly) 转为面板坐标 `(Px=Ly, Py=825-Lx)`；保留原生快写路径，刷新后坐标一致。
2. `EpdControllerManager.enablePost` 按 View 记录状态，不只比较全局值，避免阅读页/笔记页互相污染。
3. 去掉或放宽 1 秒点击防抖；`BrushView` ACTION_DOWN 直接落笔，不再丢弃首点。
4. 手写按钮切换后确保标签完成一次刷新；笔记页增加返回按钮并复用保存对话框逻辑。

## 构建/验证环境

- 仓库：独立仓 `VasantLong/moxi-c970z`（`https://github.com/VasantLong/moxi-c970z`）；补丁是 6 个 smali 文件的最小 unified diff `patches/smali.patch`（不存反编译树与原厂 APK）。
- 构建：`bash scripts/fetch-tools.sh`（下载 smali 2.5.2 + JRE8 到 `tools/`），再从设备原厂 APK 运行 `bash scripts/build-patched-apk.sh`（baksmali → 应用 patch → 修 `bottom_menu.xml` → smali assemble → Master Key 重打包到 `work/ca_launcher-patched.apk`，保留原签名与 android.uid.system / userId=1000）。
- 安装：`bash scripts/install-patched-apk.sh`（默认 `192.0.2.83:5555`，超时 180s，约 50–70s）。
- 笔迹注入：`device/stroke_y400.sh`（推送到 `/data/local/tmp/`，event2 rawX=400 固定、rawY 200..500）；触控注入 `https://github.com/VasantLong/moxi-c970z/blob/main/scripts/adb_tap.py`（event1 映射 `rx=sy, ry=825-sx`）；截图用 `https://github.com/VasantLong/moxi-c970z/blob/main/scripts/adb_screenshot.py`。

## 修复结果（2026-12-20 已装机验证）

- 已修改 `EpdControllerManager.smali`：native 直写坐标变换 (Lx,Ly)→(Ly,825-Lx)；`enablePost` 同时记录并比较 View，修复阅读页/笔记页切换错配。
- 已修改 `BrushView.smali`：ACTION_DOWN 直接 `onTouchDown` 并置 isStart=2；删除每次 MOVE 的 `getHistorySize` 日志；橡皮 `setEraser` 使用 CLEAR/alpha255 + `enablePost(1)`，setEndPoint 橡皮路径立即重绘。
- 已修改 `SmartReader.smali`：点击防抖 1000ms→100ms；手写/橡皮切换后对两个菜单 TextView 调用 `EpdControllerManager.invalidate(..., DW)`，按钮文字立即刷新为「关闭手写/关闭橡皮」并回切。
- 已修改 `ReadingNoteActivity.smali`：点击防抖 1000ms→100ms；在内容容器右上角新增「返回」按钮（id=ll_back），点击复用 KEYCODE_BACK 保存确认逻辑；不与「笔」按钮重叠。
- 已修改 `BookShelfActivity.smali`：点击防抖 1000ms→100ms。
- 验证：书香中国阅读页 tap 手写/橡皮后菜单文字立即变化；注入 stroke_y400 在阅读页和读书笔记页均立即显示正确水平线（屏幕 y≈399, x=325..625）；橡皮擦除后像素恢复；读书笔记页右上角返回可回到 SmartReader。
- 状态：2026-12-20 全部修复已构建安装到设备（ca_launcher-patched2.apk 16859364 B，userId=1000）。

## 笔尾自动橡皮（2026-12-20 晚）

- 抓取 `getevent -lt /dev/input/event2`（1293 行）：笔尾接触只上报 `BTN_TOOL_RUBBER(321)` + `ABS_PRESSURE 1023`，侧键/顶部键不产生 221/222 事件；Android 4.0 InputReader 将 `BTN_TOOL_RUBBER` 映射为 `MotionEvent.getToolType(0)==4`（`TOOL_TYPE_ERASER`）。
- 补丁 `BrushView.smali`：新增 `autoEraserActive` / `savedPaintState`；ACTION_DOWN 检测 `getToolType(0)==4` 时保存当前画笔状态并 `setState(ERASER)`；ACTION_UP/ACTION_CANCEL 后恢复原状态。`ReaderView.smali`：`getToolType(0)==4` 时直接交给 `BrushView.onTouchEvent`，绕过翻页/状态判断。
- 验证：阅读页和读书笔记页中，笔尖画线后换笔尾沿同一轨迹可清除笔迹，随后恢复「手写」状态；日志仅 `setEraser` / `setPen`，无调试输出。装机 clean APK 16859337 B（仓库重建产物 16859341 B，smali 组装顺序导致字节数略有差异，语义一致）。
- 测试注意：`目录` 页的印刷横线正好位于逻辑 y≈400、x=325..625，用 `stroke_y400.sh` 测试会与印刷线重叠，改用 `pen_stroke.sh` / `eraser_stroke700.sh`（逻辑 y≈699）验证。

## 相关

- [MOXI C970Z 墨水屏设备配置与接入](moxi-c970z-墨水屏设备.md)
- [MOXI C970Z 软件兼容与精简](moxi-c970z-软件兼容与精简.md)
- MOXI C970Z 重启后复原（待验证）
