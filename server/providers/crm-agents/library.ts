import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { jsonValue } from '../crm/values.js';
import type { Agents } from '@nocobase/app-plugin-agents/server/tokens';
import {
  isUniqueConstraintViolation,
  type DatabaseManager,
} from '@nocobase/db';
import type { Logger } from '@nocobase/logging';
import { METHOD_SKILLS } from './skill.js';

// @temporary(nocobase-official): an application cannot ship skills into the
// Agents plugin's library, so the CRM's method skills are put there from
// code once, at start. Replace with the plugin's own mechanism when it has
// one.
//
// The CRM's method skills (ai/skills: lead follow-up, opportunity follow-up,
// approval review, task preparation) as skills of the library, where people
// read and edit them on Settings → Agent team → Skills: each is added once,
// from its SKILL.md as shipped (the assistant reads them with its
// `crm_skill` tool, assistant.ts); the marker
// keeps their ids, so a skill an administrator edited, detached or deleted
// stays as they left it. One nobody has changed, every version of it the
// CRM's own (made with no person), is brought up to the SKILL.md shipped with
// the code at each start (`updateShipped`), so an existing deployment gets a
// release's new method. The background runs read the library's current
// version (`readSkill` in crm/ai-model.ts), so an edit there is what they follow.

export const SKILLS_MARKER = 'agents-skills-v1';

type SkillLogger = Pick<Logger, 'warn'>;

// Error messages may include the skill's contents.
function failureCode(error: unknown): string {
  if (
    error &&
    typeof error === 'object' &&
    'code' in error &&
    typeof error.code === 'string'
  )
    return error.code;
  return error instanceof Error ? error.name : typeof error;
}

async function shippedSkill(dir: string, slug: string, logger: SkillLogger) {
  try {
    return await readFile(join(dir, slug, 'SKILL.md'), 'utf8');
  } catch (error) {
    logger.warn(
      { slug, code: failureCode(error) },
      'Could not read shipped CRM skill',
    );
    return null;
  }
}

export async function provisionSkills(
  agents: Agents,
  database: DatabaseManager,
  dir: string,
  logger: SkillLogger,
): Promise<void> {
  const query = database.query();
  const marker = await query
    .selectFrom('crmSettings')
    .select('value')
    .where('id', '=', SKILLS_MARKER)
    .executeTakeFirst();
  // The marker first, as the assistant's: an instance starting beside this
  // one finds it and adds nothing.
  if (!marker)
    try {
      await query
        .insertInto('crmSettings')
        .values({
          id: SKILLS_MARKER,
          value: JSON.stringify({ version: 1, skillIds: {} }),
          updatedAt: new Date(),
        })
        .execute();
    } catch (error) {
      if (!isUniqueConstraintViolation(error))
        logger.warn(
          { code: failureCode(error) },
          'Could not initialize CRM skill marker',
        );
      return;
    }
  // Only the skills never put there: one whose id the marker holds stays as
  // an administrator left it, deleted included, while one that could not be
  // read at an earlier start (a deployment built without the files) is added
  // now.
  const known = marker ? skillIdsOf(marker.value, logger) : {};
  await updateShipped(agents, known, dir, logger);
  const missing = METHOD_SKILLS.filter((slug) => !known[slug]);
  if (!missing.length) return;
  // One a person added under the same name before is taken as it is.
  const library = new Map(
    (await agents.skills.list()).map((skill) => [skill.slug, skill.id]),
  );
  const added: Record<string, string> = {};
  for (const slug of missing) {
    const existing = library.get(slug);
    if (existing) {
      added[slug] = existing;
      continue;
    }
    const content = await shippedSkill(dir, slug, logger);
    if (!content) continue;
    added[slug] = (await agents.skills.create(null, { content })).id;
  }
  if (!Object.keys(added).length) return;
  await query
    .updateTable('crmSettings')
    .set({
      value: JSON.stringify({ version: 1, skillIds: { ...known, ...added } }),
      updatedAt: new Date(),
    })
    .where('id', '=', SKILLS_MARKER)
    .execute();
}

// The skills the marker holds that no person has changed, made the SKILL.md
// shipped now: one deleted, renamed, holding files, or with a version a
// person saved or restored is left as it is. Another instance starting
// beside this one may save first; its 409 is taken as done.
async function updateShipped(
  agents: Agents,
  ids: Record<string, string>,
  dir: string,
  logger: SkillLogger,
): Promise<void> {
  for (const [slug, id] of Object.entries(ids)) {
    const content = await shippedSkill(dir, slug, logger);
    if (!content) continue;
    const skill = await agents.skills.get(id).catch((error: unknown) => {
      const code = failureCode(error);
      if (code !== 'SKILL_NOT_FOUND')
        logger.warn({ slug, code }, 'Could not load CRM skill');
      return null;
    });
    if (
      !skill ||
      skill.slug !== slug ||
      skill.files.length ||
      skill.content === content
    )
      continue;
    const versions = await agents.skills.versions(id);
    if (versions.some((version) => version.createdById !== null)) continue;
    await agents.skills
      .save(id, null, { content, files: [], expectedRevision: skill.version })
      .catch((error: unknown) => {
        const code = failureCode(error);
        if (code !== 'REVISION_CONFLICT')
          logger.warn({ slug, code }, 'Could not update CRM skill');
      });
  }
}

function skillIdsOf(
  value: unknown,
  logger: SkillLogger,
): Record<string, string> {
  const parsed = jsonValue(value);
  if (!parsed || typeof parsed !== 'object') {
    logger.warn('Could not parse CRM skill marker');
    return {};
  }
  const ids = (parsed as { skillIds?: unknown }).skillIds;
  return ids && typeof ids === 'object'
    ? Object.fromEntries(
        Object.entries(ids).filter(
          (entry): entry is [string, string] =>
            typeof entry[1] === 'string' && entry[1] !== '',
        ),
      )
    : {};
}
