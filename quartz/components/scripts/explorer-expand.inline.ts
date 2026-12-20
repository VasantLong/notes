// 上游 explorer 的 `folderDefaultState` 只有「全折叠 / 全展开」两档、没有层数概念：
// `collapsed` 时除了当前条目所在路径外都折叠（新读者在首页只看到目录名，以为里面没条目），
// `open` 时所有层一起展开（目录一多侧栏就是一长条）。上游没提供层数选项，所以这里补：
// 本站配置固定 `folderDefaultState: collapsed`，只有前 `EXPLORER_EXPAND_DEPTH` 层
// （由构建时从 quartz.config.yaml 的 configuration.explorerExpandDepth 注入）的目录会被展开，
// 0 = 默认全折叠（交给上游对当前路径的自动展开）；读者没有显式折叠过的目录按层数展开，
// 折叠状态仍由 explorer 自己记在 localStorage 的 fileTree 里，读者点一下就收起，
// 下次访问按他保存的状态来。

import { shouldExpandFolder } from "../../util/explorer-expand"

// 构建时由 quartz/plugins/emitters/componentResources.ts 在同一 IIFE 里注入
declare const EXPLORER_EXPAND_DEPTH: number

const SAVED_KEY = "fileTree"

const savedCollapseState = (): Map<string, boolean> => {
  try {
    const raw = JSON.parse(localStorage.getItem(SAVED_KEY) || "[]")
    if (!Array.isArray(raw)) return new Map()
    return new Map(
      raw
        .filter((entry) => entry && typeof entry.path === "string")
        .map((entry) => [entry.path as string, Boolean(entry.collapsed)]),
    )
  } catch {
    return new Map()
  }
}

// 目录节点逐层嵌套渲染：子目录的 .folder-container 在父目录的 .folder-outer > ul > li 里，
// 而 .folder-container 与 .folder-outer 是同级兄弟（不在彼此的祖先链上）。
// 所以数祖先里的 .folder-outer 才是层级；顶层目录为 0。
const folderDepth = (container: HTMLElement, root: Element): number => {
  let depth = 0
  for (let el = container.parentElement; el && el !== root; el = el.parentElement) {
    if (el.classList.contains("folder-outer")) depth++
  }
  return depth
}

const expandUnknownFolders = () => {
  const saved = savedCollapseState()
  for (const container of document.querySelectorAll<HTMLElement>(".explorer .folder-container")) {
    if (container.dataset.explorerExpanded === "1") continue
    const outer = container.nextElementSibling
    if (!outer || !outer.classList.contains("folder-outer")) continue
    container.dataset.explorerExpanded = "1"
    const root = container.closest(".explorer")
    if (!root) continue
    const savedCollapsed = saved.get(container.dataset.folderpath ?? "") === true
    if (!shouldExpandFolder(folderDepth(container, root), EXPLORER_EXPAND_DEPTH, savedCollapsed))
      continue
    outer.classList.add("open")
  }
}

let scheduled = false
const scheduleExpand = () => {
  if (scheduled) return
  scheduled = true
  requestAnimationFrame(() => {
    scheduled = false
    expandUnknownFolders()
  })
}

// 文件树是异步按 contentIndex 渲染的，SPA 导航会把它整块换掉
new MutationObserver(scheduleExpand).observe(document.body, {
  childList: true,
  subtree: true,
})
document.addEventListener("nav", scheduleExpand)
scheduleExpand()
