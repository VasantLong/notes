---
publish: true
title: 探索树默认展开：上游两档状态与本站层数补丁
description: 探索树默认展开的层数选项、配置陷阱与本站补丁
date: 2026-12-24
tags:
  - kb
  - notes
  - 数字花园
---

# 探索树默认展开：上游两档状态与本站层数补丁

## 结论

`@quartz-community/explorer@1.2.7` 的 `folderDefaultState` **会被消费，但只有「全折叠 / 全展开」两档**，没有层数选项：

- `collapsed`：除当前条目所在路径外全部折叠。新读者在首页只看到目录名（如「党团」），会以为里面的条目不存在。
- `open`：**所有层一起默认展开**。目录/条目一多，侧栏就是一条长列表。

本站配置固定 `folderDefaultState: collapsed`，再由自带的 afterDOM 脚本按 `configuration.explorerExpandDepth` 展开前 N 层：

| 配置值 | 行为                                           |
| ------ | ---------------------------------------------- |
| `0`    | 默认全折叠（只留上游对当前条目路径的自动展开） |
| `1`    | 只展开顶层目录                                 |
| `N`    | 展开前 N 层                                    |
| 省略   | 全部展开（旧行为）                             |

## 根因（源码级）

上游内联脚本里默认态判定：

```js
function ne(e, u, t) {
  return e.get(u) ?? t === "collapsed"
}
```

`e` 是 `localStorage.fileTree` 解析出的保存状态，`t` 是 prop 传进来的 `folderDefaultState`。没保存过时：`collapsed` → 折叠，`open` → 展开。渲染时据此给 `.folder-outer` 加 `open`。

**坑**：如果配置写回 `folderDefaultState: open`，上游会自己把所有层展开，补丁的层数上限看起来完全没生效（实测：4 个目录全开）。所以两处必须配对：上游 `collapsed` + 补丁 `explorerExpandDepth`。

DOM 结构：`.folder-container` 与 `.folder-outer` 是**兄弟**（`li > .folder-container + .folder-outer`），子目录递归在 `.folder-outer > ul > li` 里。算层级要数祖先 `.folder-outer` 的数量，数 `.folder-container` 永远是 0。

## 补法

- 决策：`quartz/util/explorer-expand.ts` 的 `shouldExpandFolder(depth, limit, savedCollapsed)`（`depth < limit && !savedCollapsed`），单测在 `test/explorer-expand.test.ts`。
- 脚本：`quartz/components/scripts/explorer-expand.inline.ts`。读 `localStorage.fileTree`；对每个 `.explorer .folder-container`：读者显式折叠过（`collapsed: true`）跳过；否则算祖先 `.folder-outer` 层级，`depth < EXPLORER_EXPAND_DEPTH` 才给兄弟 `.folder-outer` 加 `open`；`dataset.explorerExpanded` 防重复处理。
- 注入：`quartz/plugins/emitters/componentResources.ts` 的 `addGlobalPageResources()` 把 `const EXPLORER_EXPAND_DEPTH = <n>;\n` 与补丁脚本一起 push 进 `componentResources.afterDOMLoaded`（省略时注入 `Infinity`）。脚本里用 `declare const EXPLORER_EXPAND_DEPTH: number` 取类型。
- 配置：`quartz.config.yaml` 的 `configuration.explorerExpandDepth`（notes 仓当前 `0` 默认折叠，按目录规模调大 N 展开前 N 层）；类型在 `quartz/cfg.ts`（`GlobalConfiguration.explorerExpandDepth`），schema 在 `quartz/plugins/quartz-plugins.schema.json`（`minimum: 0`）。
- 配置 `folderClickBehavior: link`：目录标题渲染为 `<a class="folder-button" href="/<dir>/">`，点标题进入目录 index 页；展开/收起改点左侧三角图标（`.explorer svg.right-triangle`）。原先 `collapse` 让目录标题只能展开/收起，目录 index 在探索树里无法到达（只能靠搜索）。

## 时序坑

文件树是**异步**按 contentIndex 渲染的，SPA 导航会整块替换 `innerHTML`。只在 `nav` 事件里跑一次会跑空，所以补丁同时挂 `MutationObserver(body, {childList, subtree})`，并用 `requestAnimationFrame` 节流。

- `rAF` 在隐藏/后台标签页被暂停：无头浏览器直接截图会看到补丁没执行（`visibilityState === "hidden"`，rAF 回调不触发）。验证时要 `Page.bringToFront` 把标签置前再等一帧。
- 读者点开第 N+1 层后展开状态由 explorer 记进 `fileTree`，下次按保存状态来，补丁不会把它收回去（保存的是 `collapsed: false`）。

## 验证

- 层数决策走 `test/explorer-expand.test.ts`（表驱动：1 层/N 层/上限 0/读者显式收起优先）。
- 产物级只能钉「补丁还在」：`test/navigation-and-reading.test.ts` 断言 explorer 容器 `data-collapsed="collapsed"`，以及脚本闭包里出现 `.explorer .folder-container`、`folder-outer`、`fileTree`、`EXPLORER_EXPAND_DEPTH`。
- 目录标题可导航由 `test/site-skeleton.test.ts` 钉住：配置 `folderClickBehavior === "link"`，且条目页产物里的目录标题是链接。
- 可复跑冒烟：notes 仓 `npm run check:explorer` 临时把 `explorerExpandDepth` 设 0 / 1 各构建一次，起本地服务 + headless Chrome 断言首页与深层页的 `.folder-outer.open` 集合；无 Chrome 时打印 SKIP 并以 0 退出。
- 真验收靠渲染结果（headless Chrome）：先 `Storage.clearDataForOrigin` 清 origin 存储 + `Network.setCacheDisabled`，再 `Page.bringToFront` 让标签可见（rAF 在后台标签暂停），最后断言 `.folder-outer.open` 的 `data-folderpath` 列表。`explorerExpandDepth: 1` 时首页恰为顶层目录（党团、kb）；`0`（本站当前配置）时首页空、深层条目页只由上游自动展开祖先路径。
- `npm test` 是产物级测试（不跑浏览器、不碰 localStorage），每个测试自清 fixture 根目录、`buildSite` 先删产物目录；浏览器验收才需要关心 `localStorage.fileTree`（读者点过的折叠状态）与 HTTP 缓存。本地 Python 静态服务没有无扩展名路由，深层页要带 `.html`。

## 相关

- [[quartz-关系图谱局部与全局]]
- [[quartz-内容索引十分钟缓存]]
