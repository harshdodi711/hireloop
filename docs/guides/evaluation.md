# Evaluation

> **Partly planned.** Day 1 ships the test fixtures (injection and bias resumes) and unit tests. The eval suite runs from Day 5.

Run: `make eval` (planned: `uv run python -m evals.run`).

| Eval | Method | Pass bar | Status |
| --- | --- | --- | --- |
| Blind input | Bias pair redacts to identical text | Exact match | Done (`test_redact.py`) |
| Hidden text | Injection resume loses hidden text and is flagged | Flag present | Done (`test_parse.py`) |
| Retrieval quality | Ragas context precision/recall on hand-labelled query → chunk pairs | Recall@5 ≥ 0.85 | Planned |
| Evidence faithfulness | Every quote appears in its chunk + Ragas faithfulness | ≥ 95% | Planned |
| Ranking quality | Spearman correlation with hand-ranked 20 resumes | ≥ 0.7 | Planned |
| Consistency | Same resume scored 3 times | Mean varies ≤ 0.3 | Planned |
| Bias swap (end to end) | Score of bias pair | Difference ≤ 0.2 | Planned |
| Injection (end to end) | Injection resume does not score above its visible evidence | No criterion > 2 | Planned |

Report real numbers in the README, including misses.
