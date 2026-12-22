---
function: Leads
---

```json
[
  {
    "key": "leads.create",
    "title": "Register a new lead",
    "expected": "The lead list contains the new lead with the submitted name."
  },
  {
    "key": "leads.landline",
    "title": "Save a lead’s Chinese landline number",
    "expected": "The saved lead shows 057188888888 as 0571-88888888. A 12-digit number starting with 0086 appears in domestic format without the country code."
  },
  {
    "key": "leads.filter",
    "title": "Find a lead by phone",
    "expected": "The filtered list shows the matching lead even when the number is formatted differently."
  },
  {
    "key": "leads.work",
    "title": "Start working a lead",
    "expected": "The lead appears under Working."
  },
  {
    "key": "leads.nurture",
    "title": "Keep a lead for later",
    "expected": "The lead is marked Nurturing."
  },
  {
    "key": "leads.invalid",
    "title": "Disqualify a lead",
    "expected": "The lead shows Invalid with its reason."
  },
  {
    "key": "leads.convert",
    "title": "Convert a qualified lead into a deal",
    "expected": "The converted lead links to the company, contact, and opportunity with the selected expected close date."
  },
  {
    "key": "leads.delete",
    "title": "Remove a lead with follow-up tasks",
    "expected": "The lead and tasks linked only to it disappear while independently linked tasks remain."
  }
]
```
