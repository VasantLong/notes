---
publish: true
title: 内容索引的十分钟缓存：部署后导航落后
description: contentIndex.json 缓存十分钟，部署后导航可能还是旧的
date: 2026-12-19
tags:
  - kb
  - notes
  - 数字花园
---

# 内容索引的十分钟缓存：部署后导航落后

## 结论

探索树、关系图谱、搜索三者都从 `static/contentIndex.json` 取数，而 GitHub Pages 给它 `cache-control: max-age=600`。部署完成后，服务端已经是新索引，但浏览器在 10 分钟内可能仍用部署前那份：**新条目能直链打开，左侧树里没有、图谱里缺、搜索搜不到**。硬刷新（Ctrl/Cmd+Shift+R）或等 10 分钟即可，不是构建或插件的问题。页面 HTML 同样是 `max-age=600`。

## 判据

```bash
curl -sI https://notes.vasantlong.de5.net/static/contentIndex.json | grep -Ei 'last-modified|max-age|age'
curl -s https://notes.vasantlong.de5.net/static/contentIndex.json \
  | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const j=JSON.parse(s);console.log(Object.keys(j).length)})'
```

- `last-modified` 是新部署的时间、`age: 0` → 服务端已是新索引；此时浏览器里看不到 = 本地缓存。
- 索引 key 数量与 `content/` 下条目数（含标签页、目录页）对得上 → 索引本身没问题。
- 验证**刚部署的页面**时给 URL 加缓存破坏查询串 `?cb=<时间戳>`（如 `curl -s "<页面URL>?cb=$(date +%s)"`），绕开 HTML 与脚本自身的 10 分钟缓存；否则拿到旧 HTML，连带加载旧脚本 URL，不能只看普通刷新。

## 为什么不能靠"多刷几次"绕

`max-age` 意味着浏览器连条件请求都不发，刷多少次都命中同一份缓存；只有**硬刷新**（绕过缓存重新请求）或过期才换。SPA 内部导航更糟：`fetchData` 是模块级 promise，一次加载后整段会话都复用同一份内存数据，只有整页刷新才会重新取。

## 复核结论（2026-12-19）

条件未触发，降级仍在：`quartz/components/renderPage.tsx:99` 仍是裸 `fetch("${contentIndexPath}")`，没有构建期 hash 查询串；线上 `static/contentIndex.json` 响应头仍是 `cache-control: max-age=600`。将来若给它加上构建期 hash 查询串（如 `?v=<buildHash>`），这条降级就可以删。

## 相关

- [[quartz-探索树默认展开]]
- [[quartz-关系图谱局部与全局]]
