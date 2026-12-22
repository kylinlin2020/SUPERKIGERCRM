# Custom fields

Read this before changing custom fields: the fields an administrator adds to companies and contacts, their settings page, and how they show on records, lists, forms, CSV files, history and the AI's context.

## What they are

An administrator adds fields of their own to companies and contacts (Settings → Business configuration → Custom fields, `/settings/custom-fields`). Only these two objects have them (`customFieldEntities` in `server/providers/crm/custom-fields.ts`). Each field has a key (`cf_` and 8 lowercase letters or digits, made by `newCustomFieldKey()` in the browser, never changed), a label, a type (`text`, `textarea`, `number`, `date`, `select`, `multi`, `url`), choices for `select` and `multi`, and the switches `required` and `archived`. An object has at most 30 fields; a choice field has 1 to 100 choices.

A field can be turned off (`archived`), which hides it everywhere and keeps its values, and turned on again. Or it can be deleted, turned on or off (`DELETE /api/customFields/:entity/:key`, `CrmService.deleteCustomField`): after a confirmation that says how many records hold a value (`GET …/usage`), its values are cleared from every record in one transaction, which cannot be undone. The definition stays in the setting marked `deleted`, so that history lines that changed it still show its label (`customFieldsOf(..., { deleted: true })`); it is shown nowhere else, a save neither lists nor changes it (`checkCustomFields` appends the deleted ones), its key cannot be reused, and its label can.

Its type is fixed once added, because its stored values were written for that type. `checkCustomFields` refuses a list that leaves out a field not deleted or changes a type, and its reasons are the `customFields.errors.*` strings. The settings dialog also refuses a label that one of the object's own fields has in the current interface language (`builtInLabel`); the server does not check that, as the labels are translations.

The settings page orders the fields by dragging a row's handle onto another row (native HTML5 dragging, as the deal board's), and from each row's actions, Move up and Move down, which a touch screen and the keyboard use since native dragging is a mouse's only. Every change saves the whole list at once.

## Storage and the API

- The definitions are one `crmSettings` row, `customFields`, holding `{ companies: [...], contacts: [...] }`, saved whole per object by `PUT /api/customFields` (`CrmService.saveCustomFields`, the `manage settings` capability, inside `upsertCrmSetting`'s row lock). The workspace (`GET /api/workspace`) returns them as `customFields`, read leniently by `readCustomFields`, which skips a damaged entry.
- `customFields` must stay in `WORKSPACE_PATHS` (`server/routes/crm-paths.ts`). That list is what puts the CRM's authentication guard on the route.
- The values are one JSON column per record, `customFields` on `crmCompanies` and `crmContacts` (migration `202612180001_crm_custom_fields`), an object keyed by field key. It is in `jsonFields` (`values.ts`), so like the CRM's other JSON fields it is stored as JSON text inside the JSON column.
- A write sends only the fields it changes (`customFields: { cf_x: value }`). `mergeCustomValues` merges them into the stored object, checks each with `customValue`, and refuses an unknown or turned-off key (`invalidInput`) and a required value being cleared (`required`, field `customFields.<key>`). An empty value removes the key.
- Permissions follow the record. The field permission is `customFields` as a whole; there are no per-field permissions.

## Required

`required` is enforced by the forms (create, edit and inline editing ask for it) and by the server refusing to clear a value already set. Records the CRM creates itself (a lead's conversion, AI capture, the demo and sample data, CSV rows that leave the column out) may leave it empty. This is a deliberate choice, which the settings dialog's hint states, so that adding a required field later does not break those flows.

## Pages

- **Shared helpers.** `client/components/crm/custom-field-values.ts` holds `customFieldsOf`, `mayReadCustomFields`, `customFieldAsField`, `withCustomValues`, the CSV helpers and `expandCustomChanges`. A custom field is shown and edited through the CRM's own `Value` and `InlineField`, given a `Field` made from its definition and the record with its values spread on it.
- **Record page.** `CustomFieldRows` (`custom-fields.tsx`) adds the fields as rows at the end of a company's Profile card and a contact's Personal info card, not a card of their own. Each value is edited in place and saved alone. A company's also end its card on the other records' pages (`CompanyCard` in `related-records.tsx`: a deal's, a contact's, a task's, an approval's), saved there by a plain PATCH. A link field is the website's chip (`WebsiteField`, its address without the scheme). Each row's icon is its type's (`TYPE_ICONS` in `field-icons.tsx`). A lead holds its contact's and its company's custom values too (`customFields` on `crmLeads`, migration `202612180002_crm_lead_custom_fields`; `customFieldsFor` gives a lead both objects' fields, none required): its Contact card ends with the contact's and its Company card with the company's (`CustomFieldRows`' `from`), and its form, list filter, CSV and history take them as they take its own. Its conversion carries each value to the object whose field it is (`customValuesOf` in `conversion.ts`); into a contact or company that already exists, only the values it has none for, unless the person asked to overwrite. Deleting a field clears it from the leads too, and its usage counts them.

A multi field in a form keeps one column, its chips wrapping; only a field picking people takes the whole row.

The list search (`CrmService.filtered`, so the global search and the agents' `list` and `search` commands too) also looks in `customFields`' JSON text (`inCustom`), and `crm custom-fields list` (`GET /api/customFields`, for whoever may read companies or contacts) names the keys of a record's `customFields` for an agent, which reads no settings.

- **Forms.** `RecordForm` (`form.tsx`) adds the fields after the CRM's own, labelled with the administrator's label, and sends them as `customFields`.
- **List.** Custom fields are not list columns (a choice made on 2026-12-18: the list has no per-person column picker, and every field as a column made it too wide). A `select` field is a filter, kept in the address under its key and sent as `custom={"cf_x":"choice"}`. On the server this is a LIKE on the JSON text (`customChoiceLikes` with `jsonTextLike`); its patterns match the escaped text the column holds. Other types are not filterable. A reader whose permission set leaves out `customFields` has the filter ignored, as the search skips the JSON for them, so neither tells them a value.
- **CSV.** Export adds a column per field under its label, or its key when the label is one of the CRM's column names (`customColumn`). Import takes the same columns (`packCustomColumns`); a `multi` cell is a JSON list or choices separated by commas or semicolons.
- **History.** `HistoryChanges` expands a `customFields` change into one row per field it touched (`expandCustomChanges`), named by label, turned-off fields included.

## The AI

The company and contact context of the deal follow-up (`opportunity-evaluation.ts`) and of task preparation (`task-preparation.ts`) includes the values as `Label: value` lines (`customFieldLines`). No business rule, approval, automation or report depends on a custom field.

## Not supported

Formula and relation fields, per-field permissions, list columns and sorting by a custom field, and filtering by types other than `select`.

## Tests

- `tests/logic/crm/custom-fields.test.ts`: definitions, values, merging, the settings route's 401/403/200, deleting, the filter, the migration, CSV import and export, a reader without the field (hidden, unfilterable, unsearchable, unwritable) and the demo's fields.
- `tests/components/custom-fields-access.test.tsx` and `custom-fields-csv.test.tsx`: the rows and form by permission; CSV columns, round trip and the import dialog. The follow-up and review prompts are checked in `lead-follow-ups.test.ts` and `opportunity-follow-ups.test.ts`.
- `tests/components/custom-fields-settings.test.tsx`: the settings page, its name checks and deleting.
- `tests/components/crm-list-filters.test.tsx`: the list's filter, and no custom column.

## The demo's custom fields

The demo import (`server/providers/crm/demo-custom-fields.ts`) adds seven company fields and six contact fields, one of each type, all turned off, and fills them on every demo company and contact, so an administrator who turns one on sees it filled. Their labels, choices and the phrases the values are made from are in `demo-content/custom-fields-zh-CN.ts` and `custom-fields-en-US.ts`. The English set follows international usage rather than translating the Chinese one: a preferred name instead of a WeChat ID, an RFP link instead of a tender notice. The values are written straight to the rows, with no history entry, since the fields are off and turning one on should not flood the timeline. The keys are fixed (`cf_dmco0001`…, `cf_dmct0001`…), and only the demo uses them. The import skips the fields entirely when any custom field is already in use, so the demo never sits beside an administrator's own fields. Removing the demo, and Demo Mode's clearing, take out the fields with these keys whether turned on or off, so the next import writes them again.
