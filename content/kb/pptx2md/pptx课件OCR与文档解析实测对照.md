---
publish: true
title: PPTX 课件 OCR 与文档解析实测对照（步骤 2–5）
description: 课件 OCR 候选（RapidOCR/PP-OCRv5/PaddleOCR-VL 1.8）同一样本实测对照
date: 2026-12-26
tags:
  - kb
  - pptx2md
  - PPTX
  - OCR
---

# PPTX 课件 OCR 与文档解析实测对照（步骤 2–5）

**What**：在 `https://github.com/VasantLong/pptx2md/tree/main/docs/research/pptx-ocr-comparison/bench` 与 `https://github.com/VasantLong/pptx2md/tree/main/docs/research/pptx-ocr-comparison/vl-arm`（归档自 `~/tmp/course-docs/`）样本（第一章 电子商务安全 + 第二章 网络营销-1，234 唯一图）上对 RapidOCR v4、PP-OCRv5、PaddleOCR-VL 1.8 的实测数据与取舍。方案背景见 [选型词条](pptx课件OCR与文档解析选型.md)。

## 步骤 4 决策（不换引擎）

- 维持 RapidOCR 1.4.4，只在 `ocr_bytes()` 入口把 RGBA/LA/P 合成白底再送 OCR；`ocr_cache.json` 升 v2 整体重算。落地提交 course-docs `e4976d2`；收尾全量重跑落地 `71e0104`（2026-12-24）：15 课件 ocr_cache v2 全重算（1140 图）、新增 11 次 VL 调用（vl_cache 222→228），3 章补回 19 张透明底图（网络营销-1 91→99、-2 45→53、-4 32→35），第二章 电子商务模式 raw 不变，其余章节文本小幅变化；第一章保留 qwen3:8b 润色版不覆盖，第二章电子商务模式润色稿存档 tag `archive/ch2-polish-wip`。
- 依据：样本 234 张里 103 张是「RGB 全 0、内容只在 alpha 通道」的透明底截图，原管线几乎 0 检出；白底合成后有效字符 17128→20534（+20%），need_vl 结构触发 45→37 图。
- PP-OCRv5（server_rec）：字符量与 v4+alpha 基本持平（223/234 相当），唯一优势是 need_vl 结构触发 37→31，但单图 CPU 中位耗时 3.2×（0.82→2.66s）+ 新依赖 paddlepaddle + 需 `enable_mkldnn=False`，置信分数标定也不同（0.80 vs 0.87，阈值 0.88 需重标）→ 不值。
- `ppocrv5_mobile`（中位 1.86s/图）质量更差（vs-vl 0.466 vs 0.448）→ 弃。

## 引擎对照（步骤 2/3，234 图）

| 指标                   | rapidocr | +alpha | v5_server | v5_mobile |
| ---------------------- | -------- | ------ | --------- | --------- |
| kept / dropped         | 189/50   | 197/42 | 192/47    | 190/49    |
| 有效字符均值           | 90.6     | 104.3  | 105.6     | 106.5     |
| clean 丢弃行占比       | .680     | .496   | .773      | .771      |
| 平均置信               | .873     | .882   | .832      | .815      |
| need_vl 图/页          | 52/49    | 45/42  | 53/48     | 63/59     |
| need_vl 结构触发图/页  | 45/44    | 37/37  | 31/30     | 36/35     |
| vs qwen3-vl 文本差异率 | .546     | .449   | .448      | .466      |
| 单进程秒/图 median     | 0.82     | ≈0.82  | 2.66      | 1.86      |

完整表在 `https://github.com/VasantLong/pptx2md/blob/main/docs/research/pptx-ocr-comparison/bench/report.md`；样本复算与仓库 `reports/*.report.json` 一致。

## 环境坑（2026-12-24 实测）

- **PaddleOCR 3.x 依赖链**：只装 `paddleocr==3.8.0` 缺 `paddlepaddle` → `Engine 'paddle_static' is unavailable`；补 `paddlepaddle==3.3.1` 后报 `NotImplementedError: ConvertPirAttribute2RuntimeAttribute ... onednn_instruction.cc`，需 `PaddleOCR(..., enable_mkldnn=False)`（VL 臂同理走 `PADDLE_PDX_ENABLE_MKLDNN_BYDEFAULT=false`）。
- **v5 零检出不是分辨率**：det 默认 `limit_side_len=736` / `limit_type=max`，调 1536/1920 或降阈值对零检出图无改善——根因是透明底 alpha（见 [rapidocr透明底与调色板输入缺陷](rapidocr透明底与调色板输入缺陷.md)），先白底合成再谈分辨率。
- **置信阈值要重标**：v4 平均置信 0.873、v5 0.803；主管线 `avg_score < 0.88` 只对 v4 标定，换 v5 不重标反而让 need_vl 从 52 涨到 53。
- **manifest 抽图正则**：`\s` 写成双反斜杠导致空白没剔，边界页 `s116_1` 漏 1 例（已修，归档已含修正结果）。

## 步骤 5：PaddleOCR-VL 1.8 臂

部署：Docker 镜像 `paddleocr-genai-vllm-server:paddleocr3.8-nvidia-gpu-vllm0.19.0`（百度 registry 拉层 → `docker load`）；`--gpus all -p 127.0.0.1:8118:8080`，挂 `vl-arm/cache`（未入仓）到 `~/.paddlex（容器内 paddleocr 用户）`，模型 `PaddleOCR-VL-1.8-0.9B` 走 BOS（1.8GB）；vLLM 后端配置 `gpu-memory-utilization 0.7` + `kv-cache-memory-bytes 2GiB` + `max-model-len 8192` + `api-server-count 1`（默认 kv 4GiB 装不下）。首次启动（下载+解压+torch compile）约 2.5 分钟。
宿主：`uv run --with 'paddleocr==3.8.0' --with 'paddlex[ocr,genai-client]==3.8.0' --with 'paddlepaddle==3.3.1' --python 3.11`，`PaddleOCRVL(vl_rec_backend='vllm-server', vl_rec_server_url='http://127.0.0.1:8118/v1', use_doc_orientation_classify=False, use_doc_unwarping=False, use_ocr_for_image_block=True)`；layout（PP-DocLayoutV4）走 CPU，需 `PADDLE_PDX_ENABLE_MKLDNN_BYDEFAULT=false` 绕 PIR/oneDNN 报错；缺 `paddlex[ocr]` 报 DependencyError、缺 `genai-client` 报 plugin unavailable。

| 指标                   | 实测                                                                                  |
| ---------------------- | ------------------------------------------------------------------------------------- |
| 总/mean/median/p90/max | 1177.9s / 5.03s / 2.97s / 18.3s / 76.7s（234 图，单进程顺序）                         |
| 显存                   | 模型 1.82GiB + KV 2GiB；nvidia-smi 6.7GB/8.2GB（含桌面 1.6GB）                        |
| 有文本图数（≥10 字）   | 196/234                                                                               |
| alpha 影响             | raw RGBA 小图 0 块；白底合成后 101/105 有用 → VL 也必须先合成 alpha                   |
| 块标签分布             | text 454 / image 270 / paragraph_title 190 / figure_title 27 / table 10 / doc_title 4 |
| markdown 结构          | 含 `###` 标题 20 图、`<table>` 8 图、`<img>` 占位 151 图                              |

质量结论：

- **默认 `use_ocr_for_image_block=False` 对课件截图不可用**：整图判成 image 块的页（探针 728x264 流程图）输出 0 文本、只剩 img 占位；开 `True` 后 image 块才进 VLM。
- **文本块精度好**：52 张 qwen 参照图里，VL 纯文本块 12 张与 qwen 文本差异率中位 0.12；整图 image 块页则无法替代 qwen 的结构转写（CER 中位 0.54；VL/qwen 长度比中位 0.73——qwen 加标题与流程语义，VL 只给扁平标签串）。
- **碎片页（rapidocr+alpha 结构触发 37 图）**：VL 34/37 给出 ≥10 字（均 51.5 字），26 张有文本块、25 张判为 image 块；与 rapidocr+alpha 差异率 0.254、与 qwen 参照 0.47。标签读得更准（如 tom的公钥 vs rapidocr 的 Aiew），但仍是扁平行序串、无箭头/流程语义——与现有管线痛点相同。
- **润色返工**：行内重复（dup line ratio 均 0.07，26 图 >0.2）、image 块 `<div>` 包裹与 `<img>` 占位需剥离；替代不了章节级 qwen3:8b 润色。

结论：不替换现有 VL 轨（qwen3-vl 仍负责 222 张结构转写）；PaddleOCR-VL 1.8 作「离线/无 Ollama」候选，前提是 alpha 预合成 + `use_ocr_for_image_block=True` 且接受扁平输出。步骤 6（docling/MinerU/marker 三臂与五臂汇总结论）见 [整页文档解析对照](pptx课件整页文档解析对照.md)。

## 相关

- [[rapidocr透明底与调色板输入缺陷]]
- [[pptx课件OCR与文档解析选型]]
- [[pptx课件整页文档解析对照]]
- [[pptx课件转markdown管线]]
