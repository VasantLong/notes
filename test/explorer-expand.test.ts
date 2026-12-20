import { test } from "node:test"
import assert from "node:assert/strict"

import { shouldExpandFolder } from "../quartz/util/explorer-expand"

test("展开 1 层：只展开顶层目录，子目录不动", () => {
  assert.equal(shouldExpandFolder(0, 1, false), true)
  assert.equal(shouldExpandFolder(1, 1, false), false)
  assert.equal(shouldExpandFolder(2, 1, false), false)
})

test("展开 N 层：前 N 层目录展开，第 N 层以下保持折叠", () => {
  for (const [depth, expected] of [
    [0, true],
    [1, true],
    [2, false],
  ] as const) {
    assert.equal(shouldExpandFolder(depth, 2, false), expected, `depth=${depth}`)
  }
})

test("层数上限 0 = 默认全折叠", () => {
  assert.equal(shouldExpandFolder(0, 0, false), false)
  assert.equal(shouldExpandFolder(1, 0, false), false)
})

test("读者显式收起过的目录永远不展开，无论层数与上限", () => {
  assert.equal(shouldExpandFolder(0, 1, true), false)
  assert.equal(shouldExpandFolder(0, 99, true), false)
})
