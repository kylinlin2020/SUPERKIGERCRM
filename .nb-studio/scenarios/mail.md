---
function: Mail
---

```json
[
  {
    "key": "mail.timeline",
    "title": "Review earlier mail on a record",
    "expected": "Earlier messages appear together in the timeline."
  },
  {
    "key": "mail.connect",
    "title": "Connect a personal mailbox",
    "expected": "The connected account appears under Mail accounts.",
    "requires": ["mail"]
  },
  {
    "key": "mail.sync",
    "title": "Synchronize selected mail folders",
    "expected": "The mailbox shows messages from the selected folders.",
    "requires": ["mail"]
  },
  {
    "key": "mail.disconnect",
    "title": "Disconnect a mailbox",
    "expected": "The removed account disappears from Mail accounts.",
    "requires": ["mail"]
  },
  {
    "key": "mail.identity",
    "title": "Change the sender's display name",
    "expected": "A new message shows the updated sender.",
    "requires": ["mail"]
  },
  {
    "key": "mail.signature",
    "title": "Maintain a personal signature",
    "expected": "The chosen signature text appears in a new draft.",
    "requires": ["mail"]
  },
  {
    "key": "mail.draft",
    "title": "Resume an email draft",
    "expected": "The draft retains its recipients, subject and body.",
    "requires": ["mail"]
  },
  {
    "key": "mail.conflict",
    "title": "Resolve conflicting drafts",
    "expected": "The retained version opens as the current draft.",
    "requires": ["mail"]
  },
  {
    "key": "mail.send",
    "title": "Send a message with an attachment",
    "expected": "The sent message shows the file and intended recipient.",
    "requires": ["mail"]
  },
  {
    "key": "mail.bulk",
    "title": "Send a message to a group",
    "expected": "The submission list shows the individual deliveries.",
    "requires": ["mail"]
  },
  {
    "key": "mail.label",
    "title": "Organize messages with a label",
    "expected": "The selected messages appear under the saved label.",
    "requires": ["mail"]
  },
  {
    "key": "mail.move",
    "title": "Move a message to another folder",
    "expected": "The destination folder contains the moved message.",
    "requires": ["mail"]
  },
  {
    "key": "mail.read",
    "title": "Mark a message as read",
    "expected": "The unread indicator disappears from the message.",
    "requires": ["mail"]
  },
  {
    "key": "mail.delete",
    "title": "Discard a message",
    "expected": "The message is removed from its original folder.",
    "requires": ["mail"]
  },
  {
    "key": "mail.content",
    "title": "Recover missing message content",
    "expected": "The message body becomes readable after a successful retry.",
    "requires": ["mail"]
  },
  {
    "key": "mail.retry",
    "title": "Retry a failed delivery",
    "expected": "The delivery history shows the new attempt.",
    "requires": ["mail"]
  },
  {
    "key": "mail.cancel",
    "title": "Cancel a queued delivery",
    "expected": "The submission shows Canceled.",
    "requires": ["mail"]
  },
  {
    "key": "mail.retrySync",
    "title": "Recover a failed sync",
    "expected": "The account's sync history shows the new attempt.",
    "requires": ["mail"]
  },
  {
    "key": "mail.cancelSync",
    "title": "Stop a running sync",
    "expected": "The selected sync run stops.",
    "requires": ["mail"]
  },
  {
    "key": "mail.template",
    "title": "Save a reusable email template",
    "expected": "The template list shows the saved subject."
  },
  {
    "key": "mail-personal-mailbox",
    "title": "Each user's mailbox shows only their own accounts and messages",
    "expected": "Representative A sees their own mail account and messages in the mailbox; representative B's mailbox shows neither A's account nor A's messages.",
    "permission": true,
    "requires": ["mail"]
  }
]
```
