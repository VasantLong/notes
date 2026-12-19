import { describe, test } from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import matter from "gray-matter"

import { repoRoot } from "./helpers/build"
import { validateEntry } from "../quartz/util/entry-contract"
import { formatViolations, scanKbText } from "../quartz/util/kb-redact"

const kbDir = path.join(repoRoot, "content/kb")

const listMarkdown = async (dir: string): Promise<string[]> => {
  const out: string[] = []
  async function walk(current: string): Promise<void> {
    for (const item of await fs.readdir(current, { withFileTypes: true })) {
      const full = path.join(current, item.name)
      if (item.isDirectory()) {
        await walk(full)
      } else if (item.name.toLowerCase().endsWith(".md")) {
        out.push(path.relative(dir, full).split(path.sep).join("/"))
      }
    }
  }
  await walk(dir)
  return out.sort()
}

describe("公开 KB 内容（真实花园库）", () => {
  test("content/kb/ 下没有敏感模式命中", async () => {
    const files = await listMarkdown(kbDir).catch(() => {
      assert.fail("缺 content/kb：先跑 scripts/import-kb.ts 导出")
    })
    assert.ok(files.length > 0, "content/kb 下没有条目")

    const problems: string[] = []
    for (const rel of files) {
      const text = await fs.readFile(path.join(kbDir, rel), "utf8")
      const violations = scanKbText(text)
      if (violations.length > 0) {
        problems.push(rel + "\n" + formatViolations(violations).join("\n"))
      }
    }
    assert.equal(problems.length, 0, "公开 KB 内容命中敏感模式：\n" + problems.join("\n"))
  })

  test("content/kb/ 每条都满足站点四字段契约", async () => {
    const files = await listMarkdown(kbDir).catch(() => {
      assert.fail("缺 content/kb：先跑 scripts/import-kb.ts 导出")
    })
    const violations = []
    for (const rel of files) {
      const raw = await fs.readFile(path.join(kbDir, rel), "utf8")
      const { data } = matter(raw)
      violations.push(...validateEntry(data, rel.replace(/\.md$/i, "")))
    }
    assert.deepEqual(violations, [])
  })
})
