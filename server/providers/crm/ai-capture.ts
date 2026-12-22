import { loggingToken } from '@nocobase/app-server/logging';
import type { ServiceResolver } from '@nocobase/service-provider';
import type { ZodType } from 'zod';
import { modelFailure, openSession, readWorkSkills } from './ai-model.js';
import { settingsGuidance } from './guidance.js';
import { captureOn } from './agents.js';
import { LONG_TEXT_LIMIT, TEXT_LIMIT } from './limits.js';
import { CrmError, type CrmSettings, object, toText } from './schema.js';
import type { CrmService } from './service.js';

export function captureInput(body: unknown) {
  const input = object(body);
  const pasted = toText(input.text ?? '').trim();
  if (!pasted) throw new CrmError('required', 400, 'text');
  if (pasted.length > LONG_TEXT_LIMIT)
    throw new CrmError('invalidInput', 400, 'text');
  // An adjustment: the user's instruction and the leads as they stand.
  const instruction = toText(input.instruction ?? '').trim();
  if (instruction.length > TEXT_LIMIT * 4)
    throw new CrmError('invalidInput', 400, 'instruction');

  return { input, pasted, instruction, adjusting: Boolean(instruction) };
}

export async function requireCapture(
  service: CrmService,
  entity: 'leads' | 'opportunities',
) {
  if (!(await service.assistantEnabled()))
    throw new CrmError('assistantUnavailable', 409);
  if (!(await captureOn(service, entity)))
    throw new CrmError('captureOff', 409);
}

export async function askCapture<T>(
  container: ServiceResolver,
  settings: CrmSettings,
  timeZone: string,
  subject: 'lead' | 'opportunity',
  shape: ZodType<T>,
  prompt: string,
): Promise<T> {
  const session = await openSession(container, {
    timeZone,
    guidance: settingsGuidance(settings),
    work: 'capture',
    method: await readWorkSkills(container, 'capture'),
  });
  if (!session) throw new CrmError('assistantUnavailable', 409);
  let answer: T | null;
  try {
    answer = await session.askJson(prompt, shape, AbortSignal.timeout(120_000));
  } catch (error) {
    throw modelFailure(error, 'captureFailed');
  }
  if (!answer) {
    container
      .resolve(loggingToken)
      .getLogger(`crm-${subject}-capture`)
      .warn(
        `${subject} capture returned no usable ${subject === 'lead' ? 'leads' : 'opportunity'}`,
      );
    throw new CrmError('captureFailed', 502);
  }
  return answer;
}
