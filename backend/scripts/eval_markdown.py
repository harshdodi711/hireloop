"""Print the latest eval results as a markdown table: `uv run python scripts/eval_markdown.py`.

Used to keep the README's "Measured quality" section equal to data/eval/latest.json.
"""

import json
import sys
from pathlib import Path

path = Path(__file__).resolve().parents[2] / "data" / "eval" / "latest.json"
report = json.loads(path.read_text(encoding="utf-8"))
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
