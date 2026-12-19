# 从知识库导出可公开词条

> 真相源是私有知识库（本机 `~/projects/pi-sync/knowledge-base/`）。花园库只接收**白名单里审批过的词条快照**，不把 KB 当构建源；审核与脱敏在导出时完成。设计边界见 [adr/0002-garden-vault-is-dedicated.md](../adr/0002-garden-vault-is-dedicated.md)。

## 定位：公开仓库的外置文档

notes 可以作为公开 GitHub 仓库的外置文档：仓库里只保留会随代码变化的事实（代码、配置、测试、CI、最小 README 与 AGENTS 约束），设计理由、踩坑、运维流程、跨项目背景等长文本放 KB，再由白名单导出到这里，避免代码库里出现两份互相漂移的文档。仓库仍是代码/API/版本的权威来源，notes 页面是 KB 的公开快照。

- 公开 GitHub 仓库地址（如 `https://github.com/VasantLong/notes`）可以直接写。
- 指向公开 GitHub 仓的本机路径（如 `~/projects/github/notes/scripts/promote.ts`）在私密脱敏配置的 `githubRepos` 里登记仓库根与 URL 后，导出时自动转成 `https://github.com/<owner>/<repo>/blob/<ref>/<path>`（目录用 `tree`，仓库根转成仓库 URL）；只转换已被该仓跟踪、且未被 `.gitignore` 忽略的路径，否则按内容错误退出 3。
- 不要导出其他本机绝对路径（`/home/<user>/...`）：写成公开 URL 或仓库相对路径，必要时通过私密脱敏配置的 `replacements` 归一化；未登记的 `~/projects/github/...` 会被通用闸门拦截。
- 导出目录按 GitHub 仓库名分文件夹：`content/kb/<repo>/<文件名>.md`，不保留 KB 的 `personal/`、`work/` 等内部分类。

## 文件地图

| 文件                                                                                   | 职责                                                                    |
| -------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `scripts/import-kb.ts`                                                                 | 白名单导出 CLI：校验、映射四字段、原子写入、清理旧文件、漂移 `--check`  |
| `scripts/kb-allowlist.json`                                                            | 已批准公开的 KB 词条清单（`path` + `repo`/`to` + 可选 `tags`）          |
| `quartz/util/kb-redact.ts`                                                             | 脱敏配置与通用敏感模式闸门（令牌、tailnet、邮箱、本机路径、IP、forbid） |
| `quartz/util/kb-public-paths.ts`                                                       | 公开 GitHub 仓本机路径归一化为 `/blob` 或 `/tree` URL                   |
| `test/kb-redact.test.ts` / `test/kb-import.test.ts` / `test/kb-content-safety.test.ts` | 闸门、导出 CLI 与 `content/kb` 产物安全/契约测试                        |

改动前先按上表定位到单个文件并读相关切片；`content/kb/` 是产物，不要整目录通读。

## 每周流程

1. **维护白名单**：`scripts/kb-allowlist.json` 只放已批准公开的词条；新增/删除都改这里。
2. **准备私密脱敏配置**（可选，但建议有）：放在公开仓之外，例如 `~/projects/pi-sync/.notes-kb-redactions.json`，并用私有仓的忽略规则挡住（pi-sync `.gitignore` 已含 `.notes-kb-*.json`，用 `git -C ~/projects/pi-sync check-ignore -v .notes-kb-redactions.json` 确认命中）。需要转换公开 GitHub 仓本机路径时，在其中的 `githubRepos` 登记仓库根、GitHub URL 与 `ref`。没有配置文件时通用敏感模式闸门仍生效。
3. **导出**：

   ```bash
   npx tsx scripts/import-kb.ts --kb ~/projects/pi-sync/knowledge-base \
     --redactions ~/projects/pi-sync/.notes-kb-redactions.json
   ```

   脚本会写入/更新 `content/kb/`，并清掉不在白名单里的旧文件。任何一条校验失败都**不写任何文件**，退出码非 0 时先处理报错。

4. **校验**：

   ```bash
   npx tsx scripts/import-kb.ts --kb ~/projects/pi-sync/knowledge-base \
     --redactions ~/projects/pi-sync/.notes-kb-redactions.json --check
   npm run check:entries
   npm run check
   npm test
   npx quartz build
   ```

   `--check` 退出 1 表示 `content/kb/` 与当前 KB/白名单不一致（有待写入或待清理）。`quartz build` 的诊断若出现 `N links … not on the site`，提交说明里要写明是哪几条（白名单内的互链要一起导出）。

5. **人审并发布**：看 `git diff content/kb`，确认公开内容没有隐私后再提交；推送 `main` 才会触发部署（见 [deploy.md](deploy.md)）。

## 白名单

`scripts/kb-allowlist.json`：

```json
{
  "entries": [
    {
      "path": "personal/数字花园/quartz-探索树默认展开.md",
      "repo": "notes",
      "tags": ["数字花园"]
    }
  ]
}
```

- `path`：相对 KB 根的 `.md` 路径，不能是绝对路径或越出 KB。
- `repo`：GitHub 仓库名，导出到 `content/kb/<repo>/<源文件名>.md`，并自动作为标签加入（固定标签 `kb` 之后）。只能包含字母、数字和 `._-`，不能带路径分隔符。
- `to`：与 `repo` 二选一，显式指定 `content/kb/` 下的目标相对路径（例如跨仓库通用文档 `general/通用.md`）。`repo` 与 `to` 不能同时提供或都缺省。
- 多个白名单条目落到同一个目标路径属于配置错误，导出会失败并退出 2。
- `tags`：可选；导出时固定加 `kb`，有 `repo` 时再加仓库名，最后追加这里的标签。
- 从白名单移除条目后，下次导出会删除 `content/kb/` 里对应文件；不要手改 `content/kb/` 下的文件（它是生成物）。

## 脱敏配置（私有，不进公开仓）

`--redactions` 指向的 JSON 只存在本机/私有仓，不能提交到本仓：

```json
{
  "replacements": { "真实主机名": "minihub.example.com" },
  "entries": {
    "personal/数字花园/某词条.md": { "某私密词": "公开替代表述" }
  },
  "forbid": ["内部代号"],
  "githubRepos": [
    {
      "root": "~/projects/github/notes",
      "url": "https://github.com/VasantLong/notes",
      "ref": "main"
    }
  ]
}
```

- `githubRepos`：可选数组；`root` 是本地仓库根（支持 `~/...` 或绝对路径，文本里写 `~/...` 或展开后的绝对路径都能匹配），`url` 只接受 `https://github.com/<owner>/<repo>`，`ref` 默认 `main`。
- 路径是文件时生成 `/blob/<ref>/<path>`，目录生成 `/tree/<ref>/<path>`，仓库根生成仓库 URL；只替换该仓库已跟踪且未被 `.gitignore` 忽略的路径。被忽略、未跟踪、越出仓库根的路径会报错并以退出 3 失败。
- `root` 重复、URL 非 GitHub、`ref` 含非法字符或未知字段按配置错误退出 2。

执行顺序：先按 `replacements` 全局字面替换，再按 `entries[相对路径]` 做该词条替换，然后把 `githubRepos` 登记的公开仓库本机路径转成 GitHub URL，最后构建四字段、格式化并过敏感模式闸门输出公开文本。

通用闸门（`quartz/util/kb-redact.ts`）不依赖私密配置，始终拦截：

- 令牌/私钥块（`sk-`、`ghp_`、`github_pat_`、`xox…`、`AKIA…`、`BEGIN … PRIVATE KEY`）；
- tailnet MagicDNS 主机名（`*.ts.net`）；
- 非白名单域名的邮箱（`github.com`、`users.noreply.github.com`、`example.com/org/net` 放行）；
- 含用户名的本机路径（`/home/<user>`、`/Users/<user>`、`C:\Users\<user>`）；
- 未归一化的本机 GitHub 仓库路径（`~/projects/github/...`）；
- 非回环、非文档保留段的 IPv4（回环 `127.0.0.0/8`、`192.0.2.0/24`、`198.51.100.0/24`、`203.0.113.0/24` 与公共 DNS/GitHub Pages IP 放行）；
- `forbid` 里的字面词（大小写不敏感）。

命中时会打印 `L行:列 [规则] 说明 -> 命中文本`，先改源词条或私密替换配置，不要绕过闸门。

## 导出映射与语义

| KB 字段                        | 站点条目                                    |
| ------------------------------ | ------------------------------------------- |
| `summary`                      | `description`（必填，≤80 字，超出即失败）   |
| `as_of`                        | `date`（必须 YYYY-MM-DD）                   |
| 正文 H1                        | `title`；没有 H1 时回退文件名并去掉序号前缀 |
| `repo` + `tags`                | 固定加 `kb`、仓库名后的标签列表             |
| `publish`                      | 固定 `true`                                 |
| `aliases` / `kind` / `summary` | 不导出                                      |

正文保留原 Markdown，最后用仓库 prettier 配置格式化（保证 `npm run check` 的格式闸门通过、`--check` 稳定）。wikilink 按站点最短路径解析；未在白名单导出的互链会在构建诊断里报断链，但不会让构建失败。

## 退出码

| 退出码 | 含义                                                                                                    |
| ------ | ------------------------------------------------------------------------------------------------------- |
| 0      | 导出成功；`--check` 表示内容无漂移                                                                      |
| 1      | `--check` 检测到漂移（待写入或待清理）                                                                  |
| 2      | 用法/配置错误（参数、白名单/脱敏 JSON、repo/to 与 githubRepos 校验、路径越界、目标冲突、KB 目录不存在） |
| 3      | 内容错误（白名单文件缺失、空文件、字段不全、路径归一化失败、敏感模式命中）；不写任何文件                |

## 常用命令

```bash
# 只看计划，不写文件
npx tsx scripts/import-kb.ts --kb ~/projects/pi-sync/knowledge-base --dry-run

# 检查漂移（适合 CI/定时任务）
npx tsx scripts/import-kb.ts --kb ~/projects/pi-sync/knowledge-base \
  --redactions ~/projects/pi-sync/.notes-kb-redactions.json --check

# 定时/无人值守时先导出再等人工审核提交；不要自动 push 公开仓
```
