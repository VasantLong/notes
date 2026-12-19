import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import path from "node:path"
import { JSX } from "preact/jsx-runtime"
import { StaticResources } from "./resources"
import { QuartzPluginData } from "../plugins/vfile"

/**
 * Quartz 插件把第三方库地址硬编码在 `externalResources()` 里（latex 的 KaTeX、graph 运行时注入的
 * d3/pixi、OFM 的 mermaid），站点配置改不掉它们。本站要求产物不请求任何第三方域名（规格故事 29），
 * 所以这些地址在收集阶段统一改写到自托管路径下——多数是 `quartz/static/vendor/` 里的副本，
 * 也可以是 `quartz/static/` 下手写的适配器（mermaid 就是：它的载入器见 `quartz/static/mermaid-loader.js`）。
 *
 * 副本由 `scripts/vendor-third-party.sh` 生成：改这里的键（URL 里的版本）时，同步改脚本里的版本。
 * 上游插件升级后 CDN 地址会变，映射表命中不到时产物测试（test/site-skeleton.test.ts）会立刻红。
 */
export const SELF_HOSTED_RESOURCES: Record<string, string> = {
  // @quartz-community/latex 硬编码 katex@0.16.11
  "https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css":
    "/static/vendor/katex/katex.min.css",
  "https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/contrib/copy-tex.min.js":
    "/static/vendor/katex/copy-tex.min.js",
  // @quartz-community/obsidian-flavored-markdown 硬编码 mermaid@11.4.0 的 ESM 地址，落点是载入器薄壳；
  // 离线分支另注入 UMD 单文件，直接落到 vendored 副本
  "https://cdnjs.cloudflare.com/ajax/libs/mermaid/11.4.0/mermaid.esm.min.mjs":
    "/static/mermaid-loader.js",
  "https://cdnjs.cloudflare.com/ajax/libs/mermaid/11.4.0/mermaid.min.js":
    "/static/vendor/mermaid/mermaid.min.js",
  // @quartz-community/graph 在浏览器里动态注入 d3 / pixi.js：旧版用主版本范围，1.1.2 起写死精确版本
  "https://cdn.jsdelivr.net/npm/d3@7/dist/d3.min.js": "/static/vendor/d3.min.js",
  "https://cdn.jsdelivr.net/npm/d3@7.9.2/dist/d3.min.js": "/static/vendor/d3.min.js",
  "https://cdn.jsdelivr.net/npm/pixi.js@8/dist/pixi.js": "/static/vendor/pixi.min.js",
  "https://cdn.jsdelivr.net/npm/pixi.js@8.23.0/dist/pixi.min.js": "/static/vendor/pixi.min.js",
}

const localSriCache = new Map<string, string>()

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

/** 插件的 SRI 哈希是按 CDN 原始字节算的；换到自托管副本后必须按本地文件重算，否则浏览器拒绝加载。 */
function localSri(localUrl: string, algorithm: string): string {
  const key = `${algorithm} ${localUrl}`
  const cached = localSriCache.get(key)
  if (cached) return cached
  const relative = localUrl.replace(/^\/static\//, "")
  if (relative === localUrl) {
    throw new Error(`自托管资源不在 /static/ 下，无法计算 SRI：${localUrl}`)
  }
  const filePath = path.join(process.cwd(), "quartz", "static", relative)
  let body: Buffer
  try {
    body = readFileSync(filePath)
  } catch (error) {
    throw new Error(`读取自托管资源失败，无法计算 SRI：${filePath}`, { cause: error })
  }
  const integrity = `${algorithm}-${createHash(algorithm).update(body).digest("base64")}`
  localSriCache.set(key, integrity)
  return integrity
}

/** 精确匹配的地址直接换掉；内联脚本/样式里嵌着的地址逐条替换，紧邻的 SRI 哈希同步重算。 */
export function localizeUrls(text: string): string {
  let out = text
  for (const [cdnUrl, localUrl] of Object.entries(SELF_HOSTED_RESOURCES)) {
    if (!out.includes(cdnUrl)) continue
    const escaped = escapeRegExp(cdnUrl)

    // 插件脚本里的 `load(url, integrity, globalName)`：哈希紧跟在地址后面
    const adjacentAfter = new RegExp(
      `(["'])${escaped}\\1(\\s*[,:]\\s*)(["'])(sha(?:256|384|512))-[A-Za-z0-9+/=]+\\3`,
      "g",
    )
    out = out.replace(
      adjacentAfter,
      (_match, openUrl, separator, openHash, algorithm) =>
        `${openUrl}${localUrl}${openUrl}${separator}${openHash}${localSri(localUrl, algorithm)}${openHash}`,
    )

    // 反向顺序：`{ integrity, src }` 或 `"integrity": "...", "src": "..."`
    const adjacentBefore = new RegExp(
      `(["'])(sha(?:256|384|512))-[A-Za-z0-9+/=]+\\1(\\s*[,:]\\s*)(["'])${escaped}\\4`,
      "g",
    )
    out = out.replace(
      adjacentBefore,
      (_match, openHash, algorithm, separator, openUrl) =>
        `${openHash}${localSri(localUrl, algorithm)}${openHash}${separator}${openUrl}${localUrl}${openUrl}`,
    )

    out = out.split(cdnUrl).join(localUrl)

    // HTML / JSX 字符串里的 <script src="..." integrity="...">
    const tagWithLocalUrl = new RegExp(
      `<[^>]*\\b(?:src|href)=(["'])${escapeRegExp(localUrl)}\\1[^>]*>`,
      "g",
    )
    const integrityAttr = /(\bintegrity=(["']))(sha(?:256|384|512))-[A-Za-z0-9+/=]+(\2)/gi
    out = out.replace(tagWithLocalUrl, (tag) =>
      tag.replace(
        integrityAttr,
        (_match, prefix, _quote, algorithm, closingQuote) =>
          `${prefix}${localSri(localUrl, algorithm)}${closingQuote}`,
      ),
    )
  }
  return out
}

type HeadResource = StaticResources["additionalHead"][number]
type HeadValue = JSX.Element | string | number | boolean | null | undefined | HeadValue[]

/** 插件可以把 <link>/<noscript> 等 JSX 放进 additionalHead，递归改写其中的字符串属性/子节点。 */
function localizeHeadValue(value: HeadValue): HeadValue {
  if (typeof value === "string") return localizeUrls(value)
  if (Array.isArray(value)) return value.map(localizeHeadValue)
  if (value && typeof value === "object" && "props" in value) {
    const vnode = value as { props?: Record<string, HeadValue> }
    if (vnode.props) {
      return {
        ...vnode,
        props: Object.fromEntries(
          Object.entries(vnode.props).map(([key, prop]) => [key, localizeHeadValue(prop)]),
        ),
      } as JSX.Element
    }
  }
  return value
}

function localizeHeadResource(resource: HeadResource): HeadResource {
  if (typeof resource === "function") {
    return ((pageData: QuartzPluginData) =>
      localizeHeadValue(resource(pageData)) as JSX.Element) as HeadResource
  }
  return localizeHeadValue(resource) as HeadResource
}

/** 就地改写插件交上来的 CSS/JS/additionalHead 资源，让它们指向自托管副本。 */
export function localizeThirdPartyResources(resources: StaticResources): void {
  for (const css of resources.css) {
    css.content = localizeUrls(css.content)
  }
  for (const js of resources.js) {
    if (js.contentType === "external") {
      js.src = localizeUrls(js.src)
    } else {
      js.script = localizeUrls(js.script)
    }
  }
  resources.additionalHead = resources.additionalHead.map(localizeHeadResource)
}
