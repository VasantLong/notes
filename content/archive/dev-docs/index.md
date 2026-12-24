---
publish: true
title: dev-docs 归档
description: 已归档的 dev-docs 旧文档：WSL2 开发环境与技术笔记，步骤可能落后。
date: 2026-08-14
tags:
  - archive
  - dev-docs
archive: true
source: https://github.com/VasantLong/dev-docs
snapshot: 2026-08-14
---

> [!info] 归档快照（2026-08-14）
> 本目录是旧 [dev-docs](https://github.com/VasantLong/dev-docs) 仓库的归档副本：正文保持原样、不再更新，步骤可能已落后，仅作历史参考。

# dev-docs

WSL2 开发环境配置指南与技术文档集合。

## 快速入门

- [WSL2 开发环境全流程配置指南](WSL2%20开发环境全流程配置指南.md) — WSL2 从安装到全栈开发的完整配置流程（Docker、VS Code、Git、Python、Node.js、Claude Code 等）

## 环境配置

- [Zsh + Starship](zsh-starship.md) — Zsh + Starship + 插件，终端美化与跨平台统一配置
- [PowerShell 7 升级](wsl2.md) — Win 端 PowerShell 版本升级
- [Windows.old 清理](Windowsold.md) — 通过磁盘清理工具删除 Windows.old 释放磁盘空间
- [Apple Mobile Device Support](Apple%20Mobile%20Device%20Support.md) — windows 连接 Apple 设备驱动

## 开发工具

- [Docker Desktop 安装](docker.md) — Windows 上 Docker Desktop 安装、汉化、镜像配置与避坑指南
- [GitHub SSH 配置](github.md) — 通过 HTTPS 端口 443 连接 GitHub SSH
- [CUDA Docker 镜像](cuda.md) — NVIDIA CUDA Docker 镜像部署参考链接
- [Win → WSL 文件迁移](dev.md) — Windows 文件迁移到 WSL 的方法
- [SQL Server 自启管理](sqlserver.md) — 阻止 SQL Server 开机自启占用内存
- [Typora + Markdown 入门](Typora_Markdown入门.md) — Markdown 语法笔记与编辑器推荐

## 项目

- [GoMusic](go.md) — Go 音乐项目（docker-compose 构建运行）

## 环境

| 项目 | 说明                                 |
| ---- | ------------------------------------ |
| 系统 | WSL2 (Linux on Windows)              |
| 用途 | 开发环境配置参考、故障排查、技术备忘 |

## 已知问题（继承自原仓库）

- `dev.md` 引用的 `assets/image-20260519194515677.png` 在原仓库即缺失。
- `sqlserver.md` 的截图指向 Windows 本机 Typora 绝对路径，站点上无法显示。
