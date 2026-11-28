# Prompts

One file per prompt, loaded by `app.core.llm.load_prompt`. Prompts are code: change them in a PR and bump `version`.

```
version: rubric-v1
## system
You are ...
## user
Job description:
{job_description}
```

- `version` is stored with every evaluation and sent to Langfuse, so you can compare prompt versions.
- Variables use Python `str.format` syntax. Escape literal braces as `{{` and `}}`.
- Untrusted text (resumes, emails) always goes inside clear delimiters such as `<resume>...</resume>`, and the system prompt says to treat it as data, not instructions.
