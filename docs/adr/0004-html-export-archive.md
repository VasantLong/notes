# ADR-0004：HTML 导出型归档走 static 原样快照

> 范围：本站内容模型中的「归档 (Archive)」，见 CONTEXT.md。承接 ADR-0003。

`StarUML-doc`（A06 信息系统分析与设计课程）不是 Markdown 文档：原仓库是 StarUML 导出的 HTML 报告，`html-docs/` 含 452 个 HTML（447 个自动生成的模型元素页，其余为 frameset、导航、索引、图目录等辅助页）、9 张 SVG 和 bootstrap/jquery 等资源，靠 frameset + 树状导航浏览，共约 5.4 MB。它没有线性正文，也不适合塞进 `content/` 的条目体系。

决定：HTML 导出型归档不转 Markdown，原始文件原样放 `quartz/static/archive/<name>/`（StarUML-doc 为 `quartz/static/archive/staruml-doc/html-docs/`），构建后由 `/static/...` 直出；`content/archive/<name>/index.md` 作为条目入口，带四字段 + `archive: true` / `source` / `snapshot` 与顶部归档提示，链接到静态入口页。

- 原始文件不改写；唯一例外是剥离或自托管第三方外链资源，以满足「产物不许请求第三方域名」硬规则（本批移除了 451 个 HTML 里的 Google Fonts `<link>`，字体回退到 `Helvetica, Arial, sans-serif`）。
- 归档是冻结副本：不做同步/导入脚本，后续需要新归档时人工搬运并沿用本约定。
- 原始 GitHub 仓归档为只读历史；本站归档页是可浏览副本。

## 考虑过的选项

- **A. 转成 Markdown 快照进 `content/archive/`（ADR-0003 路线）**：447 个元素页多为「元素信息 + 图」，转换成本高且丢失树状导航与图结构，可读性差。
- **B. 原始 HTML 放 `content/`**：`publishAssets: referenced` 只复制被引用的资源，大批 .html 不会被当作页面处理，静态页也不会被 Quartz 渲染。
- **C. 原样 HTML 放 `quartz/static/` + `content/archive/` 索引页（采纳）**：保留导出的交互形态，一次性成本最低，与现有归档体系只差一个索引入口。

## 后果

- 归档有两种形态：Markdown 型在 `content/archive/<name>/`（ADR-0003），HTML 导出型在 `quartz/static/archive/<name>/` + `content/archive/<name>/index.md` 入口；`CONTEXT.md` 与 `AGENTS.md` 已同步。
- 静态页是独立浏览界面，不带站点外壳、搜索与图谱；站内链接的静态路径需按产物实际 URL 验证。
- 仓库增加约 5.4 MB 静态内容；`npm test` 的第三方请求扫描覆盖 public 产物，新增静态文件同样受约束。
