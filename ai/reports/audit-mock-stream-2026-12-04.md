# Generation audit: mock (mock-wizard-v1)

Run at 2026-12-04T16:34:12.213Z · 2 run(s) per scenario · 14 generations in total

> **Mock provider.** This run tests the pipeline (prompt → extract → validate → compile), not LLM quality.
> Run again with `LLM_PROVIDER=openai` for real model numbers.

| Metric | Value |
|---|---|
| Valid on first try | 100% |
| Valid after one repair | 100% |
| Rejected (falls back to static wizard) | 0 |
| Errors (timeout / LLM failure) | 0 |
| Latency mean / p95 / max | 970 / 1112 / 1112 ms |
| Time to first token mean / p95 / max | 51 / 59 / 59 ms |

## By scenario

| Scenario | Runs | First try | After repair |
|---|---|---|---|
| text: Full name | 2 | 2 | 2 |
| text: PAN Number | 2 | 2 | 2 |
| date: Date of birth | 2 | 2 | 2 |
| number: Annual income | 2 | 2 | 2 |
| select: Employment type | 2 | 2 | 2 |
| text: IFSC code | 2 | 2 | 2 |
| checkbox: I agree to the credit check | 2 | 2 | 2 |

## Violations seen

None.
