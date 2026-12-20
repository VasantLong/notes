import { describe, test } from "node:test"
import assert from "node:assert/strict"
import { execFile } from "node:child_process"
import fs from "node:fs/promises"
import path from "node:path"
import { promisify } from "node:util"
import { parse as parseYaml } from "yaml"

import { repoRoot, tmpDir } from "./helpers/build"

const exec = promisify(execFile)
const tsx = path.join(repoRoot, "node_modules", ".bin", "tsx")
const script = path.join(repoRoot, "scripts/import-kb.ts")

const root = path.join(tmpDir, "kb-import")
const kb = path.join(root, "kb")
const dest = path.join(root, "content/kb")
const allowlist = path.join(root, "allowlist.json")
const redactions = path.join(root, "redactions.json")

const put = async (base: string, rel: string, text: string) => {
  const abs = path.join(base, rel)
  await fs.mkdir(path.dirname(abs), { recursive: true })
  await fs.writeFile(abs, text)
}

const read = (base: string, rel: string) => fs.readFile(path.join(base, rel), "utf8")

const exists = (base: string, rel: string) =>
  fs
    .stat(path.join(base, rel))
    .then(() => true)
    .catch(() => false)

type Result = { code: number; out: string }

const runImport = async (args: string[]): Promise<Result> => {
  const fullArgs = args.includes("--allowlist") ? args : [...args, "--allowlist", allowlist]
  try {
    const { stdout, stderr } = await exec(tsx, [script, ...fullArgs], {
      cwd: repoRoot,
      maxBuffer: 16 * 1024 * 1024,
    })
    return { code: 0, out: stdout + stderr }
  } catch (error) {
    const e = error as { code?: number; stdout?: string; stderr?: string }
    return { code: e.code ?? -1, out: (e.stdout ?? "") + (e.stderr ?? "") }
  }
}

const writeAllowlist = (
  entries: Array<{ path: string; repo?: string; to?: string; tags?: string[] }>,
) => fs.writeFile(allowlist, JSON.stringify({ entries }, null, 2))

const source = (summary: string, asOf: string, title: string, body: string) =>
  [
    "---",
    "summary: " + summary,
    "aliases: [sample-alias]",
    "kind: entry",
    "as_of: " + asOf,
    "---",
    "",
    ...(title ? ["# " + title, ""] : []),
    body,
  ].join("\n")

const parseFrontmatter = (text: string) => {
  const match = text.match(/^---\n([\s\S]*?)\n---\n/)
  assert.ok(match, "缺 frontmatter")
  return {
    fm: parseYaml(match![1]) as Record<string, unknown>,
    body: text.slice(match![0].length),
  }
}

const reset = async () => {
  await fs.rm(root, { recursive: true, force: true })
  await fs.mkdir(kb, { recursive: true })
}

describe("KB 导出脚本：白名单快照进花园库", () => {
  test("补齐站点四字段并按 repo 分目录：summary→description、as_of→date、H1→title、自动标签", async () => {
    await reset()
    await put(
      kb,
      "主题/样本条目.md",
      source("用样本演示导出", "2026-11-21", "样本条目", "正文保留。\n\n## 相关\n\n- [[另一条]]\n"),
    )
    await put(kb, "主题/另一条.md", source("被链接的条目", "2026-11-21", "另一条", "目标正文。\n"))
    await put(kb, "主题/未批准.md", source("没进白名单", "2026-11-21", "未批准", "不该出现。\n"))
    await writeAllowlist([
      { path: "主题/样本条目.md", repo: "demo", tags: ["演示"] },
      { path: "主题/另一条.md", repo: "demo" },
    ])

    const result = await runImport(["--kb", kb, "--to", dest])
    assert.equal(result.code, 0, result.out)
    assert.equal(await exists(dest, "demo/未批准.md"), false, "不在白名单的条目不该被复制")
    assert.equal(await exists(dest, "主题/未批准.md"), false, "不保留 KB 内部分类目录")

    const text = await read(dest, "demo/样本条目.md")
    const { fm, body } = parseFrontmatter(text)
    assert.equal(fm.publish, true)
    assert.equal(fm.title, "样本条目")
    assert.equal(fm.description, "用样本演示导出")
    assert.equal(String(fm.date), "2026-11-21")
    assert.deepEqual(fm.tags, ["kb", "demo", "演示"])
    assert.equal(fm.aliases, undefined, "KB 的 aliases 用来召回，不该在站点生成跳转页")
    assert.equal(fm.summary, undefined)
    assert.equal(fm.kind, undefined)
    assert.match(body, /正文保留。\n\n## 相关\n\n- \[\[另一条\]\]/, "正文应原样保留")
  })

  test("没有 H1 时 title 回退文件名并去掉序号前缀", async () => {
    await reset()
    await put(kb, "7无标题.md", source("没有一级标题的一条", "2026-12-01", "", "只有正文。\n"))
    await writeAllowlist([{ path: "7无标题.md", repo: "demo" }])

    const result = await runImport(["--kb", kb, "--to", dest])
    assert.equal(result.code, 0, result.out)
    const { fm } = parseFrontmatter(await read(dest, "demo/7无标题.md"))
    assert.equal(fm.title, "无标题")
    assert.deepEqual(fm.tags, ["kb", "demo"])
  })

  test("--check 检测漂移；重新导出更新；不在白名单的旧文件被清掉", async () => {
    await reset()
    await put(kb, "主题/条目.md", source("第一版摘要", "2026-11-21", "条目", "第一版正文。\n"))
    await writeAllowlist([{ path: "主题/条目.md", repo: "demo" }])

    const first = await runImport(["--kb", kb, "--to", dest])
    assert.equal(first.code, 0, first.out)
    assert.equal((await runImport(["--kb", kb, "--to", dest, "--check"])).code, 0, "刚导完应无漂移")

    await put(kb, "主题/条目.md", source("第二版摘要", "2026-12-01", "条目", "第二版正文。\n"))
    const drift = await runImport(["--kb", kb, "--to", dest, "--check"])
    assert.equal(drift.code, 1, "KB 改动后 --check 应报漂移：" + drift.out)
    assert.match(await read(dest, "demo/条目.md"), /第一版正文/, "--check 不该写文件")

    const second = await runImport(["--kb", kb, "--to", dest])
    assert.equal(second.code, 0, second.out)
    const updated = await read(dest, "demo/条目.md")
    assert.match(updated, /第二版正文/)
    assert.match(updated, /第二版摘要/)

    await put(dest, "demo/旧条目.md", "旧内容\n")
    const stale = await runImport(["--kb", kb, "--to", dest, "--check"])
    assert.equal(stale.code, 1, "存在应收掉的旧文件时 --check 应报漂移：" + stale.out)
    const cleaned = await runImport(["--kb", kb, "--to", dest])
    assert.equal(cleaned.code, 0, cleaned.out)
    assert.equal(await exists(dest, "demo/旧条目.md"), false, "不在白名单的旧文件应被清掉")
  })

  test("--dry-run 只打印计划，不写文件", async () => {
    await reset()
    await put(kb, "主题/条目.md", source("摘要", "2026-11-21", "条目", "正文。\n"))
    await writeAllowlist([{ path: "主题/条目.md", repo: "demo" }])

    const result = await runImport(["--kb", kb, "--to", dest, "--dry-run"])
    assert.equal(result.code, 0, result.out)
    assert.equal(await exists(dest, "demo/条目.md"), false)
  })

  test("敏感模式命中即失败，且一条都不写", async () => {
    await reset()
    await put(kb, "主题/干净.md", source("干净条目", "2026-11-21", "干净", "正文。\n"))
    await put(
      kb,
      "主题/敏感.md",
      source("带主机名", "2026-11-21", "敏感", "服务器 host-abcd1234.ts.net 的说明。\n"),
    )
    await writeAllowlist([
      { path: "主题/干净.md", repo: "demo" },
      { path: "主题/敏感.md", repo: "demo" },
    ])

    const result = await runImport(["--kb", kb, "--to", dest])
    assert.equal(result.code, 3, "有敏感内容应以 3 退出：" + result.out)
    assert.match(result.out, /主题\/敏感\.md/)
    assert.match(result.out, /tailnet-host/)
    assert.equal(await exists(dest, "demo/干净.md"), false, "闸门失败时不该写任何文件")
  })

  test("脱敏映射先于闸门：全局与按条目的替换都生效，禁用词仍会拦截", async () => {
    await reset()
    const sensitive = () =>
      source(
        "带敏感信息",
        "2026-11-21",
        "敏感",
        "服务器 host-abcd1234.ts.net，联系 alice@qq.com。\n",
      )
    await put(kb, "主题/敏感.md", sensitive())
    await writeAllowlist([{ path: "主题/敏感.md", repo: "demo" }])
    await fs.writeFile(
      redactions,
      JSON.stringify({
        replacements: { "host-abcd1234.ts.net": "minihub.example.com" },
        entries: { "主题/敏感.md": { "alice@qq.com": "contact@example.com" } },
        forbid: ["内部代号甲"],
      }),
    )

    const ok = await runImport(["--kb", kb, "--to", dest, "--redactions", redactions])
    assert.equal(ok.code, 0, ok.out)
    const text = await read(dest, "demo/敏感.md")
    assert.match(text, /minihub\.example\.com/)
    assert.match(text, /contact@example\.com/)
    assert.doesNotMatch(text, /host-abcd1234\.ts\.net|alice@qq\.com/)

    await put(
      kb,
      "主题/敏感.md",
      source("带敏感信息", "2026-11-21", "敏感", "内部代号甲 的项目。\n"),
    )
    const blocked = await runImport(["--kb", kb, "--to", dest, "--redactions", redactions])
    assert.equal(blocked.code, 3, blocked.out)
    assert.match(blocked.out, /forbidden-term/)
  })

  test("用法与配置错误给出稳定退出码", async () => {
    await reset()
    await put(kb, "主题/条目.md", source("摘要", "2026-11-21", "条目", "正文。\n"))
    await writeAllowlist([{ path: "主题/条目.md", repo: "demo" }])

    assert.equal((await runImport(["--to", dest])).code, 2, "缺 --kb 应退出 2")

    await writeAllowlist([{ path: "../逃逸.md", repo: "demo" }])
    assert.equal((await runImport(["--kb", kb, "--to", dest])).code, 2, "路径越界应退出 2")

    await writeAllowlist([{ path: "主题/不存在.md", repo: "demo" }])
    assert.equal(
      (await runImport(["--kb", kb, "--to", dest])).code,
      3,
      "白名单指向不存在的文件应退出 3",
    )

    await put(kb, "主题/缺字段.md", "# 缺字段\n\n没有 frontmatter。\n")
    await writeAllowlist([{ path: "主题/缺字段.md", repo: "demo" }])
    const missing = await runImport(["--kb", kb, "--to", dest])
    assert.equal(missing.code, 3, missing.out)
    assert.match(missing.out, /summary|as_of|frontmatter/i)
  })

  test("to 用于跨仓库通用文档；repo 与 to 二选一", async () => {
    await reset()
    await put(kb, "主题/通用.md", source("通用说明", "2026-11-21", "通用", "正文。\n"))
    await writeAllowlist([{ path: "主题/通用.md", to: "general/通用.md", tags: ["通用"] }])

    const result = await runImport(["--kb", kb, "--to", dest])
    assert.equal(result.code, 0, result.out)
    const { fm } = parseFrontmatter(await read(dest, "general/通用.md"))
    assert.deepEqual(fm.tags, ["kb", "通用"], "没有 repo 时不自动加仓库标签")

    await writeAllowlist([{ path: "主题/通用.md", repo: "demo", to: "general/通用.md" }])
    assert.equal((await runImport(["--kb", kb, "--to", dest])).code, 2, "repo 与 to 不能同时提供")

    await writeAllowlist([{ path: "主题/通用.md" }])
    assert.equal((await runImport(["--kb", kb, "--to", dest])).code, 2, "必须提供 repo 或 to")
  })

  test("非法 repo、路径越界与目标冲突按配置错误退出 2，且不写文件", async () => {
    await reset()
    await put(kb, "a/同名.md", source("甲", "2026-11-21", "同名", "甲。\n"))
    await put(kb, "b/同名.md", source("乙", "2026-11-21", "同名", "乙。\n"))

    await writeAllowlist([{ path: "a/同名.md", repo: "bad/name" }])
    assert.equal((await runImport(["--kb", kb, "--to", dest])).code, 2, "repo 不能带路径分隔符")

    await writeAllowlist([{ path: "a/同名.md", to: "../逃逸.md" }])
    assert.equal((await runImport(["--kb", kb, "--to", dest])).code, 2, "to 不能越界")

    await writeAllowlist([
      { path: "a/同名.md", repo: "demo" },
      { path: "b/同名.md", repo: "demo" },
    ])
    const collision = await runImport(["--kb", kb, "--to", dest])
    assert.equal(collision.code, 2, collision.out)
    assert.match(collision.out, /冲突/)
    assert.equal(await exists(dest, "demo/同名.md"), false, "配置错误时不该写任何文件")
  })

  test("公开 GitHub 仓路径自动转 GitHub URL；被忽略或未跟踪路径失败", async () => {
    await reset()
    const publicRepo = path.join(root, "public-notes")
    await put(publicRepo, ".gitignore", "ignored/\n*.tmp\n")
    await put(publicRepo, "scripts/promote.ts", "export {}\n")
    await put(publicRepo, "docs/指南.md", "# 指南\n")
    await put(publicRepo, "ignored/secret.ts", "export {}\n")
    await put(publicRepo, "untracked.ts", "export {}\n")
    await exec("git", ["init", "-q"], { cwd: publicRepo })
    await exec("git", ["add", ".gitignore", "scripts/promote.ts", "docs/指南.md"], {
      cwd: publicRepo,
    })

    const body = [
      "文件 `" + publicRepo + "/scripts/promote.ts`。",
      "目录 `" + publicRepo + "/docs/`。",
      "仓库 `" + publicRepo + "`。",
      "",
    ].join("\n")
    await put(kb, "主题/路径.md", source("路径归一化", "2026-12-19", "路径", body))
    await writeAllowlist([{ path: "主题/路径.md", repo: "notes" }])
    await fs.writeFile(
      redactions,
      JSON.stringify({
        githubRepos: [
          { root: publicRepo, url: "https://github.com/VasantLong/notes.git", ref: "main" },
        ],
      }),
    )

    const ok = await runImport(["--kb", kb, "--to", dest, "--redactions", redactions])
    assert.equal(ok.code, 0, ok.out)
    const text = await read(dest, "notes/路径.md")
    assert.match(text, /https:\/\/github\.com\/VasantLong\/notes\/blob\/main\/scripts\/promote\.ts/)
    assert.match(text, /https:\/\/github\.com\/VasantLong\/notes\/tree\/main\/docs/)
    assert.ok(text.includes("仓库 `https://github.com/VasantLong/notes`"), text)
    assert.equal(text.includes(publicRepo), false, "不应保留本机路径")

    await put(
      kb,
      "主题/路径.md",
      source("路径归一化", "2026-12-19", "路径", "忽略 `" + publicRepo + "/ignored/secret.ts`。\n"),
    )
    const ignored = await runImport(["--kb", kb, "--to", dest, "--redactions", redactions])
    assert.equal(ignored.code, 3, ignored.out)
    assert.match(ignored.out, /gitignore|忽略/)
    assert.match(ignored.out, /\$HOME/)

    await put(
      kb,
      "主题/路径.md",
      source("路径归一化", "2026-12-19", "路径", "未跟踪 `" + publicRepo + "/untracked.ts`。\n"),
    )
    const untracked = await runImport(["--kb", kb, "--to", dest, "--redactions", redactions])
    assert.equal(untracked.code, 3, untracked.out)
    assert.match(untracked.out, /跟踪/)
    assert.match(untracked.out, /\$HOME/)
  })

  test("wikilink 目标必须随导出发布，否则整批失败且不写文件", async () => {
    await reset()
    await put(kb, "主题/甲.md", source("甲条目", "2026-12-19", "甲", "参见 [[未导出目标]]。\n"))
    await writeAllowlist([{ path: "主题/甲.md", repo: "demo" }])

    const result = await runImport(["--kb", kb, "--to", dest])
    assert.equal(result.code, 3, "未导出的 wikilink 目标应退出 3：" + result.out)
    assert.match(result.out, /未导出目标/)
    assert.equal(await exists(dest, "demo/甲.md"), false, "校验失败时不该写任何文件")
  })

  test("wikilink 指向导出条目、现有 content 词条或别名时通过；代码示例不算链接", async () => {
    await reset()
    await put(kb, "主题/甲.md", source("甲条目", "2026-12-19", "甲", "参见 [[乙]]。\n"))
    await put(kb, "主题/乙.md", source("乙条目", "2026-12-19", "乙", "正文。\n"))
    await put(
      kb,
      "主题/丙.md",
      source(
        "丙条目",
        "2026-12-19",
        "丙",
        [
          "站内条目 [[已有条目]] 与别名 [[已有别名]]。",
          "",
          "行内示例 `[[代码里的目标]]` 不算链接。",
          "",
          "```md",
          "[[围栏代码里的目标]]",
          "```",
        ].join("\n") + "\n",
      ),
    )
    await put(
      path.join(root, "content"),
      "已有条目.md",
      ["---", "title: 已有条目", "aliases: [已有别名]", "---", "", "正文。", ""].join("\n"),
    )
    await writeAllowlist([
      { path: "主题/甲.md", repo: "demo" },
      { path: "主题/乙.md", repo: "demo" },
      { path: "主题/丙.md", repo: "demo" },
    ])

    const result = await runImport(["--kb", kb, "--to", dest])
    assert.equal(result.code, 0, result.out)
    assert.equal(await exists(dest, "demo/甲.md"), true)
  })

  test("未传 --redactions 时自动读取 KB 父目录的 .notes-kb-redactions.json；显式参数优先", async () => {
    await reset()
    const sensitive = () =>
      source(
        "带敏感信息",
        "2026-12-19",
        "敏感",
        "服务器 host-abcd1234.ts.net，联系 alice@qq.com。\n",
      )
    await put(kb, "主题/敏感.md", sensitive())
    await writeAllowlist([{ path: "主题/敏感.md", repo: "demo" }])
    await fs.writeFile(
      path.join(root, ".notes-kb-redactions.json"),
      JSON.stringify({
        replacements: { "host-abcd1234.ts.net": "minihub.example.com" },
        entries: { "主题/敏感.md": { "alice@qq.com": "contact@example.com" } },
      }),
    )

    const auto = await runImport(["--kb", kb, "--to", dest])
    assert.equal(auto.code, 0, auto.out)
    const autoText = await read(dest, "demo/敏感.md")
    assert.match(autoText, /minihub\.example\.com/)
    assert.match(autoText, /contact@example\.com/)
    assert.doesNotMatch(autoText, /host-abcd1234\.ts\.net|alice@qq\.com/)

    await put(kb, "主题/敏感.md", sensitive())
    await fs.writeFile(
      redactions,
      JSON.stringify({
        replacements: { "host-abcd1234.ts.net": "explicit.example.com" },
        entries: { "主题/敏感.md": { "alice@qq.com": "explicit@example.com" } },
      }),
    )
    const explicit = await runImport(["--kb", kb, "--to", dest, "--redactions", redactions])
    assert.equal(explicit.code, 0, explicit.out)
    const explicitText = await read(dest, "demo/敏感.md")
    assert.match(explicitText, /explicit\.example\.com/)
    assert.match(explicitText, /explicit@example\.com/)
    assert.doesNotMatch(explicitText, /minihub\.example\.com|contact@example\.com/)
  })
})
