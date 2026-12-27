---
publish: true
title: PPTX 课件整页文档解析对照（步骤 6 · 五臂汇总）
description: docling/MinerU/marker 整页解析臂与五臂汇总结论
date: 2026-12-26
tags:
  - kb
  - pptx2md
  - PPTX
  - OCR
---

# PPTX 课件整页文档解析对照（步骤 6 · 五臂汇总）

**What**：在 `https://github.com/VasantLong/pptx2md/tree/main/docs/research/pptx-ocr-comparison/step6`（归档自 `~/tmp/course-docs/step6/`）同一批 234 张唯一图（第一章 电子商务安全 + 第二章 网络营销-1，输入统一白底 `step6/prep/<sha>.png`，全 CPU）上跑 docling / MinerU / marker 三臂，与步骤 2–5 的 rapidocr_alpha / paddleocr_vl18 合并成五臂对照表。背景见 [选型词条](pptx课件OCR与文档解析选型.md)，OCR 引擎细节见 [实测对照](pptx课件OCR与文档解析实测对照.md)。

## 运行配方（CPU）

- **docling 2.159.2**：默认 PDF pipeline；必须 `--with onnxruntime`——缺则 rapidocr 回退 pytorch engine，加载旧 `.pth` 报 `weights_only` UnpicklingError 全失败。
- **MinerU 4.4.6**：PyPI 新版改为「文档中心」架构，无 `mineru -p -o -b pipeline`、无 `[core]` extra；改库 API `MinerUParser(tier='flash').parse().markdown()`（ONNX：PP-DocLayoutV2 + OCR）。脚本必须有 `if __name__ == '__main__'` main guard，否则 spawn 的 render worker 报 ConnectionResetError。
- **marker-pdf 2.x**：`--mode fast`（Indra ONNX）；默认 `auto` 会尝试 `docker run vllm/vllm-openai` + GPU 卡住；加 `HF_HUB_DISABLE_XET=1` 防代理下 xet 卡死。
- **版本与计时**：MinerU 包无 `__version__`（版本按安装记录 4.4.6）；marker 首次加载权重约 50s，不计入 234 图 65.7s。
- 三臂均 `CUDA_VISIBLE_DEVICES=`（torch CPU 轮子）；`step6/run_arm.py <engine>` 逐臂、`step6/analyze_step6.py` 汇总，产出 `step6/out/<engine>.json` + `report_step6.{md,json}`；HF 权重缓存 `step6/hf-cache` 跑完即清。

## 五臂对照表（234 图）

| 指标                             | rapidocr_alpha | paddleocr_vl18 | docling      | mineru(flash) | marker(fast) |
| -------------------------------- | -------------- | -------------- | ------------ | ------------- | ------------ |
| 有效字符均值                     | 91.7           | 580.6          | 109.6        | 68.7          | 126.0        |
| 含标题/表格图数                  | 0/0            | 113/8          | 93/1         | 106/0         | 80/26        |
| 无正文图数                       | 25             | 67             | 9            | 91            | 20           |
| vs qwen3-vl 差异率（空=1，n=57） | .449           | .534           | .572         | .559          | .451         |
| vs qwen3-vl 差异率（非空）       | .449           | .382           | .572         | .301(n=36)    | .451         |
| 总耗时 s / 单图秒中位            | 1222.9 / 4.68  | 1177.8 / 2.97  | 690.6 / 1.61 | 413.9 / 0.81  | 67.7 / 0.29  |

## 结论（2026-12-24）

- 三臂均**不替换** v4 管线（RapidOCR+alpha 作 OCR 轨，qwen3-vl 作结构转写轨）。
- 共同硬伤：整页课件截图被版面模型判成 image/chart 块后不再 OCR → 无正文图数 9（docling）/ 91（mineru）/ 20（marker）；MinerU 另把 160 图内嵌成 `data:image/webp` base64 占位（md 体积暴涨，需剥离）。
- 质量：marker fast 最快但 OCR 噪声明显（「俺来啦」→「南来啦」）、26 图把幻灯片文字误排成 `<table>`；docling 最慢且 CER 最差（0.572）；MinerU 非空时最准（0.301）但覆盖率最低，standard/advanced 档需 torch/VLM，CPU 不现实。
- 兜底定位：docling / marker / MinerU flash 只作「无 Ollama」场景的离线纯文本页兜底（要快选 marker）。
- 肉眼并排对照：`https://github.com/VasantLong/pptx2md/blob/main/docs/research/pptx-ocr-comparison/step6/compare/README.md`（按页序每图 + 五组清洗后文本；MinerU base64 图块已省略）。

## 相关

- [[rapidocr透明底与调色板输入缺陷]]
- [[pptx课件OCR与文档解析选型]]
- [[pptx课件OCR与文档解析实测对照]]
- [[pptx课件转markdown管线]]
