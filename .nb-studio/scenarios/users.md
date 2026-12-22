---
function: Users and roles
---

```json
[
  {
    "key": "users.unassign",
    "title": "Remove a sales role from a user",
    "expected": "The saved assignments no longer include that role."
  },
  {
    "key": "users.create",
    "title": "Create a local user",
    "expected": "The new user appears in Users."
  },
  {
    "key": "users.edit",
    "title": "Update a user's display name",
    "expected": "The list shows the revised name."
  },
  {
    "key": "users.disable",
    "title": "Suspend a user",
    "expected": "The user is marked disabled."
  },
  {
    "key": "users.enable",
    "title": "Restore a disabled user",
    "expected": "The user is marked active again."
  },
  {
    "key": "users.password",
    "title": "Reset a user's password",
    "expected": "The Reset password dialog closes as soon as the save succeeds, without asking to discard changes, and the user can sign in with the replacement password."
  },
  {
    "key": "users.password-failed",
    "title": "Keep a replacement password that failed to save",
    "expected": "While the save runs, Esc leaves the dialog open; after the save fails, closing the dialog asks Discard changes? and Keep editing keeps the typed password."
  },
  {
    "key": "users.sessions",
    "title": "Revoke a user's sessions",
    "expected": "The affected browser requires a new sign-in."
  },
  {
    "key": "users.invite",
    "title": "Invite a teammate and close the results",
    "expected": "The Invitations results show each address's outcome, with the invitation link to copy when no email went out; Done returns to the user list without asking to discard changes, and the recipient receives a link for the pending invitation.",
    "requires": ["mail"]
  },
  {
    "key": "users.invite-failed",
    "title": "Keep the addresses of an invitation that failed to send",
    "expected": "After the invitation fails, the dialog shows the error with the typed addresses kept, and leaving it asks Discard changes? first."
  },
  {
    "key": "users.resend",
    "title": "Resend an invitation",
    "expected": "The invited address receives another invitation.",
    "requires": ["mail"]
  },
  {
    "key": "users.accept",
    "title": "Join through an invitation",
    "expected": "The invited user can sign in to their account.",
    "requires": ["mail"]
  },
  {
    "key": "users.cancel",
    "title": "Cancel a pending invitation",
    "expected": "The invitation disappears from the pending list.",
    "requires": ["mail"]
  },
  {
    "key": "users-last-admin-kept",
    "title": "The last administrator keeps the administrator role",
    "expected": "Removing the administrator role from the only administrator, or deleting that account, is refused with a message and the account stays an administrator.",
    "permission": true
  },
  {
    "key": "users-delete-record-owner",
    "title": "A user who still owns CRM records cannot be deleted",
    "expected": "The deletion is refused while the user owns CRM records. A user with no remaining records or other blocking references can be deleted.",
    "permission": true
  },
  {
    "key": "users-sales-role-audience",
    "title": "Prevent a sales role from being assigned to everyone",
    "expected": "An administrator attempting to assign a sales role to all signed-in users receives an error. The role's member list stays unchanged.",
    "permission": true
  },
  {
    "key": "users-role-assignment",
    "title": "An administrator gives a user a sales role",
    "expected": "The administrator gives a user without a CRM role the Sales representative role; after signing in again the user sees the lead list and can create a lead; a sales manager does not see the Users page.",
    "permission": true
  }
]
```
