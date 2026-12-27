---
publish: true
title: PPTX 课件转带图 Markdown 混合管线
description: 截图型 PPTX 课件转带图 Markdown 的混合管线
date: 2026-12-26
tags:
  - kb
  - pptx2md
  - PPTX
  - OCR
---

# PPTX 课件转带图 Markdown 混合管线

**What**：面向「正文 80% 是整页截图」的 PPTX 课件，用 python-pptx 抽文本框和图片 → RapidOCR 批量 OCR → 视觉模型（qwen3-vl）只重建版面碎片化页 → 输出每课件一个 Markdown 和 `images/<课件名>/` 压缩图；再叠 qwen3:8b 文本后处理（逐页结构化 / 章节大纲 / 考点标注）与链接清理阶段。
**Why / When**：MarkItDown 抽不到 pptx 内嵌图片，且对截图型课件无效；纯 OCR 快但流程图/结构标签串行，需要视觉模型补结构。适用于任意中文学科课件转 Markdown 复习资料。
**Where**：实现在 `https://github.com/VasantLong/pptx2md/tree/main/tools/pptx2md`（主管线 `pptx2md_final.py`、图像准入 `image_gate.py`、文本后处理 `struct_md.py`、考点标注 `exam_annotate.py`、净化 `md_sanitize.py`、孤儿图 `prune_images.py`、wikilink `link_exam_pages.py`）；课件产物与源 PPTX 不在本仓（消费仓如 `course-docs` 的 `A07电子商务/`）；运行时日志默认落 `~/tmp/course-docs/`（历史目录名）。**管线口径、参数、缓存版本、已知坑的唯一 owner 是仓内 `tools/pptx2md/README.md`**，本词条只留跨项目可复用事实。
**Env**：`tools/pptx2md/pyproject.toml` + `uv.lock`（Python 3.11），`uv sync` 建环境、`uv run` 执行——不手建 venv。

## 管线步骤（概览；细节以仓内 README 为准）

1. python-pptx 按视觉顺序抽文本框、讲者备注和图片（sha1 去重）。
2. RapidOCR 批量 OCR，结果按 sha1 缓存在 `ocr_cache.json`；RGBA/LA/P 先合成白底再送检（输入缺陷与修法见 [rapidocr透明底与调色板输入缺陷](rapidocr透明底与调色板输入缺陷.md)）。
3. 图像分类准入（`image_gate.py`）：`decor` 丢弃、`web_screenshot` 只抽标注性文字、`logic_diagram` 才允许 mermaid、`text` 走 OCR。
4. 版面/行序异常页（`slide_chars < 30` 且命中任一 `layout_signals()`）送视觉模型转写，输出过 `accept_vl_text()` 接受检查，拒绝则回退 OCR；结果缓存 `vl_cache.json`（当前 `{version:3, entries}`）。
5. 输出 md：`## page N` + 原文 + `![](images/<课件名>/sNNN_K.jpg)` + 视觉转写；图片压缩为 jpg（宽≤1000px、q75）。
6. 后处理：`md_sanitize.py` 剥外部图片引用；`struct_md.py` 用本地 qwen3:8b 逐页结构化 + 每课件 `## 本章大纲`；`exam_annotate.py` 标考点；`link_exam_pages.py` 把考点集页码转 wikilink。

## 视觉模型接入（WSL + Windows 宿主 Ollama）

- WSL 内直接访问 `http://127.0.0.1:11434` 即可调用 Windows 宿主 Ollama（已装 qwen3-vl）。
- 模型 tag、视觉/文本并发约束与显存调优见 [windows-ollama-显存与内存调优](windows-ollama-显存与内存调优.md)（必须 `qwen3-vl:8b-instruct-q4_K_M`，视觉 2 路、文本 `qwen3:8b` 单路）。
- 提示词要求：标题层级用 `###`/`####`，仅明确连线/箭头/流程才输出 mermaid 围栏，表格用 Markdown 表格，忽略水印页码，只输出转写内容；网页/界面截图只转写醒目标注。

## 已知坑

- 视觉模型偶发幻觉外链（如 `![...](https://example.com/image-url)`）和解释性旁白 → 输出阶段就经 `md_sanitize` 剥掉，存量清理走 `fix_md_artifacts.sh`。
- 图片链接目的地必须百分号编码（`quote(rel, safe='/')'` → 实际实现 `md_url()`）：课件名含空格（如 `第一章 电子商务安全`）时裸空格会被 CommonMark 解析器截断成 `images/第一章`，VSCode / Gitea 预览破图，Typora 宽容能显示反而掩盖问题；`verify_outputs.py` 先查目的地是否含裸空格/`&`/尖括号/`#`/`?`，再 `unquote` 查磁盘存在性（旧版正则拿原始路径直接 `exists()` 会假通过）。
- 图片按 sha1 去重，跨页复用时会出现 `s020_1` 指向 `s019_1.jpg` 的链接（正常）。
- 源 PPTX 体积大且只作输入，不入本仓（`.gitignore` 排除）。

## 选型结论（2026-12-24）

PP-OCRv5、PaddleOCR-VL 1.8、docling、MinerU、marker 五臂同 234 图样本实测均不替换本管线（详见 [整页文档解析对照](pptx课件整页文档解析对照.md)）：固定为 RapidOCR(PP-OCRv4)+alpha 白底 OCR 轨 + qwen3-vl 结构转写轨。

## 改进方向（2026-12-24 定，已实现并全量重跑）

- **先分类再定轨**（`image_gate.py`）：`decor` 丢、`web_screenshot` 只抽标注字不转正文不送 VL、`logic_diagram` 才允许 mermaid、`text` 走 OCR；版面/行序异常（多栏 gutter、x 跳变、中英边界断裂、左右半句拼接、`lexicon_break`）且 `slide_chars < 30` 才送 VL，VL 输出退化即拒绝回退 OCR（报告记 `vl_rejected`/`ocr_only`）。
- **缓存版本化**：`ocr_cache`/`vl_cache`/`struct_cache`/`outline_cache`/`annot_cache` 均为 `{version, entries}`，升版整份作废；改提示词或模型输入口径必须同提交升版。
- **落地**：`9d76ad1` 全量重跑改写 A07 md；`1457835` 起叠加 qwen3:8b 逐页结构化/大纲/考点标注阶段。逐条参数与判据见仓内 `tools/pptx2md/README.md`，对照数据见 `https://github.com/VasantLong/pptx2md/tree/main/docs/research/pptx-ocr-comparison/step6/compare`。

## 相关

- wsl-windows-包管理与uv — uv 跑一次性脚本与项目环境约定
- windows-scoop-迁移与运维 — Windows 宿主 Ollama 模型目录与启动器环境变量
- [[windows-ollama-显存与内存调优]] — 宿主 Ollama 的 mmap / KV 量化 / keep-alive 配置与实测
- [[pptx课件OCR与文档解析选型]] — 换 OCR/文档解析引擎的候选、部署落点与对比顺序
- [[pptx课件OCR与文档解析实测对照]] — OCR 引擎（PP-OCRv5 / PaddleOCR-VL 1.8）同一样本实测
- [[pptx课件整页文档解析对照]] — 整页解析臂（docling/MinerU/marker）与五臂汇总结论
- [[rapidocr透明底与调色板输入缺陷]] — RapidOCR 1.4.4 的 RGBA/P 输入缺陷与白底合成修正
- feishu-bridge-架构与出站链路 — 完成汇总通过 `~/feishu/feishu-notify.py` 发飞书
