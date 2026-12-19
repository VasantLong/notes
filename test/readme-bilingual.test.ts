import { describe, test } from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"

import { repoRoot } from "./helpers/build"

const read = (rel: string) => fs.readFile(path.join(repoRoot, rel), "utf8")

/** README 是门面，运维细节在私有 KB；仓库内只留会随代码变化的事实。 */
describe("README：双语，且不兼任运维手册", () => {
  test("中英两份 README 互链，都指向同一套文档", async () => {
    const [en, zh] = await Promise.all([read("README.md"), read("README.zh-CN.md")])
    assert.match(en, /README\.zh-CN\.md/, "英文 README 应链到中文版")
    assert.match(zh, /\]\(README\.md\)/, "中文 README 应链回英文版")

    for (const [name, text] of [
      ["README.md", en],
      ["README.zh-CN.md", zh],
    ] as const) {
      for (const target of [
        "https://notes.vasantlong.de5.net",
        "AGENTS.md",
        "CONTEXT.md",
        "CODING_STANDARDS.md",
        "DEGRADATIONS.md",
        "docs/agents/",
        "docs/adr/",
      ]) {
        assert.ok(text.includes(target), `${name} 缺入口 ${target}`)
      }
    }
  })

  test("README 不夹带运维细节，那些在私有知识库", async () => {
    const [en, zh] = await Promise.all([read("README.md"), read("README.zh-CN.md")])

    // 这些串只该出现在私有 KB 的运维词条里；README 一旦出现，说明又开始杂糅了
    const opsOnly = ["deploy.yml", "fetch-depth", "PUT /repos/", "buildQuartz is not a function"]
    for (const [name, text] of [
      ["README.md", en],
      ["README.zh-CN.md", zh],
    ] as const) {
      for (const marker of opsOnly) {
        assert.ok(!text.includes(marker), `${name} 出现运维细节 ${marker}，应留在私有 KB`)
      }
    }

    assert.match(en, /private knowledge base/i, "README.md 应说明运维手册在私有知识库")
    assert.match(zh, /私有知识库/, "README.zh-CN.md 应说明运维手册在私有知识库")
  })

  test("AGENTS.md 与 CODING_STANDARDS.md 收录本仓最容易踩的坑", async () => {
    const [agents, standards] = await Promise.all([read("AGENTS.md"), read("CODING_STANDARDS.md")])
    for (const marker of [
      "check:entries",
      "tmp/",
      "--test-concurrency",
      "folderDefaultState",
      "contentIndex",
    ]) {
      assert.ok(agents.includes(marker), `AGENTS.md 缺 ${marker}`)
    }
    for (const marker of ["check:entries", "--test-concurrency", "npm run check", "npm test"]) {
      assert.ok(standards.includes(marker), `CODING_STANDARDS.md 缺 ${marker}`)
    }
    assert.match(agents, /docs\/agents\//, "AGENTS.md 应指向 docs/agents/")
    assert.match(agents, /docs\/adr\//, "AGENTS.md 应指向 docs/adr/")
  })
})
