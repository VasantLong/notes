# Notes — a digital garden

[中文](README.zh-CN.md) · **English**

**Notes** is a personal digital garden and a home for durable technical notes, including external documentation for my public GitHub repositories. It is built with [Quartz 5](https://quartz.jzhao.xyz) and published at <https://notes.vasantlong.de5.net> (GitHub Pages, built by Actions).

This is not a blog: there is no timeline. Every page is an **entry** — one idea you can ask a question about on its own. Drafts stay in Obsidian; only finished notes are promoted into `content/`, and a note without `publish: true` does not exist on the site (it is not "hidden").

## Reading the garden

- The explorer on the left is the table of contents; folders start collapsed and expand when clicked.
- `Cmd/Ctrl+K` searches. Chinese matches from the start of a word only — a known limitation.
- Entries are grouped by tags; `/tags/` lists them all.
- The graph on the right shows two hops around the current entry; the icon in its corner opens the whole garden.

## Writing

Write in Obsidian, then promote the note with `scripts/promote.ts`: it copies the note into `content/` and writes the required frontmatter (`publish: true`, `title`, `description`, `date`). Supply `description` through the script's descriptions map; `npm run check:entries` fails if any required field is missing.

## Contributing

External corrections and questions: <https://github.com/VasantLong/notes/issues>.
Agent working specs and tickets stay local under `.scratch/` and are not committed; see [docs/agents/issue-tracker.md](docs/agents/issue-tracker.md). Please follow the [Code of Conduct](CODE_OF_CONDUCT.md).
Working in this repository as an agent? Read [AGENTS.md](AGENTS.md) first.

## Documentation

| What                                             | Where                                      |
| ------------------------------------------------ | ------------------------------------------ |
| Vocabulary: entry, promotion, publish states     | [CONTEXT.md](CONTEXT.md)                   |
| Agent rules and hard constraints                 | [AGENTS.md](AGENTS.md)                     |
| Coding standards and review criteria             | [CODING_STANDARDS.md](CODING_STANDARDS.md) |
| Known limitations and hard constraints           | [DEGRADATIONS.md](DEGRADATIONS.md)         |
| Agent docs: domain, issue tracker, triage labels | [docs/agents/](docs/agents/)               |
| Architecture decisions                           | [docs/adr/](docs/adr/)                     |

Longer operational runbooks (local setup, CI/deploy, UI language, KB export, promotion pitfalls) are maintained in the private knowledge base; this repository keeps only the rules contributors and agents need.

## License

The **notes** are licensed under [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/) — reuse and adapt them non-commercially, with credit to VasantLong and a link back, and share adaptations under the same license. The **site code** follows the MIT license in [LICENSE.txt](LICENSE.txt). Details: [the license page](https://notes.vasantlong.de5.net/license).
