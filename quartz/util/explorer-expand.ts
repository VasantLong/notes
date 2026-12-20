/**
 * 文件树默认展开的层数决策。
 *
 * `depth` 是目录相对文件树根的层级（顶层目录为 0）；`limit` 是要默认展开的层数
 * （0 = 全折叠，1 = 只展开顶层目录，N = 展开前 N 层）。读者在本地显式收起过的目录
 * 永远不展开，层数上限只决定默认状态。
 */
export const shouldExpandFolder = (
  depth: number,
  limit: number,
  savedCollapsed: boolean,
): boolean => !savedCollapsed && depth < limit
