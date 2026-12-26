import path from "path"

/**
 * 产物 HTML 的可观察面：只读文本，不碰插件内部。
 *
 * 这些函数供多个测试文件共享（链接解析、附件引用、编码断言的口径必须一致），
 * 判定一律"从产物页出发能否命中真实产物文件"，不断言 HTML 结构的字面形状。
 * CSS 段落只做编译样式表的归一化查询。
 */

/** 产物页的可见文本：去标签、解码空白，用来判断"这段文字在不在这页上"。 */
export const plainText = (html: string) =>
  html
    .replace(/<[^>]*>/g, "")
    .replace(/&[a-z]+;|&#\d+;/gi, " ")
    .replace(/\s+/g, " ")
    .trim()

/** 产物里一个 <a> 的可观察属性：显示文本、href、class 列表。 */
export interface Anchor {
  text: string
  href: string
  classes: string[]
}

export function anchors(html: string): Anchor[] {
  return [...html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)].map((m) => {
    const attrs = m[1]
    return {
      href: /\bhref="([^"]*)"/.exec(attrs)?.[1] ?? "",
      classes: (/\bclass="([^"]*)"/.exec(attrs)?.[1] ?? "").split(/\s+/).filter(Boolean),
      text: plainText(m[2]),
    }
  })
}

/** 去掉锚点并解码：产物里的内部 URL 是百分号编码的，产物文件名不是。 */
export const withoutAnchor = (href: string) => decodeURI(href.split("#")[0])

/** href 从产物页面出发解析到实际文件；prettyLinks 去掉 .html，两种形态都算命中。 */
export function resolveHref(files: string[], fromPage: string, href: string): string | undefined {
  const clean = withoutAnchor(href)
  if (!clean || clean.startsWith("#")) return undefined
  const target = path.posix.normalize(
    path.posix.join(path.posix.dirname(fromPage), decodeURI(clean)),
  )
  const candidates = [target, `${target}.html`, path.posix.join(target, "index.html")]
  return candidates.find((candidate) => files.includes(candidate))
}

export const anchorFor = (list: Anchor[], text: string) => list.find((a) => a.text === text)

export const imageSources = (html: string) =>
  [...html.matchAll(/<img\b[^>]*?\bsrc="([^"]+)"/gi)].map((m) => m[1])

export const isEncoded = (url: string) => /%[0-9A-F]{2}/i.test(url)

/** 归一化编译后的 CSS：Sass/minifier 会转义 `#` 并去掉属性值引号，压缩后已无空白。 */
const normalizeCss = (css: string) =>
  css.replaceAll("\\#", "#").replaceAll('"', "").replace(/\s+/g, "")

/** 在编译后的样式表里找第一条匹配 selector 的规则体（不含花括号/空白）；找不到返回 undefined。 */
export function cssRuleBody(css: string, selector: string): string | undefined {
  const normalized = normalizeCss(css)
  const needle = normalizeCss(selector)
  let at = normalized.indexOf(needle)
  while (at >= 0 && !["{", ","].includes(normalized[at + needle.length] ?? "")) {
    at = normalized.indexOf(needle, at + 1)
  }
  if (at < 0) return undefined
  const open = normalized.indexOf("{", at)
  const end = open < 0 ? -1 : normalized.indexOf("}", open)
  return open < 0 || end < 0 ? undefined : normalized.slice(open + 1, end)
}
