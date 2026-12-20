import { execFile } from "node:child_process"
import fs from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { promisify } from "node:util"

import type { GithubRepoMapping } from "./kb-redact"

const exec = promisify(execFile)

interface GitResult {
  code: number
  stdout: string
  stderr: string
}

interface PrefixEntry {
  prefix: string
  repo: GithubRepoMapping
  localRoot: string
}

interface Candidate {
  start: number
  end: number
  repo: GithubRepoMapping
  localRoot: string
  rel: string
}

const DELIMITERS = "\\s`'\"<>()\\[\\]{}|,;:!?，。；：、！？）】》"

const runGit = async (cwd: string, args: string[]): Promise<GitResult> => {
  try {
    const { stdout, stderr } = await exec("git", ["-C", cwd, ...args], {
      maxBuffer: 4 * 1024 * 1024,
    })
    return { code: 0, stdout: String(stdout), stderr: String(stderr) }
  } catch (error) {
    const e = error as { code?: number | string; stdout?: string; stderr?: string }
    return {
      code: typeof e.code === "number" ? e.code : 1,
      stdout: e.stdout ?? "",
      stderr: e.stderr ?? "",
    }
  }
}

const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

const expandRoot = (root: string): string =>
  root.startsWith("~/") ? path.join(os.homedir(), root.slice(2)) : root

const buildPrefixes = (repos: GithubRepoMapping[]): PrefixEntry[] => {
  const prefixes: PrefixEntry[] = []
  const home = os.homedir()
  for (const repo of repos) {
    const localRoot = expandRoot(repo.root)
    prefixes.push({ prefix: repo.root, repo, localRoot })
    const abs = path.resolve(localRoot)
    if (repo.root.startsWith("~/")) {
      if (abs !== repo.root) prefixes.push({ prefix: abs, repo, localRoot })
    } else if (abs === home || abs.startsWith(home + path.sep)) {
      prefixes.push({ prefix: "~" + abs.slice(home.length), repo, localRoot })
    }
  }
  return prefixes.sort((a, b) => b.prefix.length - a.prefix.length)
}

const findCandidates = (text: string, prefixes: PrefixEntry[]): Candidate[] => {
  if (prefixes.length === 0) return []
  const byPrefix = new Map(prefixes.map((entry) => [entry.prefix, entry]))
  const alternatives = prefixes.map((entry) => escapeRegex(entry.prefix)).join("|")
  const re = new RegExp(
    "(^|[^A-Za-z0-9._~/-])(" +
      alternatives +
      ")(?=$|[/" +
      DELIMITERS +
      "])(\\/[^" +
      DELIMITERS +
      "]*)?",
    "g",
  )
  const candidates: Candidate[] = []
  let match: RegExpExecArray | null
  while ((match = re.exec(text))) {
    const delimiter = match[1] ?? ""
    const prefix = match[2]
    const entry = byPrefix.get(prefix)
    if (!entry) continue
    let rest = match[3] ?? ""
    const trailingMatch = rest.match(/\.+$/)
    if (trailingMatch) rest = rest.slice(0, rest.length - trailingMatch[0].length)
    const start = match.index + delimiter.length
    const end = start + prefix.length + rest.length
    const rel = rest.replace(/^\/+/, "").replace(/\/+$/, "")
    candidates.push({ start, end, repo: entry.repo, localRoot: entry.localRoot, rel })
  }
  return candidates
}

const encodePath = (value: string) => value.split("/").map(encodeURIComponent).join("/")

const repoUrlFor = async (candidate: Candidate): Promise<string> => {
  const localRoot = path.resolve(candidate.localRoot)
  let rootReal: string
  try {
    rootReal = await fs.realpath(localRoot)
  } catch {
    throw new Error("githubRepos 根目录不存在：" + candidate.repo.root)
  }
  const top = await runGit(rootReal, ["rev-parse", "--show-toplevel"])
  if (top.code !== 0) {
    throw new Error("githubRepos 根目录不是 git 仓库：" + candidate.repo.root)
  }
  const topReal = await fs.realpath(path.resolve(top.stdout.trim())).catch(() => top.stdout.trim())
  if (topReal !== rootReal) {
    throw new Error("githubRepos root 必须是 git 仓库根目录：" + candidate.repo.root)
  }
  if (candidate.rel === "") return candidate.repo.url
  if (candidate.rel.split("/").some((part) => part === "" || part === "." || part === "..")) {
    throw new Error("本地路径含非法路径段：" + candidate.rel)
  }
  const ignored = await runGit(rootReal, ["check-ignore", "-q", "--no-index", "--", candidate.rel])
  if (ignored.code === 0) {
    throw new Error(
      "路径被公开仓 .gitignore 忽略，不能转成 GitHub 地址：" +
        candidate.rel +
        "（命令示例可改用 $HOME/... 或 shell 变量避免归一化）",
    )
  }
  if (ignored.code !== 1) {
    throw new Error(
      "检查公开仓 .gitignore 失败：" +
        (ignored.stderr.trim() || "git check-ignore 退出 " + ignored.code),
    )
  }
  const tracked = await runGit(rootReal, ["ls-files", "--error-unmatch", "--", candidate.rel])
  const trackedLines = tracked.code === 0 ? tracked.stdout.split(/\r?\n/).filter(Boolean) : []
  let kind: "blob" | "tree"
  if (trackedLines.includes(candidate.rel)) {
    kind = "blob"
  } else {
    const dir = await runGit(rootReal, ["ls-files", "--", candidate.rel])
    if (dir.code !== 0 || dir.stdout.trim() === "") {
      throw new Error(
        "路径不在公开仓的跟踪文件中，不能转成 GitHub 地址：" +
          candidate.rel +
          "（命令示例可改用 $HOME/... 或 shell 变量避免归一化）",
      )
    }
    kind = "tree"
  }
  return (
    candidate.repo.url +
    "/" +
    kind +
    "/" +
    encodePath(candidate.repo.ref) +
    "/" +
    encodePath(candidate.rel)
  )
}

export async function normalizePublicRepoPaths(
  text: string,
  repos: GithubRepoMapping[],
): Promise<string> {
  if (!Array.isArray(repos) || repos.length === 0) return text
  const prefixes = buildPrefixes(repos)
  const candidates = findCandidates(text, prefixes)
  if (candidates.length === 0) return text
  const replacements = await Promise.all(candidates.map((candidate) => repoUrlFor(candidate)))
  let out = ""
  let cursor = 0
  candidates.forEach((candidate, index) => {
    out += text.slice(cursor, candidate.start) + replacements[index]
    cursor = candidate.end
  })
  out += text.slice(cursor)
  return out
}
