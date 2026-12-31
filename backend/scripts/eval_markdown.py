"""Print the latest eval results as a markdown table: `uv run python scripts/eval_markdown.py`.

Used to keep the README's evaluation table equal to the newest saved report.
"""

import sys

from app.evals.report import load_reports

report = load_reports()[0].model_dump(mode="json")
sys.stdout.reconfigure(encoding="utf-8")  # type: ignore[union-attr]

result = {True: "meets target", False: "**below target**", None: "not measured"}
lines = [
    f"Measured {report['created_at'][:10]} with `{report['models']['fast']}` (scoring) and "
    f"`{report['models']['strong']}` (criteria, quote check); embeddings: {report['embeddings']}. "
    + (
        f"The whole run cost about ${report['cost_usd']:.3f}."
        if report["cost_usd"] is not None
        else ""
    ),
    "",
    "| Check | Measured | Target | Result |",
    "| --- | --- | --- | --- |",
]
for m in report["metrics"]:
    lines.append(f"| {m['name']} | {m['display']} | {m['target']} | {result[m['passed']]} |")
lines.append("")
for m in report["metrics"]:
    if m["detail"]:
        lines.append(f"- **{m['name']}:** {m['detail']}")
print("\n".join(lines))
