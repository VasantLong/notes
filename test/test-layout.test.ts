import { test } from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"

// quartz/ 下的 .test.ts 是上游自带的测试面：npm test 只跑 test/**/*.test.ts，
// 这些文件在默认测试里根本不会被跑到（npm run test:quartz 是另一条命令）。
// 新增测试一律放 test/；这里冻结既有清单，发现 quartz/ 下多出 .test.ts 就报错。
const QUARTZ_TEST_BASELINE = new Set([
  "quartz/cli/plugin-index.test.ts",
  "quartz/components/attribution.test.ts",
  "quartz/components/frames/frames.test.ts",
  "quartz/components/registry.test.ts",
  "quartz/components/renderPage.test.ts",
  "quartz/components/scripts/popover.test.ts",
  "quartz/components/scripts/search.test.ts",
  "quartz/plugins/builtins/builtins.test.ts",
  "quartz/plugins/emitters/assets.referenced.test.ts",
  "quartz/plugins/emitters/assets.test.ts",
  "quartz/plugins/emitters/componentResources.test.ts",
  "quartz/plugins/emitters/staticAssets.test.ts",
  "quartz/plugins/loader/capabilities.test.ts",
  "quartz/plugins/loader/conditions.test.ts",
  "quartz/plugins/loader/config-loader.test.ts",
  "quartz/plugins/loader/gitLoader.peers.test.ts",
  "quartz/plugins/loader/gitLoader.test.ts",
  "quartz/plugins/loader/layout-diagnostics.test.ts",
  "quartz/plugins/pageTypes/dispatcher.test.ts",
  "quartz/processors/parse.test.ts",
  "quartz/util/contentWatcher.test.ts",
  "quartz/util/fileTrie.test.ts",
  "quartz/util/incremental.test.ts",
  "quartz/util/path.test.ts",
  "quartz/util/permalinks.test.ts",
  "quartz/util/pluginErrors.test.ts",
  "quartz/util/slugCollisions.test.ts",
  "quartz/util/url-encoding.test.ts",
])

test("quartz/ 下不新增 .test.ts（测试放 test/ 才会被 npm test 跑到）", async () => {
  const entries = await fs.readdir("quartz", { recursive: true, withFileTypes: true })
  const actual = entries
    .filter((entry) => entry.isFile() && entry.name.endsWith(".test.ts"))
    .map((entry) =>
      path.relative(".", path.join(entry.parentPath, entry.name)).split(path.sep).join("/"),
    )
    .sort()
  const unexpected = actual.filter((file) => !QUARTZ_TEST_BASELINE.has(file))
  assert.deepEqual(
    unexpected,
    [],
    `quartz/ 下新增了 .test.ts（${unexpected.join(", ")}）：npm test 不会跑它们，请把测试放到 test/ 下`,
  )
})
