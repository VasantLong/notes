---
publish: true
title: KB 公开导出与脱敏闸门
description: KB 公开词条经白名单导出到 notes，脱敏闸门拦截敏感信息
date: 2026-12-20
tags:
  - kb
  - notes
  - 数字花园
---

# KB 公开导出与脱敏闸门

把私有知识库里**已批准公开**的词条同步到公开仓库 `https://github.com/VasantLong/notes` 的 `content/kb/`，同时不把 KB 直接挂成站点构建源（边界见 `https://github.com/VasantLong/notes/blob/main/docs/adr/0002-garden-vault-is-dedicated.md`）。导航见私有 KB 的 `personal/数字花园/README.md`。

## 定位：公开仓库的外置文档

notes 可作为公开 GitHub 仓库的外置文档：仓库只保留会随代码变化的事实（代码、配置、测试、CI、最小 README 与 AGENTS 约束），设计理由、踩坑、运维流程、跨项目背景等长文本放 KB，再由白名单导出到这里，避免代码库里出现两份互相漂移的文档。仓库仍是代码/API/版本的权威来源，notes 页面是 KB 的公开快照。

- 公开 GitHub URL 可直接写；公开 GitHub 仓的本机路径在私密配置 `githubRepos` 登记后导出时自动转成 `/blob` 或 `/tree` URL（只转已跟踪且未被 gitignore 的路径，否则退出 3）。
- 不要导出其他本机绝对路径（`/home/<user>/...`）：写成公开 URL 或仓库相对路径，必要时用私密配置 `replacements` 归一化；未登记的 `~/projects/github/<owner>/<repo>` 会被通用闸门拦截。
- 命令示例里的本地产物路径（如 `node_modules`、`public/`）不要写成 `~/projects/github/<owner>/<repo>/...`：归一化会因 `.gitignore`/未跟踪退出 3；改用 `$HOME/projects/...` 或 shell 变量。
- 导出目录按 GitHub 仓库名分文件夹 `content/kb/<repo>/<文件名>.md`，不保留 KB 的 `personal/`、`work/` 等内部分类。

## 文件地图

- 导出 CLI：`https://github.com/VasantLong/notes/blob/main/scripts/import-kb.ts`（校验、映射四字段、原子写入、清理旧文件、`--check` 漂移）。
- 白名单：`https://github.com/VasantLong/notes/blob/main/scripts/kb-allowlist.json`；脱敏闸门与路径归一：`quartz/util/kb-redact.ts`、`quartz/util/kb-public-paths.ts`。
- 测试：`test/kb-redact.test.ts`、`test/kb-import.test.ts`、`test/kb-content-safety.test.ts`。
- 每周只读检查：`scripts/notes-kb-export-check.sh`（测试 `scripts/tests/notes-kb-export-check.test.sh`，units `scripts/systemd/notes-kb-export-check.service` / `scripts/systemd/notes-kb-export-check.timer`）；只跑 `--check`，漂移/失败通知人工。
- `content/kb/` 是产物，不要整目录通读或手改。

## 白名单与每周流程

- 真相源：`~/projects/pi-sync/knowledge-base/`；公开站点：<https://notes.vasantlong.de5.net>。
- 每条白名单：`path`（相对 KB 根的 `.md`，不能绝对路径或越出 KB）+ `repo` 或 `to` 二选一（不能同时或都缺）+ 可选 `tags`。`repo` 只能含字母数字与 `._-`，导出到 `content/kb/<repo>/<源文件名>.md`，标签固定先 `kb` 再仓库名再追加 `tags`；`to` 显式给 `content/kb/` 下目标（如 `general/通用.md`）。多个条目落到同一目标路径会以退出 2 失败。从白名单移除条目后下次导出会删对应文件。

1. **维护白名单**：只放已批准公开的词条，增删都改这里。
2. **准备私密脱敏配置**（可选但建议）：放在公开仓之外，例如 `~/projects/pi-sync/.notes-kb-redactions.json`（600），pi-sync `.gitignore` 用 `.notes-kb-*.json` 忽略，用 `git -C ~/projects/pi-sync check-ignore -v .notes-kb-redactions.json` 验证。未传 `--redactions` 时 CLI 自动读取 KB 父目录的 `.notes-kb-redactions.json`（显式参数优先）。没有配置时通用敏感闸门仍生效。
3. **导出**：`npx tsx scripts/import-kb.ts --kb ~/projects/pi-sync/knowledge-base`（自动加载父目录脱敏配置）；`--dry-run` 只看计划，`--check` 只查漂移。
4. **校验**：`--check`、`npm run check:entries`、`npm run check`、`npm test`、`npx quartz build`。
5. **人工审核** `git diff content/kb` 后才提交；minihub 周日 18:30 timer 只跑只读 `--check` 并通知人工，不自动 commit/push 公开仓。

## 脱敏配置与通用闸门

配置 JSON 字段：

- `replacements`：全局字面替换（如 `{"真实主机名":"minihub.example.com"}`）。
- `entries`：按词条相对路径的二次替换（如 `{"personal/数字花园/某词条.md":{"某私密词":"公开替代表述"}}`）。
- `forbid`：字面黑名单（大小写不敏感）。
- `githubRepos`：可选数组，每项 `root`（`~/...` 或绝对路径，重复即配置错误）、`url`（只接受 `https://github.com/<owner>/<repo>`）、`ref`（默认 `main`，非法字符即配置错误）；未知字段退出 2。

执行顺序：`replacements` 全局替换 → `entries[相对路径]` 词条替换 → `githubRepos` 把公开仓已跟踪且未被忽略路径转 GitHub URL（文件 `/blob`、目录 `/tree`、仓库根为仓库 URL）→ 构建四字段/格式化 → 通用敏感闸门。

通用闸门（`quartz/util/kb-redact.ts`）始终拦截：令牌/私钥块（`sk-`、`ghp_`、`github_pat_`、`xox…`、`AKIA…`、`BEGIN … PRIVATE KEY`）；tailnet MagicDNS 主机名（`*.ts.net`）；非白名单域名邮箱（`github.com`、`users.noreply.github.com`、`example.com/org/net` 放行）；含用户名的本机路径（`/home/<user>`、`/Users/<user>`、`C:\Users\<user>`）；未归一化的 `~/projects/github/<owner>/<repo>`；非回环、非文档保留段的 IPv4（回环 `127.0.0.0/8`、`192.0.2.0/24`、`198.51.100.0/24`、`203.0.113.0/24` 与公共 DNS/GitHub Pages IP 放行）；`forbid`。命中会打印 `L行:列 [规则] 说明 -> 命中文本`，先改源词条或私密配置，不要绕过闸门。

## 导出映射与退出码

| KB 字段                        | 站点条目                                    |
| ------------------------------ | ------------------------------------------- |
| `summary`                      | `description`（必填，≤80 字，超出即失败）   |
| `as_of`                        | `date`（必须 YYYY-MM-DD）                   |
| 正文 H1                        | `title`；没有 H1 时回退文件名并去掉序号前缀 |
| `repo` + `tags`                | 固定加 `kb`、仓库名后的标签列表             |
| `publish`                      | 固定 `true`                                 |
| `aliases` / `kind` / `summary` | 不导出                                      |

正文保留原 Markdown，最后用仓库 prettier 配置格式化（保证 `npm run check` 通过、`--check` 稳定）。wikilink 按站点最短路径解析；目标 stem 或别名既不在导出集合、也不在 `content/` 现有词条时，导出直接失败（退出 3），不写任何文件。

| 退出码 | 含义                                                                                                                |
| ------ | ------------------------------------------------------------------------------------------------------------------- |
| 0      | 导出成功；`--check` 表示内容无漂移                                                                                  |
| 1      | `--check` 检测到漂移（待写入或待清理）                                                                              |
| 2      | 用法/配置错误（参数、白名单/脱敏 JSON、`repo`/`to` 与 `githubRepos` 校验、路径越界、目标冲突、KB 目录不存在）       |
| 3      | 内容错误（白名单文件缺失、空文件、字段不全、路径归一化失败、敏感模式命中、wikilink 目标未随导出发布）；不写任何文件 |

## 常用命令

```bash
# 只看计划，不写文件
npx tsx scripts/import-kb.ts --kb ~/projects/pi-sync/knowledge-base --dry-run

# 检查漂移（自动加载父目录 .notes-kb-redactions.json；显式 --redactions 优先）
npx tsx scripts/import-kb.ts --kb ~/projects/pi-sync/knowledge-base --check
```

## 附件与可读性表达

- 导出只拷贝白名单内的 `.md`，**不拷贝附件**；通用脱敏闸门只扫文本，二进制图片会绕过。公开词条不要用截图表达：可读性用 `> [!failure]` / `[!danger]` / `[!warning]` callout 放报错原文，`mermaid` 画因果链（示例见 [quartz-插件升级产物回归](quartz-插件升级产物回归.md)）。
- 确需图片先补管道：`import-kb.ts` 拷贝并映射引用附件、二进制人工脱敏、单图 ≤200 KB / 单条 ≤2–3 张；KB 侧放 `knowledge-base/assets/<词条slug>/`，正文用相对 md 链接 `![说明](../assets/…/x.png)`（`![[…]]` 会被 `E_WIKILINK_OUTSIDE` 拦）；`kb-lint` 已检查 `E_ORPHAN_ASSET` 与 `W_ASSET_SIZE`。

## 相关

- [[obsidian笔记晋升条目契约]]
- [[quartz-探索树默认展开]]
