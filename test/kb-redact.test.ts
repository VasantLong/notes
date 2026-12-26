import { describe, test } from "node:test"
import assert from "node:assert/strict"

import { applyRedactions, scanKbText, validateRedactionConfig } from "../quartz/util/kb-redact"

const rules = (text: string) => scanKbText(text).map((v) => v.rule)

describe("KB 脱敏校验器（纯函数）", () => {
  test("干净文本没有违规", () => {
    const clean = [
      "# 标题",
      "访问 https://notes.vasantlong.de5.net 或 https://github.com/VasantLong/notes。",
      "本地服务用 127.0.0.1:8080，占位地址 203.0.113.10 与 198.51.100.7。",
      "示例联系 box@example.com，GitHub 提交用 123+VasantLong@users.noreply.github.com。",
      "配置在 ~/projects/notes，监听 0.0.0.0，DNS 1.1.1.1。",
    ].join("\n")
    assert.deepEqual(scanKbText(clean), [])
  })

  test("私网/尾网/未知公网 IP 命中，回环与文档地址放行", () => {
    for (const ip of ["10.0.0.8", "172.16.3.4", "192.168.3.50", "100.64.223.123", "203.0.114.9"]) {
      assert.deepEqual(rules("地址 " + ip + "。"), ["ip-address"], ip)
    }
    for (const ip of ["127.0.0.1", "0.0.0.0", "192.0.2.1", "198.51.100.1", "203.0.113.1"]) {
      assert.deepEqual(rules("地址 " + ip + "。"), [], ip)
    }
  })

  test("未归一化的本机 GitHub 仓库路径命中闸门", () => {
    assert.deepEqual(rules("脚本 ~/projects/github/notes/scripts/promote.ts"), [
      "local-github-path",
    ])
  })

  test("tailnet 域名、家庭路径、邮箱、密钥命中", () => {
    assert.deepEqual(rules("主机 node-abcd1234.ts.net"), ["tailnet-host"])
    assert.deepEqual(rules("路径 /home/alice/notes"), ["home-path"])
    assert.deepEqual(rules("路径 C:\\Users\\alice\\notes"), ["home-path"])
    assert.deepEqual(rules("联系 alice@qq.com"), ["email"])
    assert.deepEqual(rules("token sk-abcdefghijklmnop1234"), ["secret-token"])
    assert.deepEqual(rules("ghp_abcdefghijklmnopqrstuvwxyz0123456789"), ["secret-token"])
    assert.deepEqual(rules("-----BEGIN OPENSSH PRIVATE KEY-----"), ["private-key"])
  })

  test("home 路径要求路径边界，不误伤普通相对路径段", () => {
    for (const text of [
      "control_center/recents/home/back",
      "control_center/Users/back",
      "recents/home/alice",
      "./home/alice",
      "https://example.com/home/alice",
      "文档提到 users/home/notes",
      "prefixC:\\Users\\alice",
    ]) {
      assert.deepEqual(rules(text), [], text)
    }
    for (const text of [
      "/home/alice",
      "C:\\Users\\alice",
      "路径 /home/alice/notes",
      "路径 /Users/alice/notes",
      "C:\\Users\\alice\\notes",
      "见（/home/alice）",
    ]) {
      assert.deepEqual(rules(text), ["home-path"], text)
    }
  })

  test("禁用词按字面命中（由私密配置提供）", () => {
    const violations = scanKbText("这台机器叫 InternalBox。", { forbid: ["internalbox"] })
    assert.equal(violations.length, 1)
    assert.equal(violations[0].rule, "forbidden-term")
    assert.equal(violations[0].line, 1)
  })

  test("applyRedactions 按字面全局替换，空 from 拒绝", () => {
    assert.equal(
      applyRedactions("a.ts.net 与 b.ts.net", [{ from: "b.ts.net", to: "b.example.com" }]),
      "a.ts.net 与 b.example.com",
    )
    assert.equal(applyRedactions("x x", [{ from: "x", to: "y" }]), "y y")
    assert.throws(() => applyRedactions("x", [{ from: "", to: "y" }]))
  })

  test("违规带行号，脱敏后不再命中", () => {
    const text = "第一行\n主机 host-abcd1234.ts.net\n"
    const violations = scanKbText(text)
    assert.equal(violations.length, 1)
    assert.equal(violations[0].line, 2)
    assert.match(violations[0].message, /ts\.net|tailnet/i)
    const redacted = applyRedactions(text, [
      { from: "host-abcd1234.ts.net", to: "minihub.example.com" },
    ])
    assert.deepEqual(scanKbText(redacted), [])
  })

  test("validateRedactionConfig 校验配置形状", () => {
    assert.deepEqual(validateRedactionConfig({}), {
      replacements: {},
      entries: {},
      forbid: [],
      githubRepos: [],
    })
    assert.throws(() => validateRedactionConfig({ replacements: { "": "x" } }))
    assert.throws(() => validateRedactionConfig({ forbid: [""] }))
    assert.throws(() => validateRedactionConfig({ entries: { "a.md": { x: 1 } } }))
  })

  test("validateRedactionConfig 校验 githubRepos 映射", () => {
    const config = validateRedactionConfig({
      githubRepos: [
        {
          root: "~/projects/github/notes/",
          url: "https://github.com/VasantLong/notes.git",
          ref: "main",
        },
      ],
    })
    assert.deepEqual(config.githubRepos, [
      { root: "~/projects/github/notes", url: "https://github.com/VasantLong/notes", ref: "main" },
    ])
    assert.equal(
      validateRedactionConfig({
        githubRepos: [{ root: "~/a", url: "https://github.com/o/r" }],
      }).githubRepos[0].ref,
      "main",
    )
    assert.throws(() =>
      validateRedactionConfig({
        githubRepos: [{ root: "relative/path", url: "https://github.com/o/r" }],
      }),
    )
    assert.throws(() =>
      validateRedactionConfig({
        githubRepos: [{ root: "~/a", url: "https://gitlab.com/o/r" }],
      }),
    )
    assert.throws(() =>
      validateRedactionConfig({
        githubRepos: [{ root: "~/a", url: "https://github.com/o/r", ref: "../main" }],
      }),
    )
    assert.throws(() =>
      validateRedactionConfig({
        githubRepos: [{ root: "~/a", url: "https://github.com/o/r", extra: 1 }],
      }),
    )
  })
})
