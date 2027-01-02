#!/usr/bin/env tsx
/**
 * 探索树默认展开层数的浏览器冒烟检查（可选，不进 npm test 默认串行集）。
 *
 * 做什么：
 *   1. 把 quartz.config.yaml 的 configuration.explorerExpandDepth 临时改成 0 / 1，
 *      各构建一次到临时目录（finally 里还原配置）；
 *   2. 起本地静态服务 + headless Chrome，清 CDP 存储 / 禁用缓存 / 把页面拉到前台；
 *   3. 断言首页与任一深层页的 `.folder-outer.open` 集合：
 *      目录深度 < 上限的默认展开；上限外的只有当前页面路径上的祖先目录（上游自动展开）是 open；
 *   4. depth=0 构建上再跑静态归档浏览器检查：点击 /archive/staruml-doc/ 的快照链接应整页导航到
 *      /static/archive/staruml-doc/html-docs/index.html（不被 SPA 劫持），frame 请求全 200。
 *
 * 无 Chrome/Chromium 时打印 SKIP 并以 0 退出（CI 里不会红）。
 *
 * 用法：
 *   npm run check:explorer
 *   CHROME_BIN=/path/to/chrome npm run check:explorer
 *
 * 退出码：0 = 通过或 SKIP，1 = 断言失败 / 构建失败，2 = 用法或环境错误。
 */
import { spawn, spawnSync } from "node:child_process"
import { constants } from "node:fs"
import fs from "node:fs/promises"
import http from "node:http"
import os from "node:os"
import path from "node:path"

const ROOT = process.cwd()
const CONFIG_PATH = path.join(ROOT, "quartz.config.yaml")
const DEPTHS = [0, 1] as const

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

const usage = () => `用法: tsx scripts/check-explorer.ts`

const findChrome = async (): Promise<string | null> => {
  const candidates = [
    process.env.CHROME_BIN,
    path.join(os.homedir(), ".local/share/chrome-for-testing/chrome-linux64/chrome"),
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ].filter((item): item is string => Boolean(item))
  for (const candidate of candidates) {
    try {
      await fs.access(candidate, constants.X_OK)
      return candidate
    } catch {
      // try next candidate
    }
  }
  return null
}

type FolderState = { path: string; depth: number; open: boolean }
type PageState = { pathname: string; folders: FolderState[] }
type Pending = { resolve: (value: unknown) => void; reject: (error: Error) => void }
type CdpEvent = { method: string; params?: unknown; sessionId?: string }

class Cdp {
  private ws: WebSocket
  private nextId = 1
  private pending = new Map<number, Pending>()

  private constructor(ws: WebSocket) {
    this.ws = ws
    ws.addEventListener("message", (event) => {
      this.onMessage(String(event.data))
    })
  }

  static connect(url: string): Promise<Cdp> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(url)
      ws.addEventListener("open", () => resolve(new Cdp(ws)), { once: true })
      ws.addEventListener("error", () => reject(new Error(`无法连接 CDP: ${url}`)), { once: true })
    })
  }

  private listeners = new Map<string, ((msg: CdpEvent) => void)[]>()

  on(method: string, handler: (msg: CdpEvent) => void): () => void {
    const list = this.listeners.get(method) ?? []
    list.push(handler)
    this.listeners.set(method, list)
    return () => {
      this.listeners.set(
        method,
        (this.listeners.get(method) ?? []).filter((item) => item !== handler),
      )
    }
  }

  private onMessage(raw: string) {
    const msg = JSON.parse(raw) as {
      id?: number
      method?: string
      params?: unknown
      sessionId?: string
      result?: unknown
      error?: { message?: string }
    }
    if (msg.id === undefined) {
      if (msg.method) {
        for (const handler of this.listeners.get(msg.method) ?? []) handler(msg as CdpEvent)
      }
      return
    }
    const pending = this.pending.get(msg.id)
    if (!pending) return
    this.pending.delete(msg.id)
    if (msg.error) pending.reject(new Error(msg.error.message ?? "CDP error"))
    else pending.resolve(msg.result)
  }

  send<T = unknown>(
    method: string,
    params: Record<string, unknown> = {},
    sessionId?: string,
  ): Promise<T> {
    const id = this.nextId++
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, {
        resolve: resolve as (value: unknown) => void,
        reject,
      })
      const payload: Record<string, unknown> = { id, method, params }
      if (sessionId) payload.sessionId = sessionId
      this.ws.send(JSON.stringify(payload))
    })
  }

  close() {
    this.ws.close()
  }
}

const evaluate = async <T>(cdp: Cdp, sessionId: string, expression: string): Promise<T> => {
  const result = await cdp.send<{ result?: { value?: T }; exceptionDetails?: { text?: string } }>(
    "Runtime.evaluate",
    { expression, awaitPromise: true, returnByValue: true },
    sessionId,
  )
  if (result.exceptionDetails) {
    throw new Error(
      `页面脚本报错: ${result.exceptionDetails.text ?? JSON.stringify(result.exceptionDetails)}`,
    )
  }
  return result.result?.value as T
}

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".xml": "application/xml",
  ".txt": "text/plain; charset=utf-8",
}

const startServer = (root: string) =>
  new Promise<{ port: number; close: () => Promise<void> }>((resolve, reject) => {
    const server = http.createServer(async (req, res) => {
      try {
        const url = new URL(req.url ?? "/", "http://127.0.0.1")
        let rel = decodeURIComponent(url.pathname)
        if (rel.endsWith("/")) rel += "index.html"
        let file = path.resolve(root, "." + rel)
        if (!file.startsWith(root + path.sep) && file !== root) {
          res.writeHead(403)
          res.end("forbidden")
          return
        }
        let stat = await fs.stat(file).catch(() => null)
        if (!stat?.isFile() && !path.extname(file)) {
          const htmlFile = file + ".html"
          const htmlStat = await fs.stat(htmlFile).catch(() => null)
          if (htmlStat?.isFile()) {
            file = htmlFile
            stat = htmlStat
          }
        }
        if (!stat?.isFile()) {
          res.writeHead(404)
          res.end("not found")
          return
        }
        const body = await fs.readFile(file)
        res.writeHead(200, {
          "content-type": MIME[path.extname(file)] ?? "application/octet-stream",
        })
        res.end(body)
      } catch (error) {
        res.writeHead(500)
        res.end(String((error as Error).message))
      }
    })
    server.on("error", reject)
    server.listen(0, "127.0.0.1", () => {
      const address = server.address()
      if (!address || typeof address === "string") {
        reject(new Error("拿不到本地服务端口"))
        return
      }
      resolve({
        port: address.port,
        close: () => new Promise<void>((done) => server.close(() => done())),
      })
    })
  })

const findDeepPage = async (outDir: string): Promise<string | null> => {
  const entries = await fs.readdir(outDir, { recursive: true, withFileTypes: true })
  const dirs = entries
    .filter((entry) => entry.isFile() && entry.name === "index.html")
    .map((entry) => path.relative(outDir, path.join(entry.parentPath, entry.name)))
    .map((rel) => rel.split(path.sep).slice(0, -1))
    .filter((parts) => parts.length >= 2 && !parts.includes("tags") && !parts.includes("static"))
  if (dirs.length === 0) return null
  dirs.sort((a, b) => a.length - b.length || a.join("/").localeCompare(b.join("/")))
  return "/" + dirs[0].map(encodeURIComponent).join("/") + "/"
}

const waitForDevToolsPort = async (profileDir: string): Promise<string> => {
  const file = path.join(profileDir, "DevToolsActivePort")
  const deadline = Date.now() + 15000
  while (Date.now() < deadline) {
    try {
      const text = await fs.readFile(file, "utf8")
      const lines = text.trim().split("\n")
      if (lines.length >= 2 && lines[0] && lines[1]?.startsWith("/")) {
        return `ws://127.0.0.1:${lines[0].trim()}${lines[1].trim()}`
      }
    } catch {
      // chrome 还在启动
    }
    await sleep(100)
  }
  throw new Error(`Chrome 15s 内没有写出 ${file}`)
}

const buildSite = (outDir: string): void => {
  const cli = path.join(ROOT, "quartz/bootstrap-cli.mjs")
  const result = spawnSync(process.execPath, [cli, "build", "-o", outDir, "--concurrency=1"], {
    cwd: ROOT,
    encoding: "utf8",
    timeout: 180000,
  })
  if (result.status !== 0) {
    const tail = `${result.stdout ?? ""}\n${result.stderr ?? ""}`
      .trim()
      .split("\n")
      .slice(-20)
      .join("\n")
    throw new Error(`quartz build 失败 (exit ${result.status}):\n${tail}`)
  }
}

const isAncestorFolder = (folderPath: string, pagePathname: string): boolean => {
  const folder = folderPath.replace(/\/index$/, "").replace(/^\/+|\/+$/g, "")
  const page = pagePathname.replace(/^\/+|\/+$/g, "")
  if (!folder) return false
  return page === folder || page.startsWith(folder + "/")
}

const readPageState = (cdp: Cdp, sessionId: string): Promise<PageState> =>
  evaluate<PageState>(
    cdp,
    sessionId,
    `(() => {
      const root = document.querySelector(".explorer")
      const folders = []
      for (const container of document.querySelectorAll(".explorer .folder-container")) {
        const outer = container.nextElementSibling
        let depth = 0
        for (let el = container.parentElement; el && el !== root; el = el.parentElement) {
          if (el.classList.contains("folder-outer")) depth++
        }
        folders.push({
          path: container.dataset.folderpath || "",
          depth,
          open: !!outer && outer.classList.contains("open"),
        })
      }
      let pathname = location.pathname
      try { pathname = decodeURIComponent(pathname) } catch {}
      return { pathname, folders }
    })()`,
  )

type NetworkResponse = { url: string; status: number }

/**
 * 静态归档 SPA 路由浏览器检查：
 *   - 从 /archive/staruml-doc/ 点击归档快照链接（带 data-router-ignore）；
 *   - 断言整页导航到 /static/archive/staruml-doc/html-docs/index.html（而不是被 SPA 劫持改 body）；
 *   - 断言 frameset 的 frame 全部落在 /static/archive/staruml-doc/html-docs/ 下且无 4xx/5xx。
 * 生产页的链接是绝对 URL，本地检查把 href 的 origin 换成本地服务，路径与属性保持原样。
 */
const checkArchiveRouting = async (
  cdp: Cdp,
  sessionId: string,
  origin: string,
): Promise<string[]> => {
  const failures: string[] = []
  const wantPath = "/static/archive/staruml-doc/html-docs/index.html"
  const archiveResponses: NetworkResponse[] = []
  const unsubscribe = cdp.on("Network.responseReceived", (event) => {
    const params = event.params as { response?: { url?: string; status?: number } } | undefined
    const url = params?.response?.url
    const status = params?.response?.status
    if (!url || typeof status !== "number") return
    if (url.includes("/static/archive/staruml-doc/")) {
      archiveResponses.push({ url, status })
    }
  })
  try {
    await cdp.send("Page.navigate", { url: origin + "/archive/staruml-doc/" }, sessionId)
    const readyDeadline = Date.now() + 15000
    let clicked: { found: boolean; routerIgnore?: boolean; href?: string } = { found: false }
    while (Date.now() < readyDeadline) {
      await sleep(150)
      clicked = await evaluate<{ found: boolean; routerIgnore?: boolean; href?: string }>(
        cdp,
        sessionId,
        `(() => {
          const want = ${JSON.stringify(wantPath)}
          if (document.readyState !== "complete") return { found: false }
          const anchors = Array.from(document.querySelectorAll("a"))
          const target = anchors.find((el) => {
            try { return new URL(el.getAttribute("href") || el.href, location.href).pathname === want } catch { return false }
          })
          if (!target) return { found: false }
          const result = {
            found: true,
            routerIgnore: "routerIgnore" in target.dataset,
            href: target.href,
          }
          const local = new URL(target.getAttribute("href") || target.href, location.href)
          local.protocol = location.protocol
          local.host = location.host
          target.href = local.toString()
          target.click()
          return result
        })()`,
      )
      if (clicked.found) break
    }
    if (!clicked.found) {
      failures.push("归档检查: /archive/staruml-doc/ 页面找不到快照链接")
      return failures
    }
    if (!clicked.routerIgnore) {
      failures.push("归档检查: 快照链接缺少 data-router-ignore（SPA 会劫持整页导航）")
    }
    const navDeadline = Date.now() + 15000
    let pathname = ""
    while (Date.now() < navDeadline) {
      await sleep(150)
      const status = await evaluate<{ pathname: string; ready: string }>(
        cdp,
        sessionId,
        `({ pathname: location.pathname, ready: document.readyState })`,
      )
      pathname = status.pathname
      if (pathname === wantPath && status.ready === "complete") break
    }
    if (pathname !== wantPath) {
      failures.push(
        `归档检查: 点击快照链接后 pathname=${JSON.stringify(pathname)}，期望 ${JSON.stringify(wantPath)}（疑似被 SPA 劫持）`,
      )
    }
    // 等 frameset 子帧与子资源请求完成
    const frameDeadline = Date.now() + 10000
    while (Date.now() < frameDeadline) {
      await sleep(200)
      const frameCount = await evaluate<number>(
        cdp,
        sessionId,
        `document.querySelectorAll("frame, iframe").length`,
      )
      const allLoaded = await evaluate<boolean>(
        cdp,
        sessionId,
        `Array.from(document.querySelectorAll("frame, iframe")).every((el) => {
          try {
            const doc = el.contentDocument
            const base = el.contentWindow?.location?.href || ""
            return Boolean(doc) && doc.readyState === "complete" && base !== "about:blank"
          } catch { return false }
        })`,
      )
      if (frameCount > 0 && allLoaded) break
    }
    const frames = await evaluate<string[]>(
      cdp,
      sessionId,
      `Array.from(document.querySelectorAll("frame, iframe")).map((el) => {
        try { return el.contentWindow?.location?.href || new URL(el.getAttribute("src") || "", location.href).toString() }
        catch { return new URL(el.getAttribute("src") || "", location.href).toString() }
      })`,
    )
    const archiveRoot = origin + "/static/archive/staruml-doc/html-docs/"
    if (frames.length === 0) {
      failures.push("归档检查: 快照页面没有任何 frame/iframe（frameset 结构可能被破坏）")
    }
    for (const frame of frames) {
      if (!frame.startsWith(archiveRoot)) {
        failures.push(`归档检查: frame ${frame} 不在 ${archiveRoot} 下`)
      }
    }
    await sleep(300)
    const badResponses = archiveResponses.filter((item) => item.status >= 400)
    if (badResponses.length > 0) {
      for (const item of badResponses) {
        failures.push(`归档检查: ${item.url} -> HTTP ${item.status}`)
      }
    }
    const okArchive = archiveResponses.filter((item) => item.status === 200)
    if (okArchive.length === 0) {
      failures.push("归档检查: 未观察到任何 /static/archive/staruml-doc/ 的 200 响应")
    }
    if (failures.length === 0) {
      process.stdout.write(
        `  archive click pathname=[${pathname}] frames=[${frames.length}] archive200=[${okArchive.length}]\n`,
      )
    }
    return failures
  } finally {
    unsubscribe()
  }
}

const checkDepth = async (
  chromeBin: string,
  depthLimit: number,
  outDir: string,
  tempRoot: string,
): Promise<void> => {
  const server = await startServer(outDir)
  const origin = `http://127.0.0.1:${server.port}`
  const profileDir = await fs.mkdtemp(path.join(tempRoot, `profile-${depthLimit}-`))
  const chrome = spawn(
    chromeBin,
    [
      "--headless=new",
      "--no-sandbox",
      "--disable-gpu",
      "--disable-dev-shm-usage",
      "--no-first-run",
      "--no-default-browser-check",
      "--remote-debugging-port=0",
      `--user-data-dir=${profileDir}`,
      "about:blank",
    ],
    { stdio: "ignore" },
  )
  let cdp: Cdp | null = null
  try {
    const wsUrl = await waitForDevToolsPort(profileDir)
    cdp = await Cdp.connect(wsUrl)
    const { targetId } = await cdp.send<{ targetId: string }>("Target.createTarget", {
      url: "about:blank",
    })
    const { sessionId } = await cdp.send<{ sessionId: string }>("Target.attachToTarget", {
      targetId,
      flatten: true,
    })
    await cdp.send("Page.enable", {}, sessionId)
    await cdp.send("Network.enable", {}, sessionId)
    await cdp.send("Network.setCacheDisabled", { cacheDisabled: true }, sessionId)
    await cdp.send("Page.bringToFront", {}, sessionId)

    const deepPath = await findDeepPage(outDir)
    const targets = ["/", ...(deepPath ? [deepPath] : [])]
    const failures: string[] = []

    for (const targetPath of targets) {
      await cdp.send("Storage.clearDataForOrigin", { origin, storageTypes: "all" }, sessionId)
      await cdp.send("Page.navigate", { url: origin + targetPath }, sessionId)
      const deadline = Date.now() + 15000
      let state: PageState | null = null
      while (Date.now() < deadline) {
        await sleep(150)
        const status = await evaluate<{ ready: string; folders: number }>(
          cdp,
          sessionId,
          `({ ready: document.readyState, folders: document.querySelectorAll(".explorer .folder-container").length })`,
        )
        if (status.ready === "complete" && status.folders > 0) {
          await evaluate(
            cdp,
            sessionId,
            `new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 200))))`,
          )
          state = await readPageState(cdp, sessionId)
          break
        }
      }
      if (!state) {
        failures.push(`${targetPath}: 15s 内探索树没有渲染出来`)
        continue
      }
      if (state.folders.length === 0) {
        failures.push(`${targetPath}: 没有任何目录节点，无法校验`)
        continue
      }
      for (const folder of state.folders) {
        const ancestor = isAncestorFolder(folder.path, state.pathname)
        const expected = folder.depth < depthLimit || ancestor
        if (folder.open !== expected) {
          failures.push(
            `${targetPath}: folder ${folder.path || "(无 path)"} depth=${folder.depth} open=${folder.open}，期望 ${expected}（上限 ${depthLimit}，当前页祖先=${ancestor}）`,
          )
        }
      }
      if (targetPath === "/") {
        const topOpen = state.folders.filter((folder) => folder.depth === 0 && folder.open).length
        if (depthLimit === 0 && topOpen !== 0) {
          failures.push(`首页: 上限 0 不应展开任何目录，实际展开 ${topOpen} 个顶层目录`)
        }
        if (depthLimit >= 1 && topOpen === 0) {
          failures.push(`首页: 上限 ${depthLimit} 应展开顶层目录，实际一个都没展开`)
        }
      }
      const openPaths = state.folders.filter((folder) => folder.open).map((folder) => folder.path)
      process.stdout.write(`  depth=${depthLimit} ${targetPath} open=[${openPaths.join(", ")}]\n`)
    }
    if (depthLimit === 0) {
      failures.push(...(await checkArchiveRouting(cdp, sessionId, origin)))
    }
    if (failures.length > 0) {
      for (const failure of failures) process.stdout.write(`  ✗ ${failure}\n`)
      throw new Error(`explorerExpandDepth=${depthLimit} 断言失败（${failures.length} 条）`)
    }
  } finally {
    if (cdp) cdp.close()
    chrome.kill("SIGKILL")
    // 等 Chrome 真正退出再删 profile：立刻 fs.rm 会撞 ENOTEMPTY（进程还在写 Default/）
    await new Promise<void>((resolve) => {
      if (chrome.exitCode !== null || chrome.signalCode !== null) {
        resolve()
        return
      }
      const timer = setTimeout(() => {
        chrome.kill("SIGKILL")
        resolve()
      }, 5000)
      chrome.once("exit", () => {
        clearTimeout(timer)
        resolve()
      })
    })
    await server.close()
  }
}

const main = async () => {
  if (process.argv.includes("--help") || process.argv.includes("-h")) {
    process.stdout.write(usage() + "\n")
    return 0
  }
  if (process.argv.length > 2) {
    process.stderr.write(usage() + "\n")
    return 2
  }
  const chromeBin = await findChrome()
  if (!chromeBin) {
    process.stdout.write(
      "SKIP 未找到 Chrome/Chromium（可用 CHROME_BIN 指定可执行文件）；跳过探索树浏览器检查\n",
    )
    return 0
  }
  const originalConfig = await fs.readFile(CONFIG_PATH, "utf8")
  const anchor = /^(\s*explorerExpandDepth:\s*)\S+$/m
  if (!anchor.test(originalConfig)) {
    process.stderr.write("quartz.config.yaml 里找不到 configuration.explorerExpandDepth 行\n")
    return 2
  }
  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "notes-check-explorer-"))
  let tempLeft = false
  try {
    for (const depth of DEPTHS) {
      const outDir = path.join(tempRoot, `out-${depth}`)
      await fs.writeFile(CONFIG_PATH, originalConfig.replace(anchor, `$1${depth}`), "utf8")
      try {
        process.stdout.write(`构建 explorerExpandDepth=${depth} -> ${outDir}\n`)
        buildSite(outDir)
      } finally {
        await fs.writeFile(CONFIG_PATH, originalConfig, "utf8")
      }
      process.stdout.write(`检查 explorerExpandDepth=${depth}\n`)
      await checkDepth(chromeBin, depth, outDir, tempRoot)
    }
    process.stdout.write("✓ 探索树默认展开层数 + 静态归档路由浏览器检查通过\n")
    return 0
  } catch (error) {
    tempLeft = true
    process.stderr.write(`✗ ${(error as Error).message}\n`)
    process.stderr.write(`临时目录保留在 ${tempRoot}\n`)
    return 1
  } finally {
    await fs.writeFile(CONFIG_PATH, originalConfig, "utf8")
    if (!tempLeft) {
      await fs.rm(tempRoot, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
    }
  }
}

main().then(
  (code) => process.exit(code),
  (error) => {
    process.stderr.write(`${(error as Error).stack ?? String(error)}\n`)
    process.exit(1)
  },
)
