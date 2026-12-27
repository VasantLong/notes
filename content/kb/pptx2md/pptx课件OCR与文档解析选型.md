---
publish: true
title: PPTX 课件 OCR 与文档解析选型
description: 课件 OCR/文档解析选型：模型候选、部署落点与对比顺序
date: 2026-12-26
tags:
  - kb
  - pptx2md
  - PPTX
  - OCR
---

# PPTX 课件 OCR 与文档解析选型

**What**：课件转 Markdown 管线（kb `infrastructure/pptx课件转markdown管线.md`）换 OCR 引擎的选型结论与顺序：先试 PP-OCRv5（CPU，只替换 `ocr_bytes()`），PaddleOCR-VL 1.8 与 docling/MinerU/marker 同轮作 VL/整页解析对照臂；Python 工具落 WSL，Ollama 只留 qwen3-vl，1.8 的 vLLM 走 Docker。
**Why**：RapidOCR 1.4.4 实为 PP-OCRv4 ONNX；8GB 显存被 qwen3-vl 占 5.56GB，不能再给 OCR 加 GPU；除杂靠 `clean_ocr_lines` + qwen3:8b 润色，换引擎只能降 `need_vl` 与返工。
**Where**：管线 `https://github.com/VasantLong/pptx2md/blob/main/tools/pptx2md/pptx2md_final.py`（`ocr_bytes`/`ocr_input_bytes()`；缓存 `ocr_cache.json` 1140 图 / `vl_cache.json` 222 图，1069 张保留图约 20%）；对照脚手架归档在 `https://github.com/VasantLong/pptx2md/tree/main/docs/research/pptx-ocr-comparison`。

## 基线（2026-12-24 实测）

- GPU RTX 4060 Laptop 8GB（8188MiB，桌面占 ~1GB）；`qwen3-vl:8b-instruct-q4_K_M` 常驻 5.56GB，`OLLAMA_MAX_LOADED_MODELS=1`。
- WSL：内存上限 16GB（可用 13Gi）、swap 10Gi、根盘 918GB 空闲；`/dev/dxg` 可见 GPU；系统 `python3` 3.14（PaddleOCR 走 `uv --python 3.11`）；`~/.cache/huggingface` 空。
- RapidOCR 1.4.4 默认加载 `ch_PP-OCRv4_det_infer.onnx` / `ch_PP-OCRv4_rec_infer.onnx` / `ch_ppocr_mobile_v2.0_cls`。
- Docker Desktop 29.9.3 已启动：容器内 GPU 可见（透传 OK，空闲 6653MiB）；`-p` 端口 WSL 可达；`--network host` 访问不到宿主 loopback；Docker Hub 与 HF 不可达，百度 registry 可达（1.8 vLLM 镜像 9.7GB），BOS 可达。

## 候选与分工

| 候选                                        | 角色                                     | 关键事实                                                                                                                                                                                        |
| ------------------------------------------- | ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PP-OCRv5 `mobile_det` + `server_rec`（CPU） | **主试**（换 OCR 引擎）                  | det 4.7MB/79.0%，rec 81MB/86.38%（`mobile_rec` 16MB/81.29% 基线）；只改 `ocr_bytes()`                                                                                                           |
| PaddleOCR-VL 1.8                            | **VL 轨对照**（替换 qwen3-vl 那 222 张） | PaddleOCR 3.8.0 默认管线：PP-DocLayoutV4 + 0.9B VLM + `restructure_pages` 后处理；OmniDocBench v1.6 97.44；官方 vLLM 镜像约需 ~10GB 显存（`gpu-memory-utilization` 可降 0.3），8GB 卡仅串行可行 |
| docling / MinerU / marker                   | 整页解析对照臂                           | Python + HF 权重，装 WSL；与 1.8 同一轮，不另开一轮                                                                                                                                             |
| PaddleOCR-VL GGUF Q4（社区）                | 仅区域识别                               | 缺 layout/后处理，不能当完整管线                                                                                                                                                                |

## 部署落点：WSL vs Windows vs Docker

- **Windows 原生 Ollama** 只保留 qwen3-vl（已调优的 5.56GB 服务，WSL 经 `127.0.0.1:11434` 调用）。
- **docling / MinerU / marker / PP-OCRv5 落 WSL**（uv 环境）。pip 装 vLLM 要自拖 torch+CUDA（WSL 无 CUDA toolkit），不划算。
- **PaddleOCR-VL 1.8 走 Docker vLLM**：容器跑官方 `paddleocr-genai-vllm-server:paddleocr3.8-nvidia-gpu-vllm0.19.0`（`--gpus all -p 127.0.0.1:8118:8118`），宿主 `uv run --with paddleocr==3.8.0` 跑 `doc_parser --vl_rec_backend vllm-server --vl_rec_server_url http://127.0.0.1:8118/v1`（layout/客户端 CPU，不装 paddlepaddle-gpu/vllm）；权重走 BOS。
- 8GB 显存单点：任何 GPU 臂开跑前 `ollama stop qwen3-vl:8b-instruct-q4_K_M`，串行不并行。
- WSL 内存若不够（16GB 上限），按 kb `infrastructure/wslconfig-内存上限.md` 回 18–20GB（改 `%USERPROFILE%\.wslconfig` 后 Windows 终端 `wsl --shutdown`）。

## 对比顺序（2026-12-24 全部完成）

| 序  | 步骤                                                                                                                                                                                                                              | 执行位置              | 产出 / 验收                                                                                                                         |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| 0   | 环境核对：`nvidia-smi`、`/api/ps`、`free -h`；内存吃紧才调 `.wslconfig`（Win 终端 `wsl --shutdown`）                                                                                                                              | WSL / Win             | 已过（2026-12-24：空闲 6885MiB / 13Gi，Docker GPU OK）                                                                              |
| 1   | 对照脚手架（已归档进 `https://github.com/VasantLong/pptx2md/tree/main/docs/research/pptx-ocr-comparison`），样本 = 第一章（VL=0）+ 第二章 网络营销-1（VL=29）；写独立 `ocr_cache.v5.json`（带 `engine/model` 字段，不动现有缓存） | WSL                   | 样本集 + 脚本 + 独立缓存                                                                                                            |
| 2   | RapidOCR（PP-OCRv4）基线：`clean_ocr_lines` 后有效字符/噪声行、字准率、`need_vl` 命中页数、CPU 秒/图                                                                                                                              | WSL                   | 基线表                                                                                                                              |
| 3   | PP-OCRv5 对照：`uv run --with paddleocr --python 3.11 …`（`mobile_det`+`server_rec` 主试、`mobile_rec` 速度基线），适配只写 `ocr_bytes()`                                                                                         | WSL                   | v5 vs v4 对照表                                                                                                                     |
| 4   | 决策：v5 显著降 `need_vl`/返工 → 换 PaddleOCR(CPU)、pin 模型名、缓存版本化，走分支 + 只读 `code-reviewer`（Standards 轴）；否则维持 RapidOCR                                                                                      | WSL（course-docs 仓） | 已过：不换引擎，只做 alpha 白底合成 + ocr_cache v2（course-docs e4976d2），全量重跑复算落 `71e0104`                                 |
| 5   | PaddleOCR-VL 1.8 臂：先 `ollama stop …`；Docker 起 vLLM server（`-p 127.0.0.1:8118:8118`，`gpu-memory-utilization` 0.3–0.6），宿主 `uv run --with paddleocr==3.8.0 doc_parser`；比碎片页重建质量、润色返工、显存/耗时             | Win → Docker → WSL    | 已过（2026-12-24）：见 [实测对照](pptx课件OCR与文档解析实测对照.md)                                                                 |
| 6   | docling / MinerU / marker 同轮跑同样本（权重走 HF/镜像），出五臂统一结论表                                                                                                                                                        | WSL                   | 已过（2026-12-24）：三臂均不替换 v4，仅作无 Ollama 离线纯文本页兜底；配方与五臂表见 [整页文档解析对照](pptx课件整页文档解析对照.md) |
| 7   | 收尾：结论回写管线词条与本词条，`kb-health --strict` + commit/push；Engram 更新 `course-docs/pptx-ocr-docparse-selection`                                                                                                         | WSL / pi-sync         | 已过（2026-12-24）：结论回写三份词条 + Engram，kb-health --strict OK                                                                |

## 约束与坑

- PaddleOCR 3.x API 变（`predict()` 返 `rec_texts`/`rec_scores`/`rec_polys`）：适配只写在 `ocr_bytes()`，保持 `{text, score, x, y, x1, x2, y1, y2}` 形状。
- 别开 `use_doc_orientation_classify` / `use_doc_unwarping`（截图不歪，白烧 CPU）；`use_textline_orientation` 只在歪标签样本试。
- 依赖进 uv 可选组或一次性 `uv run --with`，不污染主管线 `uv.lock`。
- 1.8 的 `restructure_pages` 只做文档内跨页重排，替代不了章节级 qwen3:8b 润色。
- 视觉模型并发约束与模型 tag 见 [windows-ollama-显存与内存调优](windows-ollama-显存与内存调优.md)；长任务后台 + 30–45s 轮询。
- Docker Hub / HF 本机不可达：镜像只用百度 registry，权重走 BOS 或 hf-mirror。

## 相关

- [[pptx课件OCR与文档解析实测对照]]
- [[pptx课件整页文档解析对照]]
- [[pptx课件转markdown管线]]
- [[rapidocr透明底与调色板输入缺陷]]
- [[windows-ollama-显存与内存调优]]
- wslconfig-内存上限
- wsl-windows-包管理与uv
