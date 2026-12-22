---
function: Sign-in and page access
---

```json
[
  {
    "key": "access.login",
    "title": "Sign in with a local account",
    "expected": "The signed-in user reaches the CRM with their account menu available."
  },
  {
    "key": "access.logout",
    "title": "End a CRM session",
    "expected": "A protected page asks the former user to sign in again."
  },
  {
    "key": "access.reset",
    "title": "Recover a forgotten password",
    "expected": "The account accepts the new password from the reset link.",
    "requires": ["mail"]
  },
  {
    "key": "access.device",
    "title": "Authorize a CLI sign-in",
    "expected": "The device confirmation page shows the approved request."
  },
  {
    "key": "access.deny",
    "title": "Decline a CLI sign-in",
    "expected": "The device request ends without granting access."
  },
  {
    "key": "access-anonymous-redirect",
    "title": "An anonymous visitor opening a CRM page is sent to sign in",
    "expected": "Opening the overview, a lead list or a record address without signing in shows the sign-in page, and no CRM data appears before signing in.",
    "permission": true
  },
  {
    "key": "access-roleless-member",
    "title": "A signed-in user without a CRM role sees no business data",
    "expected": "The user without a CRM role signs in, the menu shows no leads, companies, contacts, opportunities, tasks or reports, and opening a lead list address directly shows a no-access page instead of records.",
    "permission": true
  },
  {
    "key": "access-workspace-without-leads",
    "title": "Open an authorized CRM page without access to leads",
    "expected": "A company viewer sees only companies in their assigned scope, and a CRM settings manager can open General. Neither user can view lead records.",
    "permission": true
  },
  {
    "key": "access-settings-admin-only",
    "title": "Open administrative pages with the required access",
    "expected": "The administrator can open General, Users and Roles and permissions. Sales users without administrative grants cannot open these pages. Demo data is available only on a dedicated demo deployment.",
    "permission": true
  },
  {
    "key": "access-phone-back",
    "title": "Return from a child page on a phone",
    "expected": "On a phone or a narrow tablet, the header of a child page such as Business guidance shows a back arrow and the page title instead of the brand, and the arrow returns to Agents; top-level pages show the brand alone."
  },
  {
    "key": "access-storage-refused",
    "title": "Open pages in a browser that refuses session storage",
    "expected": "With session storage disabled, the lead list and the other pages open and navigate normally instead of staying on Loading page."
  }
]
```
