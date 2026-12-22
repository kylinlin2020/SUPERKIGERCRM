---
function: Inbox and overview
---

```json
[
  {
    "key": "inbox.overview",
    "title": "Review the sales workload",
    "expected": "The overview shows the signed-in user's work and links to the relevant records."
  },
  {
    "key": "inbox.read",
    "title": "Review a new notification",
    "expected": "The opened notice is marked read."
  },
  {
    "key": "inbox.unread",
    "title": "Flag a notice for later",
    "expected": "The notice reappears in the unread list."
  },
  {
    "key": "inbox.clear",
    "title": "Catch up on outstanding notices",
    "expected": "The unread count clears after marking all as read."
  },
  {
    "key": "inbox.delete",
    "title": "Discard an old notice",
    "expected": "The notice no longer appears in the inbox."
  },
  {
    "key": "inbox.decision",
    "title": "Revisit a suggested action",
    "expected": "The inbox leaves the record pane empty until the user selects a suggestion or opens a direct link, then shows that suggestion and its record."
  },
  {
    "key": "inbox-personal",
    "title": "Each user sees only their own notifications and decisions",
    "expected": "The recipient sees the notice in their inbox. A colleague who was not addressed does not see it.",
    "permission": true
  }
]
```
