# AGENTS.md

> 本仓的 agent 规则。全局规则（提交格式、分支命名、危险命令、记忆纪律）在 `~/.pi/agent/AGENTS.md`，这里只写本仓特有、不写就会踩坑的部分。

## 仓库形状

- `content/` 是花园库：**里面的一切都假定读者会看到**，没标 `publish: true` 的笔记在站点上不存在（不是被隐藏）。
- `content/archive/` 是冻结归档快照（见 ADR-0003、ADR-0004）：Markdown 型保留原仓库扁平结构与 `assets/`，正文原样，只补四字段 + `archive: true` / `source` / `snapshot` 与顶部归档提示，入口是子目录 `index.md`。HTML 导出型（如 staruml-doc）的原始文件原样放 `quartz/static/archive/<name>/`，由 `content/archive/<name>/index.md` 链接入口；第三方外链资源须剥离或自托管（见硬规则 6）。归档页不改写步骤、不走 `scripts/import-kb.ts`。
- `quartz/` 是 vendored 的 Quartz 5，允许就地改（已有补丁：`quartz/util/unpublished-links.ts`、`quartz/util/self-host.ts`、`quartz/components/scripts/explorer-expand.inline.ts`、`quartz/components/scripts/spa.inline.ts`（/static/ 静态快照不走 SPA 路由）、界面双语 `quartz/components/UiLang.tsx` + `quartz/ui-i18n/`、站脚 `quartz/components/SiteFooter.tsx` 与 `quartz/components/frames/*.tsx` 的挂载点）；新增补丁点要登记在这一行。
- 站点配置全在 `quartz.config.yaml`；插件来自 npm（`@quartz-community/*`），选项含义以 `node_modules/@quartz-community/*/dist/*.d.ts` 为准，README 不一定对。
- `docs/` 只放给人与 agent 的契约：`docs/agents/`（issue tracker / triage / domain 约定）与 `docs/adr/`（架构决策）；写作、构建部署、界面、KB 导出的运维细则外置在私有 KB `personal/数字花园/`。`test/` 全是产物级测试（每个 fixture 真跑一次 `quartz build`）。

## Agent skills

### Issue tracker

票据 / 规格在本地 `.scratch/<feature-slug>/`（永不进 git）。见 `docs/agents/issue-tracker.md`。

### Triage labels

五角色规范字符串见 `docs/agents/triage-labels.md`。

### Domain docs

单上下文：根 `CONTEXT.md` + `docs/adr/`。见 `docs/agents/domain.md`。

### Coding standards

评审判据与唯一 owner 指针表见 `CODING_STANDARDS.md`；机械项由 `npm run check`、`npm run check:entries`、`npm test` 执行。

## 命令

```bash
npm run check:entries   # 条目四字段闸门，非 0 退出 = CI 会红
npm test                # 全部产物级测试（串行，见下）
npm run check:explorer  # 探索树默认展开 + 静态归档路由浏览器冒烟（改 explorer / archive 路由时必跑；无 Chrome 时 SKIP）
npm run test:docs       # 只跑文档校验（docs-links + readme-bilingual），改文档先跑这个
npm run check           # tsc（quartz + scripts/test）+ prettier --check + 界面字典漂移校验
npm run gen:ui-dict     # 重生成 quartz/ui-i18n.generated.ts（改了 locales 或 overlay 后）
npx tsx scripts/promote.ts --from <vault 目录> --to content/<主题> [--tag 标签]   # 批量晋升
npx tsx scripts/import-kb.ts --kb ~/projects/pi-sync/knowledge-base [--redactions <私有配置>] [--check]  # KB 白名单导出；省略 --redactions 时自动读 KB 父目录 .notes-kb-redactions.json（细则见私有 KB personal/数字花园/kb公开导出与脱敏闸门.md）
npx quartz build        # 只构建到 public/
npx quartz build --serve  # 本地预览 :8080（起前先 ss -ltnp 查已有 serve 可复用；被占用时加 --port 8088 --wsPort 3002，仍占用则另选空闲端口）
```

## 硬规则

1. **条目四字段**：`publish: true`（布尔真）/ `title` / `description`（≤80 字）/ `date`。缺项 `check:entries` 非 0。
2. **晋升用 `scripts/promote.ts`**，不要手抄 frontmatter；写作/晋升细则见私有 KB `personal/数字花园/obsidian笔记晋升条目契约.md`，构建/测试/部署见同目录 `notes构建测试与部署.md`。降级与硬约束在 `DEGRADATIONS.md`。
3. **临时文件不进仓库**：临时产物写 `~/tmp/notes/`（一次性输出可放 `/tmp`），仓库内不建 `tmp/`；可复跑的测试脚本放 `test/`。`quartz build -d` 的输入不能是被 `.gitignore` 忽略的目录（Quartz 输入 glob 遵守 gitignore，会报 `Found 0 input files`），临时 fixture 放仓库外（`~/tmp/notes/` 或 `/tmp`）。
4. **`npm test` 必须串行且只跑 `test/**/*.test.ts`**（脚本已带 `--test-concurrency=1`；`quartz/**/*.test.ts` 是上游测试面，不并进来，新测试放 `test/`，由 `test/test-layout.test.ts` 冻结基线守卫）；并行失败原因见 `DEGRADATIONS.md`。
5. **断言落在产物上**，不断言 HTML 结构细节与插件内部函数名；日志只是线索，不是证据。
6. **产物不许请求第三方域名**（KaTeX / d3 / pixi / mermaid 全在 `quartz/static/vendor/`）；新增这类资源要同步 `quartz/util/self-host.ts` 的映射与 `scripts/vendor-third-party.sh`。
7. **部署只认 push 到 main**：PR 与手工触发只建不部署；回滚 = `git revert` + push。
8. **晋升后要交代断链**：构建诊断里的 `N links … not on the site` 不算失败，但必须在提交说明或 PR 里写清楚是哪几条。
9. **空笔记不晋升**：0 字节文件只会留一条断链。
10. **探索树默认折叠是本站补丁**：上游 `folderDefaultState: collapsed` 与本地 `explorerExpandDepth` 必须配对使用（改回 `open` 会让层数上限失效）；`folderClickBehavior: link` 让目录标题可进入目录 index（`collapse` 会让 index 只能靠搜索到达），行为与配置表见私有 KB `personal/数字花园/quartz-探索树默认展开.md`；改完跑 `npm run check:explorer`。
11. **界面字典是生成物**：`quartz/ui-i18n.generated.ts` 由 `npm run gen:ui-dict` 从 `quartz/i18n/locales` + `quartz/ui-i18n/overlay.ts` 生成，手改会被 `npm run check` 的 `--check` 抓住。插件自带词表里有、核心表里没有的串写进 `overlay.ts`。机制与排查见私有 KB `personal/数字花园/notes界面双语与站脚.md`。
12. **页脚只有一处**：`SiteFooter.tsx` 在 frame 里渲染；`@quartz-community/footer` 已从配置摘掉，别再加回来（会重复渲染）。frame 里必须 `const Footer = SiteFooter()` 先实例化，直接把构造函数当组件写会静默不渲染。
13. **站名与标签**：按 `CONTEXT.md` 的 Notes 术语——站名/页面标题/博客导航大写 `Notes`，标签与域名小写 `notes`；「花园」只作比喻，不作站名、菜单名或标签名。
14. **`static/contentIndex.json` 有 10 分钟缓存**：部署后导航（探索/图谱/搜索）可能仍是旧的，先硬刷新再判断是不是构建问题；原因见 `DEGRADATIONS.md`。
15. **`content/kb/` 是私有 KB 的白名单导出快照（生成物）**：只通过 `scripts/import-kb.ts` 更新，不手改 `content/kb/` 下的文件；白名单在 `scripts/kb-allowlist.json`，按 `repo` 导出到 `content/kb/<repo>/`，私密脱敏配置不进公开仓。notes 可作为公开仓库的外置文档；公开 GitHub URL 可直接用，公开 GitHub 仓的本机路径在私密配置 `githubRepos` 登记后自动转 GitHub URL，其他本机绝对路径要归一化。流程、脱敏规则与退出码见私有 KB `personal/数字花园/kb公开导出与脱敏闸门.md`。
16. **线上交互问题须 browser-harness 实测**：`curl` 200 不能证明页面正常（SPA 劫持照样 200）；路由/点击类故障要用 browser-harness 真实点击复现，并断言最终 `location.pathname` 与子资源状态。`npm run check:explorer` 已含 /archive/staruml-doc/ 快照链接点击检查（不被 SPA 劫持、frame 全 200）。

## 提交

- 全局提交纪律（分支命名、提交格式、fetch/rebase、prettier 收敛）见 `~/.pi/agent/AGENTS.md`。
- 功能改动先本地预览再提交；纯文档/内容改动也要跑 `npm run check:entries`（内容改了就跑）；代码改动跑 `npm test`。
- Markdown 表格交给 `prettier --write`，本仓没有额外的表格探针。

## 别做

- 不要把 vault 里没定稿的笔记塞进 `content/` 图省事。
- 不要把归档页（`content/archive/`）当现行文档改写或引用；有效知识另立条目。
- 不要在 `description` 里写"本文介绍……"这类空话；它是读者在列表里唯一看到的说明。
- 不要用 permalink 覆盖 URL；改名靠 `aliases`。
