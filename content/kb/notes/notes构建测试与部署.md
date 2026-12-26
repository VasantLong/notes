---
publish: true
title: notes 构建、测试与部署
description: notes 仓的本地校验、CI 部署、域名证书与回滚
date: 2026-12-20
tags:
  - kb
  - notes
  - 数字花园
---

# notes 构建、测试与部署

## 结论速查

- 日常闸门顺序：`npm run check`（tsc quartz+scripts/test、prettier、界面字典漂移）→ `npm run check:entries`（条目四字段）→ `npm test`（全量产物级测试，串行）→ `npx quartz build`。
- 部署只认 push 到 `main`：PR 与手工触发只建不部署；回滚 = `git revert <sha>` + push。
- `npm test` 必须串行（脚本已带 `--test-concurrency=1`）：并行会共享 `quartz/.quartz-cache/transpiled-build.mjs` 偶发 `buildQuartz is not a function`（详见 `https://github.com/VasantLong/notes/blob/main/DEGRADATIONS.md`）。
- 改文档先跑 `npm run test:docs`（docs-links + readme-bilingual）；本地 `public/` 是上次构建输出，可能陈旧，排查线上前先重建或用测试新产物。
- 临时产物放 `~/tmp/notes/`（一次性输出可放 `/tmp`），仓库内不建 `tmp/`；被 `.gitignore` 忽略的目录（`tmp/`、`.scratch/`）不能当 `quartz build -d` 输入，会报 `Found 0 input files`。
- 站点域名 `notes.vasantlong.de5.net`；证书未 approved 前 `https_enforced` 保持 false。

## 阶段速查

| #   | 阶段     | 动作                                                                                                                        | 判据                       |
| --- | -------- | --------------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| 1   | 干净复现 | `git clone` → `npm ci` → `npx quartz plugin install`                                                                        | 依赖与插件版本由 lock 锁住 |
| 2   | 校验     | `npm run check` → `npm run check:entries` → `npm test`                                                                      | 全部 0 退出                |
| 3   | 本地预览 | `npx quartz build --serve`（起前先 `ss -ltnp` 查已有 serve 可复用；占用时 `--port 8088 --wsPort 3002`，仍占用另选空闲端口） | localhost:8080 可开        |
| 4   | 部署     | push `main` 触发 `.github/workflows/deploy.yml`                                                                             | deploy job 执行            |
| 5   | 回滚     | `git revert <sha>` + push                                                                                                   | 流水线重建旧产物           |
| 6   | 验收     | 见下方外部证据命令                                                                                                          | DNS/200/301/证书/404 符合  |

## 干净 clone

前置：Node 22+（`.node-version` 钉 24）、npm 10.9+、能连 `github.com` 与 `registry.npmjs.org`。本机 minihub 实测可直连；只有直连报网络错误时才需要代理：`export http_proxy=http://127.0.0.1:7897 https_proxy=$http_proxy`。

```bash
git clone git@github.com:VasantLong/notes.git && cd notes
npm ci                        # 严格按 package-lock.json
npx quartz plugin install     # 插件进 .quartz/plugins，版本由 quartz.lock.json 锁住
```

## 校验、测试、预览

```bash
npm run check:entries   # 条目四字段闸门，违约即非 0 退出
npm run test:docs       # 只跑文档校验（docs-links + readme-bilingual）
npm test                # 全量产物级测试，串行
npm run test:quartz     # vendored Quartz 自己的单测（可选，CI 不跑）
npm run check           # tsc（quartz + scripts/test）+ prettier --check + 界面字典漂移校验
npx quartz build --serve   # 本地预览 http://localhost:8080（起前 ss -ltnp 查已有 serve；占用时 --port 8088 --wsPort 3002）
npx quartz build           # 只构建到 public/
```

- 构建前的 `prebuild` 会再跑一次 `plugin install`；手工预览不用重复。
- 临时产物规则见结论速查；`-d` 输入不能是被 gitignore 忽略的目录。

## CI 与部署

`.github/workflows/deploy.yml`：push main / PR / 手工触发都跑同一条链——装依赖 → 装插件 → 静态检查 → 字段校验 → 测试 → 构建 → 上传产物；**只有 push 到 main 才部署**（`deploy` job 的 `if` 同时检查 `event_name == 'push'` 与 `ref == 'refs/heads/main'`）。手动触发等于只建不部署。

- 静态检查 `npm run check` 与本地同一条命令，在字段校验之前失败。
- 缓存两级，key 都取锁文件哈希：npm 缓存（`package-lock.json` + `.node-version`）、插件目录 `.quartz/plugins`（`package-lock.json` + `quartz.lock.json` + `quartz.config.yaml`）。
- `checkout` 取全量历史（`fetch-depth: 0`）：条目日期仍由 frontmatter 的 `date` 决定，全量历史是将来放开必填时的前提。
- 回滚 = 一次 `git revert <sha>` 加 push，流水线重建旧产物并重新部署。

## 域名与证书

站点域名 `notes.vasantlong.de5.net`；父域 `de5.net` 在 DNSHE，`vasantlong.de5.net` 委派给 Cloudflare。三步不可合并（合并会报 `The certificate does not exist yet`）：

1. **Cloudflare**（zone `vasantlong.de5.net`）：加 CNAME `notes` → `vasantlong.github.io`，**Proxy = DNS only**（灰云；橙云会让证书签发失败）。
2. **GitHub API**：`PUT /repos/VasantLong/notes/pages` body `{"cname":"notes.vasantlong.de5.net"}`（已完成；`https_enforced` 在证书 approved 之前保持 false）。
3. **GitHub API**：轮询 `GET /repos/VasantLong/notes/pages` 到 `https_certificate.state == approved`，再 `PUT {"https_enforced": true}`。

验收（外部证据，不看流水线日志）：

```bash
HOST=notes.vasantlong.de5.net
dig +short $HOST                                   # 指向 vasantlong.github.io（或 4 个 185.199.x.153）
curl -sI https://$HOST | head -1                    # HTTP/2 200
curl -s -o /dev/null -w '%{http_code}\n' http://$HOST/   # 301 → https
openssl s_client -connect $HOST:443 -servername $HOST </dev/null 2>/dev/null \
  | openssl x509 -noout -subject -dates            # CN=$HOST，未过期
curl -s -o /dev/null -w '%{http_code}\n' https://$HOST/no-such-page/   # 404
```

证书在 Pages 各边缘 IP 逐个生效：刚签发时部分请求可能拿到 `*.github.io` 证书，等几分钟再试。

## 回归现场记录与旧构建复现

- 线上视觉/脚本回归**当场记录**浏览器控制台原文 + Chrome 版本（+ URL），写进日记或词条；旧构建回放只作事后保底。
- 旧构建复现（前提当前 `package.json`/lock 与目标提交一致，可复用现有 `node_modules`）：

```bash
REPRO=~/tmp/notes/repro-<sha>
git -C "$HOME/projects/github/notes" worktree add "$REPRO" <sha>
cd "$REPRO" && ln -s "$HOME/projects/github/notes/node_modules" node_modules
node quartz/bootstrap-cli.mjs build          # 约 2s
python3 -m http.server 8188 -d public        # 另一个终端
BH_HEADLESS=1 bh                             # new_tab("http://127.0.0.1:8188/")
git -C "$HOME/projects/github/notes" worktree remove --force "$REPRO"
```

- 坑：Quartz 图谱按 `IntersectionObserver` 懒加载，headless 后台标签 `visibilityState=hidden` 时不触发；需 `Page.bringToFront()`/可见标签，或在旧构建页用相同 `src` + 旧 `integrity` 注入 `<script>`，用 `Log.enable` 抓 `Log.entryAdded` 的 Chromium SRI 原文。

## 站点侧硬规则

- `content/` 里的一切都假定会被读者看到；`private/`、`templates/`、`inbox/` 永不进构建。
- 条目必填 `publish: true` / `title` / `description`（≤80 字）/ `date`；缺项构建前失败。
- 不使用 permalink 覆盖：URL 跟随路径，改名靠 `aliases` 兜底。
- 站点 URL 不带结尾斜杠；跨站链接手写绝对 URL。
- 产物不请求任何第三方域名（KaTeX / d3 / pixi / mermaid 都在 `quartz/static/vendor/` 自托管）。

## 相关

- [[obsidian笔记晋升条目契约]]
- [[notes界面双语与站脚]]
- [[kb公开导出与脱敏闸门]]
- [[quartz-插件升级产物回归]]
