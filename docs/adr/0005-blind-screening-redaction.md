# 0005. Redact identity before any model call

- **Status:** Accepted
- **Date:** 2026-11-28

## Context

Models can be biased by names, gender, age and college prestige. Hiring decisions must be defensible. The course taught maskflow for PII masking.

## Decision

Redact every resume line before embedding or LLM use (`app/rag/redact.py`):

1. maskflow `MaskflowReversibleAnonymizer(patterns_only=True)` restricted to `EMAIL`, `INDIAN_MOBILE`, `PHONE`.
2. Our own rules: the candidate's name and its parts, gender words, age, marital status, colleges, profile links.

Store the original text separately for the recruiter UI. Extract the GitHub username before redaction.

## Alternatives considered

| Option | Why not |
| --- | --- |
| maskflow with person-name detection (NER or name patterns) | Tested on our resumes: it replaced "Kafka", "AWS" and "B.Tech" with fake names, destroying the evidence we score on |
| No redaction, "tell the model to ignore names" | Unverifiable; fails the bias test by design |

## Consequences

- `test_bias_pair_redacts_to_identical_text` proves two resumes differing only in name and gender produce byte-identical model input.
- Some false positives are possible (e.g. a project named after a college). Acceptable: it removes context, not skills.
- The name heuristic assumes the name is in the first three lines.
