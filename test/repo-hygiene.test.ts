import { describe, test } from "node:test"
import assert from "node:assert/strict"
import { execFile } from "node:child_process"
import { promisify } from "node:util"

import { repoRoot } from "./helpers/build"

const exec = promisify(execFile)

describe("仓库卫生：.scratch/ 永不进 git", () => {
  test("git ls-files -- .scratch 为空", async () => {
    const { stdout } = await exec("git", ["ls-files", "--", ".scratch"], { cwd: repoRoot })
    assert.equal(stdout.trim(), "", ".scratch/ 只能留在本地草稿，不能进 git：\n" + stdout.trim())
  })
})
