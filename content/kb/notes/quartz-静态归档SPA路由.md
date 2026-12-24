---
publish: true
title: 静态归档被 SPA 劫持：frameset 相对路径 404
description: Quartz SPA 劫持 /static/ 静态归档链接的根因与修复
date: 2026-12-24
tags:
  - kb
  - notes
  - 数字花园
---

# 静态归档被 SPA 劫持：frameset 相对路径 404

## 结论

notes 站点的静态 HTML 归档（`quartz/static/archive/staruml-doc/html-docs/`，frameset 结构）从 `/archive/staruml-doc/` 页面点击链接时，两个 frame 全部 404，请求地址是 `/archive/staruml-doc/contents/...` 而不是 `/static/archive/staruml-doc/html-docs/contents/...`。

## 根因（源码级）

`quartz/components/scripts/spa.inline.ts`（`@jackyzha0/quartz@5.1.0`）：

- `getOpts` 拦截所有同源 `<a>`，只豁免 `target="_blank"` 与 `data-router-ignore`；
- `_navigate` 把目标 HTML 抓回来交给 micromorph 替换 `document.body`；
- frameset 插入 DOM 时浏览器立即按**当前页面 URL** 解析相对 `src`（`contents/navigation.html`），此时 `history.pushState` 还没执行（在替换之后），于是 frame 请求打到错误路径 404，地址栏随后却显示正确 URL。

## 补法

- `getOpts` 里跳过 `/static/` 前缀：`if (url.pathname.startsWith("/static/")) return` —— 覆盖所有 `quartz/static/` 下的静态 HTML 快照，不再被 SPA 路由劫持（走完整跳转）。
- 归档入口链接（`content/archive/<name>/index.md`）额外加 `data-router-ignore` 兜底。
- 补丁登记在 notes 仓 `AGENTS.md` 的 vendored Quartz 补丁行。

## 验证

- 产物级：`test/site-skeleton.test.ts` 断言配置 `folderClickBehavior === "link"` 与目录标题导航；构建产物存在 `/static/archive/staruml-doc/html-docs/index.html`。
- 浏览器验收（headless Chrome / CDP）：从 `/archive/staruml-doc/` 点「打开 HTML 归档」→ `location.href` 变为 `/static/archive/staruml-doc/html-docs/index.html`，两个 frame 的 `src` 都指向 `/static/archive/staruml-doc/html-docs/contents/...`，frame document 标题为 `Navigation` 与内容页标题；`curl` 两个 contents URL 均 200。

## 相关

- [[quartz-探索树默认展开]]
- [[notes构建测试与部署]]
