---
publish: true
title: RapidOCR 1.4.4 透明底与调色板输入缺陷
description: RapidOCR 1.4.4 读 RGBA/调色板图的输入缺陷与白底合成修法
date: 2026-12-26
tags:
  - kb
  - pptx2md
  - PPTX
  - OCR
---

# RapidOCR 1.4.4 透明底与调色板输入缺陷

**What**：`rapidocr-onnxruntime@1.4.4` 的 `LoadImage` 对 RGBA / LA / P 模式图片不可靠：RGBA 图在非透明区均值 > 0 时整幅反相（透明底黑字图 → 0 检出）；P 模式把调色板索引当灰度值。修法：送 OCR 前用 `flatten_to_rgb()` 把 RGBA/LA/P 合成到白底 RGB PNG，RGB 原样返回不重编码。
**Why / When**：课件 PPTX 导出的透明底文字截图（样本 234 张里 103 张 RGB 全 0、内容只在 alpha 通道）几乎读不出字；白底合成后有效字符 17128→20534（+20%）、need_vl 结构触发 45→37 图。任何把 PNG/PPT 图片直接喂 RapidOCR 的管线都适用。
**Where**：第一手实测（2026-12-24，WSL，RapidOCR 1.4.4）；落地实现 `https://github.com/VasantLong/pptx2md/blob/main/tools/pptx2md/pptx2md_final.py` 的 `ocr_input_bytes()` / `flatten_to_rgb()`（:105、:116），管线口径 owner 在同仓 `tools/pptx2md/README.md`，对照数据在 `https://github.com/VasantLong/pptx2md/tree/main/docs/research/pptx-ocr-comparison/bench`。

## 表现与修复

| 输入模式                               | 症状                         | 修复                                                      |
| -------------------------------------- | ---------------------------- | --------------------------------------------------------- |
| RGBA / LA 透明底图（非透明区均值 > 0） | 整幅反相 → 0 检出            | 合成白底 RGB                                              |
| P 模式                                 | 调色板索引当灰度 → 乱码/漏字 | 同走白底合成（先 `convert("RGBA")` 再 `alpha_composite`） |
| RGB                                    | 正常                         | 原样返回不重编码                                          |

- 改 OCR 输入口径必须升 `OCR_CACHE_VERSION`（当前 2），旧缓存整份作废重算——`pptx2md_final.py:300`。
- 透明底不只坑 RapidOCR：PaddleOCR-VL 1.8 臂 raw RGBA 小图同样 0 块，白底合成后 101/105 有用 → VL / 整页解析输入也要先合成白底。
- 压缩图与 OCR 共用 `flatten_to_rgb()`，避免透明底 jpg 化后丢字。

## 相关

- [[pptx课件OCR与文档解析实测对照]] — 103 张透明底样本的实测数据与引擎取舍
- [[pptx课件转markdown管线]] — 主管线中 `ocr_input_bytes()` 的位置
