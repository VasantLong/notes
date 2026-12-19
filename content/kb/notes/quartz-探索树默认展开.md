---
publish: true
title: 探索树默认展开：上游死选项与本站补丁
description: 探索树默认折叠的根因，以及本站「默认展开」补丁
date: 2026-11-21
tags:
  - kb
  - notes
  - 数字花园
---

# 探索树默认展开：上游死选项与本站补丁

## 结论

`@quartz-community/explorer` 的 `folderDefaultState` 是**死选项**：组件只把它写进容器的 `data-collapsed` 属性，客户端脚本从不读它，没保存过状态时一律折叠。所以新读者在首页只看到一个目录名（如「党团」），会以为里面的条目不存在。本站用一段自带 afterDOM 脚本补默认展开。

## 根因（源码级）

`components/index.js` 的组件只负责写属性：

```tsx
"data-behavior": opts.folderClickBehavior,
"data-collapsed": opts.folderDefaultState,
"data-savestate": opts.useSavedState,
```

内联客户端脚本渲染目录时，默认值是硬编码的：

```js
let C = r[u.slug] !== void 0 ? r[u.slug] : !0 // r = localStorage 里保存的折叠状态
if ((!C || A) && i) i.classList.add("open") // C 为真 = 折叠，A = 当前页在该目录里
```

即：`localStorage.fileTree` 里有记录就按记录，没有就折叠；只有"当前条目就在这个目录里"时才自动展开。**改配置（`folderDefaultState: open`）只改产物属性，界面照旧折叠**。

## 补法

- 脚本：`quartz/components/scripts/explorer-expand.inline.ts`。取 `localStorage.fileTree` 的 `{path, collapsed}` 列表，对每个 `.explorer .folder-container`：读者显式折叠过（`collapsed: true`）就跳过，否则给它的兄弟节点 `.folder-outer` 加 `open`；用 `dataset.explorerExpanded` 防重复处理。
- 接入：`quartz/plugins/emitters/componentResources.ts` 的 `addGlobalPageResources()` 里 push 进 `componentResources.afterDOMLoaded`。
- `.inline.ts` 怎么进产物：`quartz/cli/handlers.js` 的 `inline-script-loader` 用 esbuild 把文件打成文本，产物落在 `static/scripts/script-N-<hash>.js`，由 `postscript-<hash>.js` 引入。
- 配置侧同时把 `folderClickBehavior` 改成 `collapse`：点目录名是展开/收起，不再跳到目录页（目录页仍可从面包屑进，它列着该目录下全部条目）。

## 时序坑

文件树是**异步**按 contentIndex 渲染的，SPA 导航会整块替换 `innerHTML`。只在 `nav` 事件里跑一次会跑空，所以补丁同时挂 `MutationObserver(body, {childList, subtree})`，并用 `requestAnimationFrame` 节流。

## 验证

- 产物里 grep `data-collapsed="open"` **不能**当验收（属性本来就写了，界面不生效）。
- 真验收靠渲染截图：无头 Firefox 的 `--screenshot` 在 load 事件后立刻拍，异步渲染来不及，用本地服务返回一个 `/slow?ms=8000` 的 1×1 gif 拖住 load 事件，或把线上站嵌进 iframe 再压一张慢图。
- 测试只能钉"补丁还在"：`test/navigation-and-reading.test.ts` 断言产物脚本里有 `.explorer .folder-container` / `folder-outer` / `fileTree` 三个特征串（客户端行为在产物里不可见）。

## 相关

- [[quartz-关系图谱局部与全局]]
- [[quartz-内容索引十分钟缓存]]
