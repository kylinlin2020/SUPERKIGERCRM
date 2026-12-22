import { isDeal } from '../verdict-label.js';
import {
  planPartChanges,
  type PlanPart,
} from '../../../../server/providers/crm/plan.js';
import { toText, type CrmRecord } from '../api.js';
import { type AnyVerdict, type Plan } from './types.js';

// Whether the next step is an email to write now (from the card), which
// plans no task.
export function emailsNext(verdict: AnyVerdict): boolean {
  return Boolean(
    stepsNext(verdict) &&
    verdict.nextStep?.type === 'email' &&
    !verdict.nextStep.taskId,
  );
}

// Whether accepting a verdict plans a task: a lead's next contact or
// nurture review, a deal's next step (advancing or keeping at it), its
// resumption when paused, or a visit after it is lost. An email is no task.
export function plansTask(verdict: AnyVerdict): boolean {
  if (emailsNext(verdict)) return false;
  if (isDeal(verdict))
    return Boolean(
      ((verdict.recommendation === 'advance' ||
        verdict.recommendation === 'continue') &&
        verdict.nextStep) ||
      (verdict.recommendation === 'pause' && verdict.resumeInDays) ||
      (verdict.recommendation === 'lose' && verdict.revisitInDays),
    );
  return Boolean(
    (verdict.recommendation === 'follow' && verdict.nextStep) ||
    (verdict.recommendation === 'nurture' && verdict.reviewInDays),
  );
}

// Whether the verdict's next step is the contact to make (a lead followed
// up, a deal advanced or kept at), rather than a task to come back later.
export function stepsNext(verdict: AnyVerdict): boolean {
  return Boolean(
    verdict.nextStep &&
    (verdict.recommendation === 'follow' ||
      verdict.recommendation === 'advance' ||
      verdict.recommendation === 'continue'),
  );
}

// What accepting does to the planned task a step carries on: each part
// of its description added, changed or kept, and which of its fields the
// card changes; nothing at all when the task is ready as it is.
export function carriedChanges(
  existing: CrmRecord,
  verdict: AnyVerdict,
  plan: Partial<Plan>,
  overdue: boolean,
): {
  parts: Partial<Record<PlanPart, 'added' | 'changed' | 'kept'>>;
  edited: boolean;
  fields: (keyof Plan)[];
  none: boolean;
} {
  const description = toText(existing.description);
  // The person's own words over the parts: what they wrote is the change.
  const edited =
    typeof plan.description === 'string' &&
    plan.description.trim() !== description.trim();
  const parts = edited ? {} : planPartChanges(description, verdict);
  // The owner as the person set it, else as the AI gave it.
  const wanted = (key: 'name' | 'ownerId'): string | undefined =>
    key === 'ownerId'
      ? (plan.ownerId ?? verdict.nextStep?.ownerId ?? undefined)
      : plan[key];
  const fields = (['name', 'ownerId', 'dueAt'] as const).filter((key) =>
    key === 'dueAt'
      ? overdue ||
        (plan.dueAt !== undefined &&
          new Date(plan.dueAt).getTime() !==
            new Date(toText(existing.dueAt)).getTime())
      : wanted(key) !== undefined && wanted(key) !== toText(existing[key]),
  );
  return {
    parts,
    edited,
    fields,
    none:
      !edited &&
      !fields.length &&
      Object.values(parts).every((change) => change === 'kept'),
  };
}
