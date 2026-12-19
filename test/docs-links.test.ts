import { describe, test } from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"

import { repoRoot } from "./helpers/build"

/** 仓库文档里的相对 Markdown 链接必须落到真实存在的文件或目录。 */
const ROOT_DOCS = [
  "README.md",
  "README.zh-CN.md",
  "AGENTS.md",
  "CONTEXT.md",
  "CODING_STANDARDS.md",
  "DEGRADATIONS.md",
]

async function listDocsMarkdown(dir: string): Promise<string[]> {
  const out: string[] = []
  async function walk(current: string): Promise<void> {
    for (const entry of await fs.readdir(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name)
      if (entry.isDirectory()) {
        await walk(full)
      } else if (entry.name.endsWith(".md")) {
        out.push(path.relative(repoRoot, full))
      }
    }
  }
  await walk(dir)
  return out.sort()
}

/** 去掉围栏代码块与行内代码，避免把示例语法当成真链接。 */
function stripCode(markdown: string): string {
  return markdown
    .replace(/^```[^\n]*\n[\s\S]*?^```[ \t]*$/gm, "")
    .replace(/``[^`]*``/g, "")
    .replace(/`[^`\n]*`/g, "")
}

function collectLinks(markdown: string): string[] {
  const body = stripCode(markdown)
  const links: string[] = []
  // 行内链接 [text](target) 与引用式链接定义 [id]: target
  const inline = /\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g
  for (const match of body.matchAll(inline)) links.push(match[1])
  const reference = /^ {0,3}\[[^\]]+\]:\s*(\S+)/gm
  for (const match of body.matchAll(reference)) links.push(match[1])
  return links
}

describe("仓库文档链接", () => {
  test("根文档与 docs 下的相对 Markdown 链接都存在", async () => {
    const docsFiles = await listDocsMarkdown(path.join(repoRoot, "docs"))
    const files = [...ROOT_DOCS, ...docsFiles]
    const missing: string[] = []

    for (const rel of files) {
      const full = path.join(repoRoot, rel)
      const text = await fs.readFile(full, "utf8")
      for (const raw of collectLinks(text)) {
        const target = raw.replace(/^<|>$/g, "").split("#")[0].split("?")[0]
        if (!target) continue // 纯锚点
        if (/^[a-z][a-z0-9+.-]*:/i.test(target)) continue // http(s)/mailto 等
        if (target.startsWith("/")) continue // 站点绝对路径不是仓库文件
        const resolved = path.resolve(path.dirname(full), decodeURIComponent(target))
        try {
          await fs.stat(resolved)
        } catch {
          missing.push(`${rel} -> ${raw}`)
        }
      }
    }

    assert.deepEqual(missing, [], `相对 Markdown 链接指向不存在的路径：\n${missing.join("\n")}`)
  })
})
