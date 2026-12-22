// An administrator's own fields (Settings → Custom fields) as rows of a
// record page's card, after the CRM's own: a company's in its Profile, a
// contact's in Personal info. Each is shown and edited through the same
// InlineField as the CRM's own fields (custom-field-values.ts).
import type { ReactElement } from 'react';
import {
  mayEditField,
  toText,
  useCrmApi,
  useMetadata,
  useRefresh,
  type CrmRecord,
  type Entity,
} from './api.js';
import {
  customChoices,
  customFieldAsField,
  customFieldsOf,
  mayReadCustomFields,
  withCustomValues,
} from './custom-field-values.js';
import { InlineField } from './inline.js';
import { InfoRow, WebsiteField } from './record-info.js';
import type { CustomFieldEntity } from '../../../server/providers/crm/custom-fields.js';

// The rows, each edited in place and saved alone: the change names that
// field only.
export function CustomFieldRows({
  entity,
  record,
  editable,
  patch,
  from,
}: {
  entity: Entity;
  // A lead's card: the contact's fields or the company's.
  from?: CustomFieldEntity;
  record: CrmRecord;
  editable: boolean;
  // Saves a change to the record and reads it again (the record page's);
  // without one, the record is changed and the page's data read again (a
  // company's card on another record's page).
  patch?: (values: Record<string, unknown>) => Promise<void>;
}): ReactElement | null {
  const { data: meta } = useMetadata();
  const api = useCrmApi();
  const refresh = useRefresh();
  const save =
    patch ??
    (async (values: Record<string, unknown>): Promise<void> => {
      await api(`${toText(entity)}/${toText(record.id)}`, 'PATCH', values);
      await refresh();
    });
  const fields = customFieldsOf(meta, entity, { from });
  if (!fields.length || !mayReadCustomFields(meta, entity)) return null;
  const canEdit =
    editable && mayEditField(meta, entity, record, 'customFields');
  const shown = withCustomValues(record);
  return (
    <>
      {fields.map((field) => (
        <InfoRow
          key={field.key}
          field={field.key}
          fieldType={field.type}
          label={field.label}
        >
          {field.type === 'url' ? (
            // A link as the website's: a chip that opens it.
            <WebsiteField
              entity={entity}
              field={field.key}
              record={shown}
              editable={canEdit}
              label={field.label}
              onSave={(value) =>
                save({ customFields: { [field.key]: value ?? null } })
              }
            />
          ) : (
            <InlineField
              entity={entity}
              record={shown}
              field={customFieldAsField(field)}
              editable={canEdit}
              label={field.label}
              choices={
                field.type === 'select' || field.type === 'multi'
                  ? customChoices(field)
                  : undefined
              }
              hint
              longText='popover'
              onSave={(value) =>
                save({ customFields: { [field.key]: value ?? null } })
              }
            />
          )}
        </InfoRow>
      ))}
    </>
  );
}
