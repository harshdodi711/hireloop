# HireLoop documentation

Docs live next to the code and change in the same pull request as the code they describe.

| Folder | Purpose | Audience |
| --- | --- | --- |
| [`architecture/`](architecture/) | How the system works today: components, data flow, schema | Engineers joining the project, judges |
| [`adr/`](adr/README.md) | Architecture Decision Records: why a choice was made and what was rejected | Anyone asking "why not X?" |
| [`guides/`](guides/) | How to do things: set up, develop, evaluate, use the UI, deploy | Contributors |
| [`security.md`](security.md) | Threat model and mitigations | Reviewers |
| [`roadmap.md`](roadmap.md) | Build plan and status | Everyone |

## Conventions

- One topic per file; link instead of repeating.
- Diagrams are Mermaid in Markdown, so they render on GitHub and diff like code.
- An ADR is never edited after it is accepted. To change a decision, write a new ADR that supersedes it.
- If a doc describes something not built yet, it says **Planned** at the top.
