export interface RedactionRule {
  from: string
  to: string
}

export interface GithubRepoMapping {
  root: string
  url: string
  ref: string
}

export interface KbRedactionConfig {
  replacements: Record<string, string>
  entries: Record<string, Record<string, string>>
  forbid: string[]
  githubRepos: GithubRepoMapping[]
}

export interface KbViolation {
  rule: string
  match: string
  line: number
  column: number
  message: string
}

export interface ScanOptions {
  forbid?: string[]
}

const ALLOWED_EMAIL_DOMAINS = new Set([
  "github.com",
  "users.noreply.github.com",
  "example.com",
  "example.org",
  "example.net",
])

/** 回环、公共 DNS、GitHub Pages 等文档里常见且无害的公网地址。 */
const ALLOWED_IPS = new Set([
  "0.0.0.0",
  "1.1.1.1",
  "1.0.0.1",
  "8.8.8.8",
  "8.8.4.4",
  "223.5.5.5",
  "223.6.6.6",
  "185.199.108.153",
  "185.199.109.153",
  "185.199.110.153",
  "185.199.111.153",
])

const SECRET_TOKEN_RE =
  /\b(?:sk-[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{16,}|github_pat_[A-Za-z0-9_]{20,}|xox[baprs]-[A-Za-z0-9-]{10,}|AKIA[0-9A-Z]{16})\b/g
const PRIVATE_KEY_RE = /-----BEGIN [A-Z ]*PRIVATE KEY-----/g
const TAILNET_HOST_RE = /\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.ts\.net\b/gi
const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g
// 左侧必须是路径边界，避免把 control_center/recents/home/back、./home/alice 等相对路径误判为家庭目录。
const HOME_PATH_RE =
  /(?<![\w.-])(?:\/(?:home|Users)\/[A-Za-z0-9._-]+|[A-Za-z]:\\Users\\[A-Za-z0-9._-]+)/g
const LOCAL_GITHUB_PATH_RE = /~\/projects\/github\/[^\s`'"<>()\[\]{}|,;:!?，。；：、！？）】》]+/g
const IPV4_RE = /\b(?:\d{1,3}\.){3}\d{1,3}\b/g
const REGEX_SPECIALS_RE = /[.*+?^$\{\}()|[\]\\]/g

const lineColumn = (text: string, index: number): { line: number; column: number } => {
  let line = 1
  let lastBreak = -1
  for (let i = 0; i < index; i++) {
    if (text.charCodeAt(i) === 10) {
      line += 1
      lastBreak = i
    }
  }
  return { line, column: index - lastBreak }
}

const escapeRegex = (value: string) => value.replace(REGEX_SPECIALS_RE, "\\$&")

const isLoopback = (octets: number[]) => octets[0] === 127

const isDocumentationIp = (octets: number[]) => {
  const [a, b, c] = octets
  return (
    (a === 192 && b === 0 && c === 2) ||
    (a === 198 && b === 51 && c === 100) ||
    (a === 203 && b === 0 && c === 113)
  )
}

/**
 * 扫描一段公开文本，返回所有敏感模式命中。
 * 只认高信号模式：令牌/私钥、tailnet MagicDNS、个人邮箱、家庭目录路径、非回环/非文档 IP、
 * 以及调用方从私密配置传入的禁用词（字面量，大小写不敏感）。
 */
export function scanKbText(text: string, options: ScanOptions = {}): KbViolation[] {
  const violations: KbViolation[] = []
  const add = (rule: string, match: string, index: number, message: string) => {
    const pos = lineColumn(text, index)
    violations.push({ rule, match, line: pos.line, column: pos.column, message })
  }

  let match: RegExpExecArray | null
  SECRET_TOKEN_RE.lastIndex = 0
  while ((match = SECRET_TOKEN_RE.exec(text))) {
    add("secret-token", match[0], match.index, "疑似访问令牌或密钥")
  }

  PRIVATE_KEY_RE.lastIndex = 0
  while ((match = PRIVATE_KEY_RE.exec(text))) {
    add("private-key", match[0], match.index, "私钥块不能公开")
  }

  TAILNET_HOST_RE.lastIndex = 0
  while ((match = TAILNET_HOST_RE.exec(text))) {
    add("tailnet-host", match[0], match.index, "tailnet MagicDNS 主机名")
  }

  EMAIL_RE.lastIndex = 0
  while ((match = EMAIL_RE.exec(text))) {
    const domain = match[0].slice(match[0].indexOf("@") + 1).toLowerCase()
    if (!ALLOWED_EMAIL_DOMAINS.has(domain)) {
      add("email", match[0], match.index, "个人邮箱或非白名单域名邮箱")
    }
  }

  HOME_PATH_RE.lastIndex = 0
  while ((match = HOME_PATH_RE.exec(text))) {
    add("home-path", match[0], match.index, "含用户名的本机绝对路径")
  }

  LOCAL_GITHUB_PATH_RE.lastIndex = 0
  while ((match = LOCAL_GITHUB_PATH_RE.exec(text))) {
    add(
      "local-github-path",
      match[0],
      match.index,
      "本机 GitHub 仓库路径；先通过 githubRepos 映射为公开 URL",
    )
  }

  IPV4_RE.lastIndex = 0
  while ((match = IPV4_RE.exec(text))) {
    const octets = match[0].split(".").map((part) => Number(part))
    if (octets.length !== 4 || octets.some((octet) => octet > 255)) continue
    if (ALLOWED_IPS.has(match[0]) || isLoopback(octets) || isDocumentationIp(octets)) continue
    add("ip-address", match[0], match.index, "真实 IP 地址（回环与文档地址除外）")
  }

  for (const term of options.forbid ?? []) {
    if (typeof term !== "string" || term === "") continue
    const re = new RegExp(escapeRegex(term), "gi")
    while ((match = re.exec(text))) {
      add("forbidden-term", match[0], match.index, "命中私密禁用词：" + term)
    }
  }

  return violations.sort((a, b) => a.line - b.line || a.column - b.column)
}

/** 按字面量全局替换；from 为空直接拒绝，避免配置写错时无声删字。 */
export function applyRedactions(text: string, rules: RedactionRule[]): string {
  if (!Array.isArray(rules)) throw new Error("redactions 必须是数组")
  return rules.reduce((current, rule) => {
    if (!rule || typeof rule.from !== "string" || rule.from === "" || typeof rule.to !== "string") {
      throw new Error("redaction 规则的 from 必须是非空字符串，to 必须是字符串")
    }
    return current.split(rule.from).join(rule.to)
  }, text)
}

const parseGithubRepos = (input: unknown): GithubRepoMapping[] => {
  if (input === undefined) return []
  if (!Array.isArray(input)) throw new Error("githubRepos 必须是数组")
  const seenRoots = new Set<string>()
  return input.map((item, index) => {
    if (typeof item !== "object" || item === null || Array.isArray(item)) {
      throw new Error("githubRepos[" + index + "] 必须是对象")
    }
    const record = item as Record<string, unknown>
    for (const key of Object.keys(record)) {
      if (!["root", "url", "ref"].includes(key)) {
        throw new Error("githubRepos[" + index + "] 含未知字段：" + key)
      }
    }
    if (typeof record.root !== "string" || record.root.trim() === "") {
      throw new Error("githubRepos[" + index + "].root 必须是非空字符串")
    }
    const root = record.root.trim().replace(/\/+$/, "")
    if (!root.startsWith("~/") && !root.startsWith("/")) {
      throw new Error("githubRepos[" + index + "].root 必须是 ~/ 或绝对路径：" + record.root)
    }
    if (root.includes("\0") || root.split("/").some((part) => part === "." || part === "..")) {
      throw new Error("githubRepos[" + index + "].root 含非法路径段：" + record.root)
    }
    if (seenRoots.has(root)) throw new Error("githubRepos root 重复：" + root)
    seenRoots.add(root)
    if (typeof record.url !== "string" || record.url.trim() === "") {
      throw new Error("githubRepos[" + index + "].url 必须是 GitHub 仓库地址")
    }
    const url = record.url
      .trim()
      .replace(/\/+$/, "")
      .replace(/\.git$/, "")
    if (!/^https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(url)) {
      throw new Error(
        "githubRepos[" + index + "].url 只支持 https://github.com/<owner>/<repo>：" + record.url,
      )
    }
    let ref = "main"
    if (record.ref !== undefined) {
      if (typeof record.ref !== "string" || record.ref.trim() === "") {
        throw new Error("githubRepos[" + index + "].ref 必须是非空字符串")
      }
      ref = record.ref.trim().replace(/^\/+|\/+$/g, "")
      if (
        ref === "" ||
        ref.split("/").some((part) => part === "" || part === "." || part === "..") ||
        !/^[A-Za-z0-9._/-]+$/.test(ref)
      ) {
        throw new Error("githubRepos[" + index + "].ref 含非法字符：" + record.ref)
      }
    }
    return { root, url, ref }
  })
}

/** 校验并补全私密脱敏配置；空文件/缺字段按空配置处理。 */
export function validateRedactionConfig(input: unknown): KbRedactionConfig {
  if (input === undefined || input === null) {
    return { replacements: {}, entries: {}, forbid: [], githubRepos: [] }
  }
  if (typeof input !== "object" || Array.isArray(input)) {
    throw new Error("脱敏配置必须是 JSON 对象")
  }
  const raw = input as Record<string, unknown>
  const allowedKeys = new Set(["replacements", "entries", "forbid", "githubRepos"])
  for (const key of Object.keys(raw)) {
    if (!allowedKeys.has(key)) throw new Error("脱敏配置含未知字段：" + key)
  }

  const replacements: Record<string, string> = {}
  if (raw.replacements !== undefined) {
    if (
      typeof raw.replacements !== "object" ||
      raw.replacements === null ||
      Array.isArray(raw.replacements)
    ) {
      throw new Error("replacements 必须是对象")
    }
    for (const [from, to] of Object.entries(raw.replacements as Record<string, unknown>)) {
      if (from === "") throw new Error("replacements 的键不能为空")
      if (typeof to !== "string") throw new Error("replacements 的值必须是字符串")
      replacements[from] = to
    }
  }

  const entries: Record<string, Record<string, string>> = {}
  if (raw.entries !== undefined) {
    if (typeof raw.entries !== "object" || raw.entries === null || Array.isArray(raw.entries)) {
      throw new Error("entries 必须是对象")
    }
    for (const [entryPath, mapValue] of Object.entries(raw.entries as Record<string, unknown>)) {
      if (typeof mapValue !== "object" || mapValue === null || Array.isArray(mapValue)) {
        throw new Error("entries." + entryPath + " 必须是对象")
      }
      const map: Record<string, string> = {}
      for (const [from, to] of Object.entries(mapValue as Record<string, unknown>)) {
        if (from === "") throw new Error("entries." + entryPath + " 的键不能为空")
        if (typeof to !== "string") throw new Error("entries." + entryPath + " 的值必须是字符串")
        map[from] = to
      }
      entries[entryPath] = map
    }
  }

  const forbid: string[] = []
  if (raw.forbid !== undefined) {
    if (!Array.isArray(raw.forbid)) throw new Error("forbid 必须是字符串数组")
    for (const item of raw.forbid) {
      if (typeof item !== "string" || item === "") throw new Error("forbid 只能包含非空字符串")
      forbid.push(item)
    }
  }

  const githubRepos = parseGithubRepos(raw.githubRepos)

  return { replacements, entries, forbid, githubRepos }
}

export function formatViolations(violations: KbViolation[]): string[] {
  return violations.map(
    (v) =>
      "  L" +
      v.line +
      ":" +
      v.column +
      " [" +
      v.rule +
      "] " +
      v.message +
      " -> " +
      JSON.stringify(v.match),
  )
}
