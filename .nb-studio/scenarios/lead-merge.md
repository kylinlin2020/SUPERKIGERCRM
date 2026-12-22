---
function: Duplicate leads
---

```json
[
  {
    "key": "lead-merge.detect",
    "title": "Find possible duplicates before converting a lead",
    "expected": "Matching companies, contacts and open deals appear for review."
  },
  {
    "key": "lead-merge.suggest",
    "title": "Ask for a merge recommendation",
    "expected": "The proposal shows field choices before either record changes."
  },
  {
    "key": "lead-merge.status",
    "title": "Choose which status to keep when merging two open leads",
    "expected": "The remaining lead shows the selected status from either saved lead, including when the user accepts the AI recommendation."
  },
  {
    "key": "lead-merge.incoming",
    "title": "Combine a new inquiry with an existing lead",
    "expected": "The existing lead keeps its status and shows the selected inquiry details without a second record."
  },
  {
    "key": "lead-merge-needs-edit",
    "title": "A representative merges duplicate leads only when they may edit them",
    "expected": "A sales representative merges two duplicate leads they own into one; when the duplicate belongs to a colleague, merging is not offered or is refused and both leads stay; a sales manager can merge them.",
    "permission": true
  },
  {
    "key": "lead-merge.owner-scope",
    "title": "A user who may edit every lead but not assign leads merges a colleague's duplicate",
    "expected": "With a permission set that lets a sales representative edit all leads but does not grant Assign, the representative merges their lead with a colleague's duplicate, cannot pick the colleague as owner, and the kept lead shows its own owner afterwards; a sales manager, who may edit all leads and assign them, can pick the colleague and the kept lead shows the colleague as owner.",
    "permission": true
  }
]
```
