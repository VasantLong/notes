---
publish: true
title: 关系图谱：侧栏是局部邻居，全站要另点按钮
description: 侧栏图谱是局部邻居视图，全站图谱要点右上角按钮
date: 2026-11-21
tags:
  - kb
  - notes
  - 数字花园
---

# 关系图谱：侧栏是局部邻居，全站要另点按钮

## 结论

Quartz 的 graph 组件**同时**渲染两个图谱：侧栏那个是 `localGraph`（默认 `depth: 1`，只画当前条目的一层邻居），全站图谱是 `globalGraph`（默认 `depth: -1`，画全部），要点图谱框右上角的小图标才展开。所以"图谱没有完全显示"通常不是数据缺失，而是看的是局部那个。

## 表现

单簇花园里最明显：首页只连到两条条目，`depth: 1` 就只剩三个点，看起来像图谱坏了。条目页上则是一小团圆点——它的邻居。

## 配置

```yaml
- source: "@quartz-community/graph"
  options:
    localGraph:
      depth: 2 # 默认 1；调成 -1 就是"侧栏永远全站"
```

- 产物里可以从 `data-cfg` 属性读到配置：`<div class="graph-container" data-cfg="{&quot;depth&quot;:2,...}">`（HTML 转义了引号）。全站图谱在同页 `<div class="global-graph-outer">` 的 `data-cfg` 里，保持默认 `-1`。
- 节点与边都来自 `static/contentIndex.json`：节点是索引里的每个 key，边是 `links` 里能解析到的目标——孤立条目也会出现在全站图谱里，不会因为没链接被丢掉（只是浮在外围）。

## 取证限制

无头 Firefox（`--headless --screenshot`）下侧栏图谱区域**始终空白**：d3 与 pixi 都 200 加载成功，但 Quartz 5 的图谱走 pixi（WebGL），软件渲染落不下来。这是取证工具的限制，不是站点故障；要验图谱必须用真浏览器，或退一步只看 `data-cfg` 的配置与 `contentIndex.json` 的 `links`。

## 相关

- [[quartz-探索树默认展开]]
- [[quartz-内容索引十分钟缓存]]
