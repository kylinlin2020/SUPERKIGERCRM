---
function: Tasks
---

```json
[
  {
    "key": "tasks.create",
    "title": "Schedule a follow-up task",
    "expected": "The saved task shows its title and due date."
  },
  {
    "key": "tasks.calendar",
    "title": "Locate a scheduled task on the calendar",
    "expected": "The selected date shows the corresponding task."
  },
  {
    "key": "tasks.reschedule",
    "title": "Move a task to another date",
    "expected": "The task shows the revised date when reopened."
  },
  {
    "key": "tasks.complete",
    "title": "Finish a task",
    "expected": "The completed task leaves the open list."
  },
  {
    "key": "tasks.cancel",
    "title": "Cancel an outstanding task",
    "expected": "The closed list shows the task as canceled."
  },
  {
    "key": "tasks.cancellation-notice",
    "title": "Notify participants when a task is canceled",
    "expected": "When the owner cancels a task, the other team members on it receive one cancellation notice each. Renaming the canceled task or changing its due date sends no further cancellation or rescheduling notice."
  },
  {
    "key": "tasks.reopen",
    "title": "Resume an unfinished task",
    "expected": "The reopened task returns to the active list."
  },
  {
    "key": "tasks.outcome",
    "title": "Record the outcome of a customer interaction",
    "expected": "The task shows the saved feedback."
  },
  {
    "key": "tasks.organize",
    "title": "Turn rough meeting notes into feedback",
    "expected": "A reviewable feedback draft contains the key points."
  },
  {
    "key": "tasks.prepare",
    "title": "Use the task assistant's preparation",
    "expected": "The accepted preparation appears in the task description."
  },
  {
    "key": "tasks.delete",
    "title": "Remove a task",
    "expected": "The task disappears from its linked record."
  },
  {
    "key": "tasks-preparation-private",
    "title": "A task's AI preparation is shown only to the people doing the task",
    "expected": "The task's owner and participants see its AI preparation; another user who can open the task sees the task without the preparation.",
    "permission": true
  },
  {
    "key": "tasks.prepare-rerun",
    "title": "Ask the assistant to prepare the same task again while preparation is running",
    "expected": "Only the latest preparation is available to accept. The conversation shows no completion or failure message for the superseded preparation."
  },
  {
    "key": "tasks.dst",
    "title": "Review today's tasks on a daylight saving transition",
    "expected": "The agenda includes tasks through the end of the current business day and excludes tasks due tomorrow."
  }
]
```
