# CODING_STANDARDS.md

> 供 `/code-review` 的 **Standards 轴**与 reviewer 子代理读的判据清单。纪律来源是全局 `~/.pi/agent/AGENTS.md` 与本仓 `AGENTS.md`；这里只收**能在 diff 上判定**的规则。
> 机械项优先做成检查，本文件留的是检查抓不到的判断题。一条一行，判据不清就不写进来。

## 机械项（已有检查；reviewer 只需指出「没跑」或「被绕过」）

| 判据                                                                           | 执行者                                                                |
| ------------------------------------------------------------------------------ | --------------------------------------------------------------------- |
| 条目四字段：`publish: true`（布尔真）/ `title` / `description` ≤80 字 / `date` | `npm run check:entries`                                               |
| 类型检查（quartz + scripts/test）                                              | `npm run check`                                                       |
| 格式化收敛 + 界面字典无漂移                                                    | `npm run check`（prettier --check + gen-ui-dict --check）             |
| 产物级测试（fixture 真跑构建，串行 `--test-concurrency=1`）                    | `npm test`                                                            |
| 仓内文档的相对 Markdown 链接可解析                                             | `npm test`（`test/docs-links.test.ts`；改文档先 `npm run test:docs`） |
| 产物不请求第三方域名（自托管资源映射）                                         | `npm test`（产物扫描）                                                |

## 判断题（Standards 轴人工裁决）

- 一个提交只做一件事；格式 `type(scope): English (中文关键词)`；分支 `feat/` `fix/` `test/`。
- 不掩盖报错：不加 `@ts-ignore`、不禁用断言；找不到根因先停。
- 不擅自升依赖主版本；vendored `quartz/` 的补丁就地改并说明补丁点。
- 同一事实只写一处：硬规则在 `AGENTS.md`，术语在 `CONTEXT.md`，降级原因在 `DEGRADATIONS.md`，agent 约定在 `docs/agents/`，架构决策在 `docs/adr/`，写作/部署/UI/KB 导出的运维细则在私有 KB；别处只留指针。
- 新增或改动的路径、命令、变量名必须真实存在；删文件后同步相对链接与 README 文档表。
- 测试先红后绿；断言落在产物或可观察行为上，不断言 HTML 结构细节与插件内部函数名；日志只是线索。
- 晋升用 `scripts/promote.ts`，不手抄 frontmatter；`description` 人写，写「这条能回答什么问题」，不写「本文介绍……」。
- 不用 permalink 覆盖 URL，改名靠 `aliases`；0 字节笔记不晋升；断链必须在提交说明或 PR 里写明。
- 界面英文不手写进组件：改 `quartz/ui-i18n/overlay.ts` 或 `quartz/i18n/locales/` 后跑 `npm run gen:ui-dict`；`quartz/ui-i18n.generated.ts` 与 `content/kb/` 是生成物，不手改。
- 站名与标签：`pageTitle`、页面标题、博客导航大写 `Notes`；标签与域名小写 `notes`；「花园」只作比喻。
- 临时文件落 `~/tmp/notes/`（一次性输出可放 `/tmp`），仓库内不建 `tmp/`；可复跑测试脚本放 `test/`。
- `.scratch/` 是本地 spec / 票据草稿，永不提交进 git；结论压进代码、测试、ADR 或 `CONTEXT.md`。
- 文档写绝对日期（`2026-12-19`），不写「今天 / 最近 / 刚刚」；中文为主，标识符与命令保持原文。

## 谁维护

| 角色                           | 职责                                                                                            |
| ------------------------------ | ----------------------------------------------------------------------------------------------- |
| `/retro`                       | 提出新判据：机械项 → 做成检查并加进上表；判断题 → 写进上一节                                    |
| `/code-review`（Standards 轴） | 逐条对照 diff 裁决；发现新判据缺口时提给用户，不自己发明规则                                    |
| `/neat-freak`                  | 收敛唯一 owner：同一条规则只留在本文件、`AGENTS.md`、`DEGRADATIONS.md`、`CONTEXT.md` 或 KB 之一 |
