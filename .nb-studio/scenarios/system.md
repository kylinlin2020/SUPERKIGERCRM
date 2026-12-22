---
function: System administration
---

```json
[
  {
    "key": "system.auth",
    "title": "Review sign-in methods",
    "expected": "The authentication page shows the current sign-in configuration."
  },
  {
    "key": "system.plugins",
    "title": "Inspect installed capabilities",
    "expected": "The Plugins page lists registered plugins."
  },
  {
    "key": "system.database",
    "title": "Inspect a business table",
    "expected": "Database Explorer shows columns for the selected table."
  },
  {
    "key": "system.disk",
    "title": "Check file storage",
    "expected": "The disk check displays the result for the selected disk."
  },
  {
    "key": "system.pause",
    "title": "Pause a schedule",
    "expected": "The schedule shows that it is disabled."
  },
  {
    "key": "system.resume",
    "title": "Resume a paused schedule",
    "expected": "The schedule shows that it is enabled."
  },
  {
    "key": "system.template",
    "title": "Customize a notification template",
    "expected": "The saved template preview contains the edited text."
  },
  {
    "key": "system.channel",
    "title": "Test email delivery",
    "expected": "The test message reaches the configured recipient.",
    "requires": ["mail"]
  },
  {
    "key": "system.retry",
    "title": "Retry a failed notification",
    "expected": "The delivery log records the retry.",
    "requires": ["mail"]
  },
  {
    "key": "system.mail",
    "title": "Inspect mail processing",
    "expected": "Mail settings shows the synchronization and submission queues."
  },
  {
    "key": "system.config",
    "title": "Save a runtime configuration change",
    "expected": "The settings view shows the saved value and any required restart."
  }
]
```
