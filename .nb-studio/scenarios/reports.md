---
function: Sales reports
---

```json
[
  {
    "key": "reports.summary",
    "title": "Compare sales results across currencies",
    "expected": "Totals are shown separately for each currency."
  },
  {
    "key": "reports.leadMeasures",
    "title": "Summarize leads by creation month",
    "expected": "Requesting phone numbers as a measure returns HTTP 400 and identifies measures as invalid."
  },
  {
    "key": "reports.closeDateAmounts",
    "title": "Compare opportunity amounts by expected closing quarter",
    "expected": "Readers with access to amounts see quarterly totals. Readers with access only to the expected close date receive HTTP 403 for the amount field.",
    "permission": true
  },
  {
    "key": "reports.weekly",
    "title": "Review team activity by week",
    "expected": "The weekly breakdown shows completed tasks and comments for each seller. Deleted comments no longer count even when their replies remain."
  },
  {
    "key": "reports.pipeline",
    "title": "Inspect the sales pipeline",
    "expected": "The report shows the distribution of opportunities by stage."
  }
]
```
