#!/usr/bin/env tsx
/**
 * KB 导出脚本：把知识库白名单里的词条单向导出进花园库（content/kb/）。
 *
 * 用法：
 *   npx tsx scripts/import-kb.ts --kb <knowledge-base 目录> [--to content/kb]
 *     [--allowlist scripts/kb-allowlist.json] [--redactions <私密脱敏配置>]
 *     [--check] [--dry-run]
 *
 * 未传 --redactions 时，若 <kb>/../.notes-kb-redactions.json 存在则自动加载；
 * 显式参数始终优先。
 *
 * 设计：
 * - content/kb/ 是生成物：只含白名单条目，重跑会更新变更并清掉不在白名单里的旧文件。
 * - 白名单条目用 repo（GitHub 仓库名）分目录：content/kb/<repo>/<文件名>.md；
 *   跨仓库的通用文档可用 to 显式指定 content/kb/ 下的相对路径。
 * - 先全量构建并过闸门，任一条失败则一条都不写（原子）。
 * - 脱敏规则（真实字面值）只放在仓库外的私密文件里，不进公开仓；本脚本只带通用模式。
 * - 公开 GitHub 仓的本机路径在私密配置 githubRepos 登记后自动转成 GitHub URL。
 *
 * 退出码：
 *   0  导出成功；--check 时表示无漂移
 *   1  --check 检测到漂移（待写入或待清理）
 *   2  用法或配置错误（参数、白名单/脱敏 JSON 形状、路径越界）
 *   3  内容错误（源文件缺失、字段不全、敏感模式命中、wikilink 目标未发布）——不写任何文件
 */
import fs from "node:fs/promises"
import path from "node:path"
import matter from "gray-matter"
import { format as formatMarkdown, resolveConfig } from "prettier"
import { stringify as stringifyYaml } from "yaml"

import { DESCRIPTION_MAX_LENGTH, validateEntry } from "../quartz/util/entry-contract"
import { normalizePublicRepoPaths } from "../quartz/util/kb-public-paths"
import { slugifyFilePath, type FilePath } from "../quartz/util/path"
import {
  applyRedactions,
  formatViolations,
  scanKbText,
  validateRedactionConfig,
  type KbRedactionConfig,
  type RedactionRule,
} from "../quartz/util/kb-redact"

const DEFAULT_TAG = "kb"
const DEFAULT_DEST = "content/kb"
const DEFAULT_ALLOWLIST = "scripts/kb-allowlist.json"
const WIKILINK_PATTERN = /!?\[\[([^\]\n]+)\]\]/g

interface AllowlistEntry {
  path: string
  target: string
  repo?: string
  tags: string[]
}

interface ImportOptions {
  kb: string
  to: string
  allowlist: string
  redactions?: string
  dryRun: boolean
  check: boolean
}

interface PlannedWrite {
  source: string
  target: string
  text: string
  changed: boolean
}

const parseArgs = (argv: string[]): ImportOptions | string => {
  const options: ImportOptions = {
    kb: "",
    to: DEFAULT_DEST,
    allowlist: DEFAULT_ALLOWLIST,
    dryRun: false,
    check: false,
  }
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index]
    const value = () => {
      const next = argv[++index]
      if (!next) throw new Error(arg + " 需要一个值")
      return next
    }
    try {
      switch (arg) {
        case "--kb":
          options.kb = value()
          break
        case "--to":
          options.to = value()
          break
        case "--allowlist":
          options.allowlist = value()
          break
        case "--redactions":
          options.redactions = value()
          break
        case "--dry-run":
          options.dryRun = true
          break
        case "--check":
          options.check = true
          break
        case "--help":
        case "-h":
          return "help"
        default:
          return "未知参数 " + arg
      }
    } catch (error) {
      return (error as Error).message
    }
  }
  if (!options.kb) return "缺少 --kb"
  return options
}

const normalizeEntryPath = (raw: string): string => {
  if (typeof raw !== "string" || raw.trim() === "") {
    throw new Error("白名单条目 path 必须是非空字符串")
  }
  const posix = raw.split("\\").join("/")
  if (posix.startsWith("/") || /^[A-Za-z]:/.test(posix)) {
    throw new Error("白名单 path 不能是绝对路径：" + raw)
  }
  const normalized = path.posix.normalize(posix)
  if (normalized === ".." || normalized.startsWith("../") || normalized.split("/").includes("..")) {
    throw new Error("白名单 path 不能越出知识库：" + raw)
  }
  if (!normalized.endsWith(".md")) throw new Error("白名单 path 必须是 .md 文件：" + raw)
  return normalized
}

const normalizeRepo = (raw: unknown, rel: string): string => {
  if (typeof raw !== "string" || raw.trim() === "") {
    throw new Error("白名单条目 repo 必须是非空字符串：" + rel)
  }
  const repo = raw.trim()
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(repo) || repo === "." || repo === "..") {
    throw new Error("白名单 repo 只能是不含路径分隔符的仓库名：" + raw)
  }
  return repo
}

const normalizeTargetPath = (raw: unknown, rel: string): string => {
  if (typeof raw !== "string" || raw.trim() === "") {
    throw new Error("白名单条目 to 必须是非空字符串：" + rel)
  }
  const posix = raw.trim().split("\\").join("/")
  if (posix.startsWith("/") || /^[A-Za-z]:/.test(posix)) {
    throw new Error("白名单 to 不能是绝对路径：" + raw)
  }
  const normalized = path.posix.normalize(posix)
  if (
    normalized === "." ||
    normalized === ".." ||
    normalized.startsWith("../") ||
    normalized.split("/").includes("..")
  ) {
    throw new Error("白名单 to 不能越出导出目录：" + raw)
  }
  if (!normalized.endsWith(".md")) throw new Error("白名单 to 必须是 .md 文件：" + raw)
  return normalized
}

const loadAllowlist = async (file: string): Promise<AllowlistEntry[]> => {
  const raw = JSON.parse(await fs.readFile(file, "utf8")) as unknown
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    throw new Error('白名单必须是 JSON 对象：{ "entries": [...] }')
  }
  const entriesRaw = (raw as Record<string, unknown>).entries
  if (!Array.isArray(entriesRaw)) throw new Error("白名单缺 entries 数组")
  const seen = new Set<string>()
  const targets = new Map<string, string>()
  const entries: AllowlistEntry[] = []
  for (const item of entriesRaw) {
    if (typeof item !== "object" || item === null || Array.isArray(item)) {
      throw new Error("白名单条目必须是对象")
    }
    const record = item as Record<string, unknown>
    const rel = normalizeEntryPath(record.path as string)
    if (seen.has(rel)) throw new Error("白名单条目重复：" + rel)
    seen.add(rel)
    if (record.repo !== undefined && record.to !== undefined) {
      throw new Error("白名单条目 repo 与 to 只能二选一：" + rel)
    }
    if (record.repo === undefined && record.to === undefined) {
      throw new Error("白名单条目必须提供 repo（按 GitHub 仓库名分目录）或 to：" + rel)
    }
    const repo = record.repo === undefined ? undefined : normalizeRepo(record.repo, rel)
    const to = record.to === undefined ? undefined : normalizeTargetPath(record.to, rel)
    const target = repo === undefined ? to : path.posix.join(repo, path.posix.basename(rel))
    if (!target) throw new Error("白名单条目缺少导出目标：" + rel)
    if (targets.has(target)) {
      throw new Error(
        "白名单导出路径冲突：" + target + "（" + targets.get(target) + " 与 " + rel + "）",
      )
    }
    targets.set(target, rel)
    const tagsRaw = record.tags === undefined ? [] : record.tags
    if (
      !Array.isArray(tagsRaw) ||
      tagsRaw.some((tag) => typeof tag !== "string" || tag.trim() === "")
    ) {
      throw new Error("条目 tags 必须是非空字符串数组：" + rel)
    }
    entries.push({
      path: rel,
      target,
      repo,
      tags: (tagsRaw as string[]).map((tag) => tag.trim()),
    })
  }
  return entries
}

const loadRedactions = async (file?: string): Promise<KbRedactionConfig> => {
  if (!file) return validateRedactionConfig({})
  const raw = JSON.parse(await fs.readFile(file, "utf8")) as unknown
  return validateRedactionConfig(raw)
}

const normalizeDate = (value: unknown, rel: string): string => {
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) throw new Error(rel + ": as_of 不是合法日期")
    return value.toISOString().slice(0, 10)
  }
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value.trim())) {
    throw new Error(rel + ": 缺 as_of（或不是 YYYY-MM-DD）")
  }
  const day = value.trim()
  if (Number.isNaN(Date.parse(day + "T00:00:00Z"))) {
    throw new Error(rel + ": as_of 不是合法日期：" + day)
  }
  return day
}

const titleFromBody = (body: string, rel: string): string => {
  const heading = body.match(/^#\s+(.+?)\s*$/m)
  if (heading) return heading[1].trim()
  return path.basename(rel, ".md").replace(/^\d+/, "").trim()
}

const buildEntryText = async (
  rel: string,
  raw: string,
  tags: string[],
  repo?: string,
): Promise<string> => {
  if (!/^---\r?\n/.test(raw)) throw new Error(rel + ": 缺 frontmatter（需要 summary / as_of）")
  const parsed = matter(raw)
  const data = parsed.data as Record<string, unknown>

  const summaryRaw =
    typeof data.summary === "string" ? data.summary.replace(/\s+/g, " ").trim() : ""
  if (!summaryRaw) throw new Error(rel + ": 缺 summary")
  const summaryLength = [...summaryRaw].length
  if (summaryLength > DESCRIPTION_MAX_LENGTH) {
    throw new Error(
      rel +
        ": summary 有 " +
        summaryLength +
        " 字，超过 description 上限 " +
        DESCRIPTION_MAX_LENGTH,
    )
  }

  const body = parsed.content.replace(/^\n+/, "")
  const title = titleFromBody(body, rel)
  const date = normalizeDate(data.as_of, rel)
  const allTags = Array.from(new Set([DEFAULT_TAG, ...(repo ? [repo] : []), ...tags])).filter(
    (tag) => tag !== "",
  )

  const frontmatter = {
    publish: true,
    title,
    description: summaryRaw,
    date,
    tags: allTags,
  }
  const contractViolations = validateEntry(frontmatter, rel.replace(/\.md$/i, ""))
  if (contractViolations.length > 0) {
    throw new Error(
      rel +
        ": 条目契约违规：" +
        contractViolations.map((v) => v.field + " " + v.message).join("; "),
    )
  }

  const front = stringifyYaml(frontmatter, { lineWidth: 0 }).trimEnd()
  const rawText = "---\n" + front + "\n---\n\n" + (body.endsWith("\n") ? body : body + "\n")
  const prettierOptions = await resolveConfig(rel)
  return formatMarkdown(rawText, { ...prettierOptions, parser: "markdown" })
}

const readIfExists = (file: string): Promise<string | undefined> =>
  fs.readFile(file, "utf8").catch(() => undefined)

const listMarkdown = async (dir: string): Promise<string[]> => {
  const out: string[] = []
  const walk = async (current: string): Promise<void> => {
    const items = await fs
      .readdir(current, { withFileTypes: true, recursive: false })
      .catch(() => null)
    if (!items) return
    for (const item of items) {
      if (item.name.startsWith(".")) continue
      const full = path.join(current, item.name)
      if (item.isDirectory()) await walk(full)
      else if (item.isFile() && item.name.toLowerCase().endsWith(".md")) {
        out.push(path.relative(dir, full).split(path.sep).join("/"))
      }
    }
  }
  await walk(dir)
  return out.sort()
}

const stripCode = (markdown: string): string =>
  markdown
    .replace(/^```[^\n]*\n[\s\S]*?^```[ \t]*$/gm, "")
    .replace(/``[^`]*``/g, "")
    .replace(/`[^`\n]*`/g, "")

const slugOf = (relPath: string): string => slugifyFilePath(relPath as FilePath)

const aliasesFromFrontmatter = (raw: string): string[] => {
  try {
    const data = matter(raw).data as Record<string, unknown>
    const value = data.aliases ?? data.alias
    if (typeof value === "string") {
      return value
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean)
    }
    if (Array.isArray(value)) {
      return value
        .filter((item) => typeof item === "string" || typeof item === "number")
        .map(String)
        .map((item) => item.trim())
        .filter(Boolean)
    }
  } catch {
    // frontmatter 解析失败留给构建与其他闸门报告
  }
  return []
}

const collectKnownSlugs = async (parsed: ImportOptions, planned: PlannedWrite[]) => {
  const contentRoot = path.dirname(path.resolve(parsed.to))
  const destRel = path.relative(contentRoot, path.resolve(parsed.to)).split(path.sep).join("/")
  const slugs = new Set<string>()
  for (const rel of await listMarkdown(contentRoot)) {
    if (destRel && destRel !== "." && (rel === destRel || rel.startsWith(destRel + "/"))) continue
    slugs.add(slugOf(rel))
    const raw = await readIfExists(path.join(contentRoot, rel))
    if (!raw) continue
    for (const alias of aliasesFromFrontmatter(raw)) {
      slugs.add(slugOf(/\.md$/i.test(alias) ? alias : alias + ".md"))
    }
  }
  for (const item of planned) {
    const rel = path
      .relative(contentRoot, path.resolve(parsed.to, item.target))
      .split(path.sep)
      .join("/")
    slugs.add(slugOf(rel))
  }
  return slugs
}

const wikilinkTargetSlug = (raw: string, fromContentRel: string): string => {
  const withoutAlias = raw.split("|")[0] ?? ""
  let target = withoutAlias.split("#")[0]?.trim() ?? ""
  if (!target) return ""
  target = target.normalize("NFC")
  if (target.startsWith("/")) target = target.slice(1)
  if (target.startsWith(".")) {
    target = path.posix.normalize(path.posix.join(path.posix.dirname(fromContentRel), target))
  }
  return slugOf(/\.md$/i.test(target) ? target : target + ".md")
}

const hasKnownTarget = (slug: string, slugs: Set<string>): boolean => {
  if (slugs.has(slug)) return true
  const parts = slug.split("/")
  const base = parts[parts.length - 1]
  if (parts.length === 1) {
    for (const known of slugs) {
      const knownParts = known.split("/")
      if (knownParts[knownParts.length - 1] === base) return true
      if (
        knownParts.length >= 2 &&
        knownParts[knownParts.length - 1] === "index" &&
        knownParts[knownParts.length - 2] === base
      ) {
        return true
      }
    }
    return false
  }
  for (const known of slugs) {
    if (known.endsWith("/" + slug)) return true
    if (known.endsWith("/" + slug + "/index")) return true
  }
  return false
}

const validateWikilinks = async (
  parsed: ImportOptions,
  planned: PlannedWrite[],
): Promise<string[]> => {
  const known = await collectKnownSlugs(parsed, planned)
  const contentRoot = path.dirname(path.resolve(parsed.to))
  const errors: string[] = []
  for (const item of planned) {
    const contentRel = path
      .relative(contentRoot, path.resolve(parsed.to, item.target))
      .split(path.sep)
      .join("/")
    const text = stripCode(item.text)
    const seen = new Set<string>()
    for (const match of text.matchAll(WIKILINK_PATTERN)) {
      const raw = match[1] ?? ""
      const target = (raw.split("|")[0] ?? "").split("#")[0]?.trim() ?? ""
      if (!target) continue
      const slug = wikilinkTargetSlug(raw, contentRel)
      if (!slug || hasKnownTarget(slug, known)) continue
      if (seen.has(target)) continue
      seen.add(target)
      errors.push(item.source + ": wikilink 目标未随导出发布或不在 content/ 中：" + target)
    }
  }
  return errors
}

export async function main(argv: string[]): Promise<number> {
  const parsed = parseArgs(argv)
  if (parsed === "help") {
    process.stdout.write(
      "用法: tsx scripts/import-kb.ts --kb <knowledge-base> [--to content/kb] [--allowlist scripts/kb-allowlist.json] [--redactions redactions.json] [--check] [--dry-run]\n" +
        "未传 --redactions 时若 <kb>/../.notes-kb-redactions.json 存在则自动加载\n",
    )
    return 0
  }
  if (typeof parsed === "string") {
    process.stderr.write(parsed + "\n")
    return 2
  }

  try {
    await fs.access(parsed.kb)
  } catch {
    process.stderr.write("读不到知识库目录：" + parsed.kb + "\n")
    return 2
  }

  let allowlist: AllowlistEntry[]
  let redactions: KbRedactionConfig
  try {
    allowlist = await loadAllowlist(parsed.allowlist)
    let redactionsFile = parsed.redactions
    if (!redactionsFile) {
      const sibling = path.resolve(parsed.kb, "..", ".notes-kb-redactions.json")
      if ((await readIfExists(sibling)) !== undefined) redactionsFile = sibling
    }
    redactions = await loadRedactions(redactionsFile)
  } catch (error) {
    process.stderr.write((error as Error).message + "\n")
    return 2
  }

  const errors: string[] = []
  const planned: PlannedWrite[] = []

  for (const entry of allowlist) {
    const rel = entry.path
    const sourcePath = path.join(parsed.kb, rel)
    let raw: string
    try {
      raw = await fs.readFile(sourcePath, "utf8")
    } catch {
      errors.push(rel + ": 知识库里找不到该文件（" + sourcePath + "）")
      continue
    }
    if (raw.trim() === "") {
      errors.push(rel + ": 空文件，不能导出")
      continue
    }

    const rules: RedactionRule[] = [
      ...Object.entries(redactions.replacements).map(([from, to]) => ({ from, to })),
      ...Object.entries(redactions.entries[rel] ?? {}).map(([from, to]) => ({ from, to })),
    ]
    let text: string
    try {
      const redacted = applyRedactions(raw, rules)
      const normalized = await normalizePublicRepoPaths(redacted, redactions.githubRepos)
      text = await buildEntryText(rel, normalized, entry.tags, entry.repo)
    } catch (error) {
      const message = (error as Error).message
      errors.push(message.startsWith(rel + ":") ? message : rel + ": " + message)
      continue
    }

    const violations = scanKbText(text, { forbid: redactions.forbid })
    if (violations.length > 0) {
      errors.push(
        rel + ": 敏感模式命中（先脱敏再重新导出）：\n" + formatViolations(violations).join("\n"),
      )
      continue
    }

    const target = path.join(parsed.to, entry.target)
    const existing = await readIfExists(target)
    planned.push({ source: rel, target: entry.target, text, changed: existing !== text })
  }

  if (errors.length === 0 && planned.length > 0) {
    errors.push(...(await validateWikilinks(parsed, planned)))
  }

  if (errors.length > 0) {
    for (const error of errors) process.stderr.write("error " + error + "\n")
    process.stderr.write("\n校验失败，未写入任何文件（" + errors.length + " 条错误）\n")
    return 3
  }

  const allowedPaths = new Set(planned.map((item) => item.target))
  const existingFiles = await listMarkdown(parsed.to)
  const stale = existingFiles.filter((rel) => !allowedPaths.has(rel))

  const changed = planned.filter((item) => item.changed)
  const unchanged = planned.filter((item) => !item.changed)
  for (const item of unchanged) process.stdout.write("keep " + item.target + "\n")
  for (const item of changed) {
    process.stdout.write(
      (parsed.dryRun || parsed.check ? "plan write " : "write ") + item.target + "\n",
    )
  }
  for (const rel of stale) {
    process.stdout.write((parsed.dryRun || parsed.check ? "plan remove " : "remove ") + rel + "\n")
  }

  process.stdout.write(
    "\n待写入 " +
      changed.length +
      " 条；未变 " +
      unchanged.length +
      " 条；待清理 " +
      stale.length +
      " 条\n",
  )

  if (parsed.check) return changed.length + stale.length > 0 ? 1 : 0
  if (parsed.dryRun) return 0

  for (const item of changed) {
    const target = path.join(parsed.to, item.target)
    await fs.mkdir(path.dirname(target), { recursive: true })
    await fs.writeFile(target, item.text)
  }
  for (const rel of stale) {
    await fs.rm(path.join(parsed.to, rel))
  }

  return 0
}

if (process.argv[1] && import.meta.url === "file://" + path.resolve(process.argv[1])) {
  process.exit(await main(process.argv.slice(2)))
}
