import type { Entity, Field } from './api.js';

// The form and the inline editor differ in when they commit. They must agree
// on which fields search records, which use local options and how to edit time.
export function fieldEditor(entity: Entity, field: Field) {
  if (field.relation && field.relation !== 'users') {
    if (field.type === 'relation')
      return { kind: 'record', target: field.relation } as const;
    if (field.type === 'multi')
      return { kind: 'records', target: field.relation } as const;
  }
  if (entity === 'tasks' && field.key === 'dueAt')
    return { kind: 'taskTime' } as const;
  if (field.type === 'relation' || field.type === 'select')
    return { kind: 'choice' } as const;
  return { kind: field.type } as const;
}

export function inputType(field: Field) {
  return field.type === 'email' || field.type === 'number'
    ? field.type
    : 'text';
}
