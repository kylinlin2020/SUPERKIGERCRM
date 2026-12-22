import { approverChoices } from './approver-choices.js';
import { toText, type Entity, type Field, type Metadata } from './api.js';

/**
 * What a picked field offers, the same in a record's form (form.tsx) and
 * when edited in place (inline.tsx): the people a user field may name, or a
 * list's options as the settings have them.
 */
export function fieldChoices(
  entity: Entity,
  field: Field,
  meta: Metadata | undefined,
  text: (key: string, options?: { defaultValue?: string }) => string,
): { value: string; label: string }[] {
  // A currency is named by its ISO code, which no language translates.
  if (field.key === 'currency')
    return (meta?.settings.options.currency ?? field.options ?? []).map(
      (v) => ({ value: v, label: v }),
    );
  if (field.type === 'boolean')
    return [
      { value: 'true', label: text('yes') },
      { value: 'false', label: text('no') },
    ];
  if (field.relation === 'users')
    return (
      // An approval goes only to someone who may approve it.
      (
        field.key === 'approverId'
          ? approverChoices(meta?.users ?? [], meta?.userId)
          : (meta?.users ?? [])
      )
        .filter(
          (u) =>
            !u.disabled &&
            u.roles.length &&
            // Only sellers own records; an administrator is not offered.
            (field.key !== 'ownerId' ||
              entity === 'approvals' ||
              u.roles.some((r) =>
                ['sales-representative', 'sales-manager'].includes(r),
              )),
        )
        .map((u) => ({ value: u.id, label: u.name }))
    );
  // A company's type keeps its options under its own settings key, apart
  // from the other objects' `type`.
  const key =
    field.key === 'type' && entity === 'companies' ? 'companyType' : field.key;
  return (meta?.settings.options[key] ?? field.options ?? []).map((v) => ({
    value: v,
    label: text(`options.${toText(v)}`, { defaultValue: v }),
  }));
}
