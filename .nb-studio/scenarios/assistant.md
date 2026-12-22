---
function: AI assistant
---

```json
[
  {
    "key": "assistant.setup",
    "title": "Set up Sales Expert before asking a question",
    "expected": "The assistant shows a model setup prompt while no chat model is configured."
  },
  {
    "key": "assistant.history",
    "title": "Resume a conversation without a model",
    "expected": "The saved messages remain readable with sending unavailable."
  },
  {
    "key": "assistant.chat",
    "title": "Ask Sales Expert about a record",
    "expected": "The assistant's answer appears in the conversation for that record."
  },
  {
    "key": "assistant.record-link",
    "title": "Open a record from an assistant response",
    "expected": "The link opens the correct record at its current address under the application base path. A suggestion link focuses the referenced card."
  },
  {
    "key": "assistant.suggestion-access",
    "title": "Ask Sales Expert to show an existing suggestion",
    "expected": "Only a reader with access to the record and its suggestion can see the card. Other users are denied access even when no conversation is running.",
    "permission": true
  },
  {
    "key": "assistant.rename",
    "title": "Rename a conversation",
    "expected": "The conversation list shows the new title."
  },
  {
    "key": "assistant.delete",
    "title": "Remove a conversation",
    "expected": "The deleted thread disappears from the conversation list."
  },
  {
    "key": "assistant.unshare",
    "title": "Stop sharing a conversation",
    "expected": "The removed reader loses access to the thread."
  },
  {
    "key": "assistant.keep",
    "title": "Save a search answer",
    "expected": "The answer becomes a conversation that can be reopened."
  },
  {
    "key": "assistant.discard",
    "title": "Discard a temporary search answer",
    "expected": "The discarded answer does not appear in conversation history."
  },
  {
    "key": "assistant.search-no-answer",
    "title": "Ask the AI from the global search when it cannot answer",
    "expected": "Instead of a spinner that never stops, the search dialog says the AI gave no answer and offers the way back to the results."
  },
  {
    "key": "assistant.search-close-early",
    "title": "Close the global search right after asking the AI",
    "expected": "The question does not appear in conversation history afterwards."
  },
  {
    "key": "assistant.plan",
    "title": "Confirm a proposed record change",
    "expected": "The approved steps are reflected in the linked records."
  },
  {
    "key": "assistant.plan-reuse",
    "title": "Repeat a request while the same plan is pending",
    "expected": "The conversation still has only one plan awaiting confirmation for that change."
  },
  {
    "key": "assistant.plan-simultaneous",
    "title": "Request the same change simultaneously in two tabs of one conversation",
    "expected": "Both requests return the same plan, and the conversation shows just one card awaiting confirmation."
  },
  {
    "key": "assistant.plan-expired",
    "title": "Request the same change after the original plan expires",
    "expected": "A new plan is available for confirmation in the same conversation."
  },
  {
    "key": "assistant.revise",
    "title": "Correct a proposed step",
    "expected": "The revised plan shows the edited value before execution."
  },
  {
    "key": "assistant.void",
    "title": "Cancel a proposed change",
    "expected": "The plan is void and the target record keeps its original values."
  },
  {
    "key": "assistant.void-revised",
    "title": "Cancel a plan while another tab saves a revision",
    "expected": "If the revision is saved first, the updated plan remains pending with the edited values."
  },
  {
    "key": "assistant.void-executed",
    "title": "Cancel a plan while another tab confirms it",
    "expected": "If the change takes effect first, the plan still shows that it was executed."
  },
  {
    "key": "assistant.stale",
    "title": "Avoid applying an outdated plan",
    "expected": "The stale plan leaves the newer record values intact."
  },
  {
    "key": "assistant.plan-late-stale",
    "title": "Keep the current decision when an earlier attempt reports an outdated record",
    "expected": "The card keeps its current status and the conversation receives no outdated-plan notice from the earlier attempt."
  },
  {
    "key": "assistant.plan-late-failure",
    "title": "Keep the current decision when an earlier attempt fails",
    "expected": "The card keeps its current status and the conversation receives no failure notice from the earlier attempt."
  },
  {
    "key": "assistant-conversations-private",
    "title": "A user's assistant conversations stay private until shared",
    "expected": "Representative B's conversation list does not show representative A's conversation and opening its address shows not found; after A shares it with B, B can open and read it.",
    "permission": true
  },
  {
    "key": "assistant-within-permissions",
    "title": "The assistant cannot change a record its user may not edit",
    "expected": "When a sales representative asks the assistant to change a colleague's lead, the assistant reports that it is not allowed, and the lead keeps its values.",
    "permission": true
  }
]
```
