# notes — 数字花园

[English](README.md) · **中文**

用 [Quartz 5](https://quartz.jzhao.xyz) 搭的个人数字花园，发布在 <https://notes.vasantlong.de5.net>（GitHub Pages，Actions 构建）。

这不是博客，没有时间流。每一页都是一个**条目**：一个可以独立提问的概念。草稿留在 Obsidian 里，只有定稿的笔记才晋升进 `content/`；没标 `publish: true` 的笔记在站点上不存在，而不是被隐藏。

## 怎么读

- 左侧「探索」就是目录：目录默认展开，条目按文件夹排。
- `Cmd/Ctrl+K` 搜索；中文只能从词首命中，这是已知限制。
- 每个条目都挂标签，`/tags/` 按标签汇总。
- 右侧「关系图谱」画当前条目的两层邻居，点图谱右上角图标看全站。

## 怎么写

在 Obsidian 里写，然后「晋升」：复制进 `content/`，补上 `publish: true`、`title`、`description`（≤80 字）、`date`。机械字段交给 `scripts/promote.ts`；缺项时 `npm run check:entries` 非 0 退出。

## 参与

勘误与提问：<https://github.com/VasantLong/notes/issues>。
如果你是在本仓工作的 agent，先读 [AGENTS.md](AGENTS.md)。

## 文档

| 内容                                  | 位置                                       |
| ------------------------------------- | ------------------------------------------ |
| 词汇表：条目、晋升、发布态            | [CONTEXT.md](CONTEXT.md)                   |
| Agent 规则与硬约束                    | [AGENTS.md](AGENTS.md)                     |
| 编码标准与评审判据                    | [CODING_STANDARDS.md](CODING_STANDARDS.md) |
| 已知降级与硬约束                      | [DEGRADATIONS.md](DEGRADATIONS.md)         |
| Agent 文档：领域、issue tracker、标签 | [docs/agents/](docs/agents/)               |
| 架构决策                              | [docs/adr/](docs/adr/)                     |

较长的运维手册（本地搭建、CI/部署、界面语言、KB 导出、晋升踩坑）维护在私有知识库；本仓只保留贡献者与 agent 需要的规则。

## 许可

**笔记内容**按 [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/deed.zh-hans) 许可：转载、改编都可以，需注明作者 VasantLong 并链回原页面，改编作品以相同许可发布，且不得商用。**站点代码**沿用 [LICENSE.txt](LICENSE.txt) 的 MIT 许可。细则见[许可条目](https://notes.vasantlong.de5.net/license)。
