---
publish: true
title: Obsidian 笔记晋升成条目：四字段与实操坑
description: 把 Obsidian 笔记晋升成条目的四字段与实操坑
date: 2026-12-19
tags:
  - kb
  - notes
  - 数字花园
---

# Obsidian 笔记晋升成条目：四字段与实操坑

## 结论

花园库（`content/`）里的每个 Markdown 都是条目，必须带四字段：`publish: true`（必须是布尔真，字符串 `"true"` 不算）、`title`、`description`（≤80 字）、`date`（可解析日期）。缺项时 `npm run check:entries` 非 0 退出，CI 直接失败，产物不会上线。

## 校验器的一个盲点

`quartz/util/entry-contract.ts` 的 `validateEntry` 在**没有 `publish` 字段**时直接返回空违规列表——这是有意的：未标发布的笔记本来就不该算条目，写半截的段落不该拦住 push。所以"漏标 publish"不会被闸门抓到，只会让这条笔记在站点上不存在。

## 从私人 vault 搬笔记的做法

1. 原样复制目录结构（中文目录名、序号前缀都保留），文件名即 URL 段：中文不转写，空格转 `-`。
2. `title` 取文件名（章节文件的序号前缀可以去掉，文件名里的数字只用来排序）。
3. `description` 按正文手写一句话，≤80 字；不要写"本文介绍……"这类空话，写这条能回答什么问题。
4. `date` 取源文件 mtime，而不是统一填当天：站点把它当条目的日期显示。
5. 保留原文 frontmatter 里的 `tags` / `aliases`，另加一个主题标签（如 `党团`）便于标签页聚合；`aliases` 会生成跳转页，空 `aliases:`（YAML null）要删掉。

## Obsidian 语法在站上的实际表现

- `[[笔记#^块id]]` **能用**：`@quartz-community/rehype-obsidian` 的 `blockReferences`（`parseBlockReferences` 默认 true）把 id 挂到段落/列表项上，产物里有 `id="d01119"`，链接是 `…html#d01119`，可跳。
- 编辑器（Marksman）会报 `link to non-existent heading`——它把 `^id` 当标题，是**假阳性**，以构建产物为准。
- `==高亮==`（含 `==🟡…==` 这类语义色）、`> [!NOTE]` callout、`![[整篇]]` / `![[笔记#^块id|别名]]` 嵌入都原样生效。
- 指向未发布/不存在笔记的链接**不会静默变死链**：产物里带 `class="… broken"`，构建诊断还会打印"2 links … not on the site"。空笔记（0 字节）别塞进 `content/`——它没有可写的内容，只会留一条断链，要么补写要么接受标记。

## 脚本（推荐）

`https://github.com/VasantLong/notes/blob/main/scripts/promote.ts` 负责"搬 + 补骨架"，description 仍由人写：

```bash
npx tsx scripts/promote.ts --from ~/文档/demo/党团 --to content/党团 \
  --tag 党团 --descriptions /tmp/descriptions.json   # { "相对路径": "描述" }
```

- 复制目录结构；`date` 取源文件 mtime（本地时区，避免 UTC 边界挪日期）；`title` 取文件名并去掉章节序号前缀（`2乙.md` → `乙`）；保留原 `tags`/`aliases`，新标签排在最前并去重；`publish: true` 固定写入。
- 0 字节文件直接跳过并报告（`skip x.md (empty)`），不会在花园库里留空条目。
- 目标已存在时默认不覆盖（`--force` 才改写）；`--dry-run` 只打印计划。
- 退出码：0 字段齐全 / 1 已写入但 description 待补 / 2 用法错误 / 3 有冲突未覆盖。
- 实测（2026-11-21 党团 45 个 md）：计划写入 42 条、跳过空文件 2 条，与手工晋升结果一致。

## 校验与验证

```bash
npx prettier --write content   # 先收敛格式
npm run check:entries          # 四字段闸门
npx quartz build -d content -o ~/tmp/notes/verify-out   # 临时产物放仓库外；仓库不建 tmp/，被 .gitignore 忽略的目录不能当 -d 输入
```

- **正文零改动的验证法**：去掉 frontmatter、去掉所有空白字符后，把源文件与晋升后的文件逐条比对；本次 42 条全部一致（prettier 只动空白与列表符号）。
- 产物抽查：块引用锚点（`id="<六位十六进制>"`）、嵌入内容是否真的进了 HTML、标签页是否收录（`/tags/<标签>` 里"此标签下有 N 条笔记"）、别名跳转页是否存在。

## 相关

- [[notes构建测试与部署]]
- [[quartz-内容索引十分钟缓存]]
- [[quartz-探索树默认展开]]
