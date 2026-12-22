---
function: WhatsApp
---

```json
[
  {
    "key": "whatsapp.verify",
    "title": "Verify a business number",
    "expected": "The number shows the latest connection check result."
  },
  {
    "key": "whatsapp.connect",
    "title": "Configure the WhatsApp Business connection",
    "expected": "The connection page shows the saved configuration."
  },
  {
    "key": "whatsapp.number",
    "title": "Register a business number",
    "expected": "The number appears in the connection list."
  },
  {
    "key": "whatsapp.edit",
    "title": "Correct a business number's label",
    "expected": "The connection shows the new label."
  },
  {
    "key": "whatsapp.remove",
    "title": "Remove a business number",
    "expected": "The number disappears from the configured list."
  },
  {
    "key": "whatsapp.health",
    "title": "Recheck a failing connection",
    "expected": "The page shows the latest health result."
  },
  {
    "key": "whatsapp.read",
    "title": "Read a customer conversation",
    "expected": "The selected thread shows its messages without an unread indicator."
  },
  {
    "key": "whatsapp.link",
    "title": "Link a conversation to an existing lead",
    "expected": "The lead's timeline shows the linked messages."
  },
  {
    "key": "whatsapp.convert",
    "title": "Keep a lead's WhatsApp conversation when converting it into an opportunity",
    "expected": "The conversation appears on the new opportunity's timeline and on other opportunities that list the contact. It stays off unrelated opportunities at the same company."
  },
  {
    "key": "whatsapp.new",
    "title": "Create a lead from an unknown sender",
    "expected": "The conversation links to the newly created lead."
  },
  {
    "key": "whatsapp.delete",
    "title": "Delete a customer conversation",
    "expected": "Its messages disappear from the linked timeline."
  },
  {
    "key": "whatsapp-connection-admin-only",
    "title": "Only an administrator manages the WhatsApp connection",
    "expected": "The administrator opens the WhatsApp connection page with its numbers; a sales manager and a sales representative see no way to it, and opening its address directly shows a no-access page.",
    "permission": true
  },
  {
    "key": "whatsapp-reply-capability",
    "title": "A representative replies to a customer only with the WhatsApp reply permission",
    "expected": "A sales representative sends a reply that appears in the conversation; after the administrator removes the reply permission from their role, the reply box is disabled and no message is sent.",
    "permission": true
  },
  {
    "key": "whatsapp-page-roleless",
    "title": "A user without a CRM role cannot read WhatsApp conversations",
    "expected": "The user without a CRM role sees no WhatsApp entry, and opening the WhatsApp page address directly shows a no-access page without conversations.",
    "permission": true
  },
  {
    "key": "whatsapp.failed",
    "title": "Check a failed WhatsApp reply",
    "expected": "A failed message still shows Failed after a delayed sent receipt arrives."
  }
]
```
