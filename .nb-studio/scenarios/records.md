---
function: Records and ownership
---

```json
[
  {
    "key": "records.remove",
    "title": "Delete a personal comment",
    "expected": "The removed text disappears from the record timeline."
  },
  {
    "key": "records.history",
    "title": "Review a change to a record",
    "expected": "The change history shows the replaced and current values."
  },
  {
    "key": "records.drawer",
    "title": "Inspect a related record without losing the list",
    "expected": "Closing the related record returns to the original filtered list."
  },
  {
    "key": "records.attachment",
    "title": "Share a file in a comment",
    "expected": "Readers can open the attached file from the saved comment."
  },
  {
    "key": "records.edit-attachment",
    "title": "Attach a file while editing an existing record",
    "expected": "A user with update access but no create access can reopen the saved record and download the file. A user with neither permission cannot upload a file for the record form.",
    "permission": true
  },
  {
    "key": "records.preview-image",
    "title": "Preview a PNG attached to a record",
    "expected": "The attachment list shows a thumbnail that opens the full image in the preview dialog."
  },
  {
    "key": "records.download-svg",
    "title": "Download an SVG attached to a record",
    "expected": "The attachment list shows the SVG as a file without a thumbnail. Even a direct preview link downloads the file instead of displaying it."
  },
  {
    "key": "records.reply",
    "title": "Respond to a comment in context",
    "expected": "The reply remains in its thread when the parent is removed."
  },
  {
    "key": "records.mention",
    "title": "Notify a colleague in a comment",
    "expected": "The mentioned colleague receives one notification for the comment."
  },
  {
    "key": "records.sort",
    "title": "Rank records by a list column",
    "expected": "Rows follow the chosen sort order."
  },
  {
    "key": "records.legacy",
    "title": "Follow a saved CRM bookmark",
    "expected": "The old record address opens the corresponding current page."
  },
  {
    "key": "records-rep-edits-own",
    "title": "A sales representative edits their own lead but not a colleague's",
    "expected": "The representative saves a change to a lead they own; on a lead owned by a colleague the page shows no Edit action and the lead keeps its values; a sales manager can edit that colleague's lead.",
    "permission": true
  },
  {
    "key": "records-delete-scope",
    "title": "A sales manager deletes only the records they created",
    "expected": "The sales manager deletes a company they created; a company created by someone else shows no Delete action; a sales representative sees no Delete action on any company; the administrator can delete any company without linked records.",
    "permission": true
  },
  {
    "key": "records-assign-owner",
    "title": "A sales manager hands an opportunity to another representative",
    "expected": "The sales manager changes the opportunity's owner to another representative and the new owner appears on the record; a sales representative cannot give their own opportunity to a colleague and the opportunity keeps its owner.",
    "permission": true
  },
  {
    "key": "records-export",
    "title": "A sales manager exports the lead list",
    "expected": "The sales manager downloads the lead list as a file containing the listed leads; a sales representative sees no Export action on the same list.",
    "permission": true
  },
  {
    "key": "records-comment-own",
    "title": "An author revises a record comment",
    "expected": "The author's revised text appears on the lead. A colleague cannot change it.",
    "permission": true
  },
  {
    "key": "records-role-scope-change",
    "title": "An administrator limits sales representatives to their own leads",
    "expected": "After the administrator sets the Sales representative role's lead view scope to records they own, a representative's lead list and search show only leads they own, and opening a colleague's lead address shows no-access or not found.",
    "permission": true
  },
  {
    "key": "records-search-visibility",
    "title": "Global search shows only records the user may view",
    "expected": "Searching a colleague's company name returns it for a sales representative with full view scope, and returns nothing for a user without a CRM role.",
    "permission": true
  },
  {
    "key": "records.inline-refused",
    "title": "Edit a field in place when the save is refused",
    "expected": "A message under the field says the change was not saved, even when the server's reason has no wording of its own."
  },
  {
    "key": "records.load-more-retry",
    "title": "Keep reading a long record timeline after a page fails to load",
    "expected": "The end of the timeline says it couldn't load more with a Try again button, and pressing it once the connection is back shows the older entries."
  },
  {
    "key": "records.refresh-after-delete",
    "title": "See a related list without a record deleted elsewhere",
    "expected": "After a related record further down a record's list is deleted and the record is refreshed, the list shows the remaining records only and its count matches."
  }
]
```
