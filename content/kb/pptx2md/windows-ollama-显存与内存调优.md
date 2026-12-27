---
publish: true
title: Windows 宿主 Ollama 显存/内存调优（RTX 4060 8GB）
description: Windows 端 Ollama 显式 mmap 与 KV 量化等显存内存调优
date: 2026-12-26
tags:
  - kb
  - pptx2md
  - windows
  - ollama
---

# Windows 宿主 Ollama 显存/内存调优（RTX 4060 8GB）

**What**：Windows 原生 Ollama 0.40.22 在 8GB 显存下的五项配置：API options `use_mmap: true` 覆写默认禁 mmap，加四个 Ollama 环境变量（KV q8_0、Flash Attention、keep-alive 5m、单模型驻留）。
**Why / When**：Ollama 0.40.22 在 windows+cuda 默认禁 mmap，llama-server 私有内存飙到 16.25GB、FreeRAM 只剩 2.7GB，视觉请求还在 CPU 上跑（GPU 0–3%）；调优后 Private 降 7.5GB、GPU 97–100%。
**Where**：脚本与 runbook 在 `~/tmp/pi-sync/ollama-tuning/`（非仓内），Windows 备份在 `%USERPROFILE%\tmp\ollama-tuning\backups\<ts>\`。

## 配置项

| 层                         | 配置                         | 作用                                                                |
| -------------------------- | ---------------------------- | ------------------------------------------------------------------- |
| API options                | `"use_mmap": true`           | 覆写 windows+cuda 默认的 `--load-mode none`（唯一开关，无 env/CLI） |
| 用户 env + VBS PROCESS env | `OLLAMA_KV_CACHE_TYPE=q8_0`  | KV cache 量化，省 ~270MB 显存，足以让 mmproj 留 GPU                 |
| 同上                       | `OLLAMA_FLASH_ATTENTION=1`   | runner 出现 `--flash-attn on`                                       |
| 同上                       | `OLLAMA_KEEP_ALIVE=5m`       | 空闲 5 分钟卸载模型，释放显存                                       |
| 同上                       | `OLLAMA_MAX_LOADED_MODELS=1` | 一次只驻留一个模型                                                  |

- 启动器改动：`%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\ollama-serve.vbs` 用 `sh.Environment("PROCESS")` 显式设 5 个变量（含 `OLLAMA_MODELS`）再隐藏启动 `D:\scoop\shims\ollama.exe serve`——从旧会话拉起的进程读不到新用户 env（见 windows-scoop-迁移与运维）。
- 改完 `ollama stop` + 结束旧 `ollama.exe` / `llama-server.exe` + `wscript` 重新拉起，轮询 `http://127.0.0.1:11434/api/version`。

## 实测（2026-12-23，qwen3-vl:8b-instruct-q4_K_M）

| 指标                 | 调优前                                                   | 调优后                                                                           |
| -------------------- | -------------------------------------------------------- | -------------------------------------------------------------------------------- |
| runner 参数          | `--load-mode none --flash-attn auto --no-mmproj-offload` | `--cache-type-k q8_0 --cache-type-v q8_0 --flash-attn on`（mmap、mmproj 上 GPU） |
| llama-server Private | 16.25GB                                                  | 7.0–7.5GB                                                                        |
| Windows FreeRAM      | 2.7–8.75GB                                               | 13.7GB                                                                           |
| 图片请求             | GPU 0–3%，CPU 12–16 核                                   | GPU 97–100%，CPU 峰值 8.6 核，46.2 tok/s                                         |
| `ollama ps`          | —                                                        | 100% GPU，约 5.56GB（含 mmproj）                                                 |

## 模型 tag 与并发约束（2026-12-24 实测，pptx2md 管线）

- **视觉模型必须用 `qwen3-vl:8b-instruct-q4_K_M`**：`qwen3-vl:8b` tag 是 thinking 变体，`think:false` 不生效，返回内容会被 thinking 吃光。
- 视觉请求 2 并发约 7s/图最优；4 并发更慢（约 40s/4 图）。单张 1000px 图 prompt 约 1100 tokens、prefill 约 13s。
- **文本模型 `qwen3:8b` 必须单路**：并发 2 路会把宿主 Ollama/llamacpp 卡死（请求挂起、`/api/ps` 仍显示模型已加载、GPU 空闲），须 `Stop-Process ollama` 后重启 serve。
- 口径 owner：`https://github.com/VasantLong/pptx2md/blob/main/tools/pptx2md/README.md`；对照数据在 `https://github.com/VasantLong/pptx2md/tree/main/docs/research/pptx-ocr-comparison`。

## 判读与风险

- 看 `Win32_Process` 里 llama-server 命令行即可判定：出现 `--load-mode none` = mmap 没生效；出现 `--no-mmproj-offload` = 显存余量不足的自动降级（日志 `retryWithMMProjCPUOffload`），不影响正确性。
- 显存余量很紧（加载后 ~7.6–7.7 / 8.19GB，剩 ~0.5GB）：桌面程序多占显存就可能让 mmproj 回落 CPU；图片并发高报 OOM 时先 `ollama stop` 再关占显存程序。
- 其他客户端调同一模型不带 `use_mmap: true` 会触发一次 runner reload（~10s）；统一带上。
- 客户端脚本（`https://github.com/VasantLong/pptx2md/blob/main/tools/pptx2md/pptx2md_final.py`）已同步加 `use_mmap: True`、`keep_alive` 改 5m。
- 回滚：`99-rollback-ollama.ps1`（恢复 VBS + 删新 env + 重启）、`04b-pptx2md-rollback.py`（pptx2md）。

## 相关

- [[pptx课件转markdown管线]] — 用这套 Ollama 的视觉模型客户端
- wslconfig-内存上限 — 配套把 WSL 内存上限降到 16GB，把主机内存让给 Ollama
- windows-scoop-迁移与运维 — Ollama 安装位置、模型目录与 VBS 启动器
