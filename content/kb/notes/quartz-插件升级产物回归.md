---
publish: true
title: Quartz 插件升级后图谱空白与标题前显示三角
description: Quartz 插件升级后图谱空白与标题前三角的根因与检查
date: 2026-12-19
tags:
  - kb
  - notes
  - 数字花园
---

# Quartz 插件升级后图谱空白与标题前显示三角

notes 站在 2026-12-19 出现两处线上回归：关系图谱空白、每个标题前多出 24px 三角。两者均由 `1004f06` 的非主版本插件升级引入；`a78721e` 只完成部分适配，最终由 `f45743a`、`a1d96d7` 修复。

## 症状

- **关系图谱空白**：页面 `.graph-container` 为空，浏览器里 `window.d3` 与 `window.PIXI` 均未定义。
- **标题/列表前异常**：每个标题与嵌套列表前出现一个 24×24 的右三角 SVG；它是折叠指示器，不是标题的 `#` 锚点。

> [!failure] 关系图谱空白时控制台报错（Chrome 160，a78721e 本地构建复现）
>
> ```text
> Failed to find a valid digest in the 'integrity' attribute for resource 'https://notes.vasantlong.de5.net/static/vendor/pixi.min.js' with computed SHA-384 integrity 'fNsLLwH+DBTyOMFp+hmQYNw/Q/C/TxkYEJML/3rUAB2CsWnhdg5EmQTWFz1Oq4X9'. The resource has been blocked.
> ```

## 根因

```mermaid
flowchart TD
  U["非主版本插件升级 1004f06"] --> G["graph 1.1.2：内联脚本写死 CDN URL + SRI"]
  G --> G1["localizeUrls 只换 URL、不换 SRI"]
  G1 --> G2["pixi.min.js SRI 校验失败被浏览器拦截"]
  G2 --> G3["window.PIXI 未定义 → 图谱空白"]
  U --> O["obsidian-flavored-markdown 2.6.2：默认输出折叠指示器"]
  O --> O1["foldHeadings / foldLists 默认关闭，未注入折叠 CSS"]
  O1 --> O2["每个标题与嵌套列表前出现 24×24 三角"]
```

### 1. 关系图谱：自托管改写漏掉 SRI 哈希

- `@quartz-community/graph` 1.1.2 在 `graph_inline_default` 内联脚本里同时写死精确版本 URL（`d3@7.9.2`、`pixi.js@8.23.0`）与 CDN SRI 哈希；旧版 1.0.3 没有 `sha384`，只用主版本范围 URL。
- `quartz/util/self-host.ts` 的 `localizeUrls` 当时只替换 URL 字符串，没同步更新相邻的 SRI 哈希。
- `https://github.com/VasantLong/notes/blob/main/scripts/vendor-third-party.sh` 用 sed 改写过 `pixi.min.js` 的 transcoders 路径，本地副本字节已变：本地 SHA-384 是 `sha384-fNsLLwH+DBTyOMFp+hmQYNw/Q/C/TxkYEJML/3rUAB2CsWnhdg5EmQTWFz1Oq4X9`，而插件仍要求 CDN 的 `sha384-IGfYrdVH+mWT/lAfomOiw9gRIY0pOGCN3enQE3TBB6FWluTVVh4hlXDzNotZYUcv`。浏览器因 SRI 校验失败拒绝加载 Pixi，图谱初始化失败。`d3.min.js` 未被脚本改字节，哈希碰巧仍匹配。

### 2. 标题前三角：折叠指示器被发射但没有折叠样式

- `@quartz-community/obsidian-flavored-markdown` 2.6.2 默认 `collapseIndicators: true`，且 `htmlPlugins` 未暴露关闭选项，所以总会输出 `heading-collapse-indicator` / `list-collapse-indicator`。
- 插件只在 `foldHeadings` 或 `foldLists` 开启时才注入折叠 CSS/JS（它们负责隐藏指示器并加 `allow-fold-headings` / `allow-fold-lists` 开关类）；这两个选项默认都是 `false`，`quartz.config.yaml` 也未启用，于是 SVG 以静态行内元素顶在标题前。
- 旧版 2.1.3 没有 `collapseIndicators` / `foldHeadings` / `foldLists` 这些字段。

## 修复

- `quartz/util/self-host.ts`：`localizeUrls` 识别与自托管 URL 紧邻的 SRI 哈希（URL 在前或在后、JS 参数/JSON/HTML 标签），按 `quartz/static` 下实际文件重算 SHA-256/384/512；文件缺失直接报错。
- `quartz/styles/base.scss`：未启用折叠时隐藏指示器，保留以后开启折叠的例外：

```css
.markdown-preview-view:not(.allow-fold-headings) .heading-collapse-indicator,
.markdown-preview-view:not(.allow-fold-lists) .list-collapse-indicator {
  display: none;
}
```

- 产物级防回归测试：`test/site-skeleton.test.ts` 断言产物中自托管脚本的 SRI 与本地文件一致；`test/inline-syntax-and-entry-surface.test.ts` 断言折叠关闭时 CSS 存在带 `:not(...allow-fold...)` 的隐藏规则。两条测试修复前先红、修复后绿。提交：`f45743a`、`a1d96d7`。

## 插件升级排查清单

1. 看 `node_modules/@quartz-community/<plugin>/dist/index.d.ts` 暴露的选项与默认值，再看 `dist/index.js` 的 `externalResources()` 与内联加载器中的 URL、SRI。
2. 自托管映射后，任何 SRI 都要按本地 vendored 文件重算；`https://github.com/VasantLong/notes/blob/main/scripts/vendor-third-party.sh` 可能改动文件字节。
3. 重点检查 OFM 的 `collapseIndicators` / `foldHeadings` / `foldLists`、`blockWrappers`、`diagramRenderer` 与 transclusion markup 是否随版本变化。
4. 产物测试会真构建 fixture：跑 `npm test`，并用 `npm run check` / `npm run check:entries` 作为合并前闸门。

## 相关

- [[quartz-关系图谱局部与全局]]
- [[notes构建测试与部署]]
- [[quartz-内容索引十分钟缓存]]
