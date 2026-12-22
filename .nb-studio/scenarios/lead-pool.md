---
function: Lead pool
---

```json
[
  {
    "key": "lead-pool.unassigned",
    "title": "Create a lead directly in the pool",
    "expected": "The new lead has no owner and counts toward the pool."
  },
  {
    "key": "lead-pool.release-during-followup",
    "title": "Return a lead to the pool during an AI follow-up",
    "expected": "The withdrawn card still says the lead returned to the pool. The conversation that requested the follow-up shows no success or failure message for it."
  },
  {
    "key": "lead-pool.recall",
    "title": "Recover a stalled lead automatically",
    "expected": "The warned owner's stalled lead returns to the pool when recall is enabled."
  },
  {
    "key": "lead-pool-release-claim",
    "title": "A seller claims a released lead",
    "expected": "The first eligible seller to claim the released lead becomes its sole owner.",
    "permission": true
  },
  {
    "key": "lead-pool-manager-release",
    "title": "A sales manager returns a representative's lead to the pool",
    "expected": "The sales manager releases a lead owned by a representative, the lead appears in the pool and the former owner gets a notice that it was pooled.",
    "permission": true
  },
  {
    "key": "lead-pool-admin-cannot-claim",
    "title": "An administrator who does not sell cannot claim a pooled lead",
    "expected": "The administrator sees the pooled lead but claiming it is refused with a message, and the lead stays in the pool without an owner.",
    "permission": true
  }
]
```
