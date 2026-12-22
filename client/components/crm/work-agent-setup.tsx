import { useState, type ReactElement } from 'react';
import { Button } from '#components/ui/button';
import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
  ComboboxValue,
  useComboboxAnchor,
} from '#components/ui/combobox';
import { Field, FieldDescription, FieldLabel } from '#components/ui/field';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';
import { Textarea } from '#components/ui/textarea';
import {
  toText,
  useCrmApi,
  useCrmQuery,
  useCrmText,
  useRefresh,
} from './api.js';
import { ErrorNotice, Loading } from './common.js';
import { modelKey, useChatModelChoices } from './agent-chat/ask.js';

// How a work agent is set up (server/providers/crm-agents/work-agents.ts),
// at the top of the Settings card on its page for whoever manages the
// settings (a dialog until 2026-12-02): the model its work asks (the default, DeepSeek's fast one,
// until one is chosen), the skills of the library its runs follow (its
// method skill, the one the CRM ships, until others are chosen in a
// multiple-choice dropdown; none leaves the instructions alone) and the instructions every run opens with
// (the shipped ones until written over). Restore the default goes back to
// the shipped skills or instructions; nothing is kept until Save.

type ModelRef = { modelService: string; model: string };
interface Setup {
  model: ModelRef | null;
  effectiveModel: ModelRef | null;
  instructions: string;
  defaultInstructions: string;
  custom: boolean;
  skills: string[];
  defaultSkills: string[];
  library: { id: string; name: string; description: string }[];
}

// The default model's value in the select.
const DEFAULT = '';

const same = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((id) => b.includes(id));

export function WorkAgentSetup({
  agent,
  onOpenSkill,
}: {
  agent: string;
  // Opens a skill in its drawer, for whoever may read the library.
  onOpenSkill?: (skillId: string) => void;
}): ReactElement {
  const { text } = useCrmText();
  const api = useCrmApi();
  const refresh = useRefresh();
  const query = useCrmQuery<Setup>(`aiAgents/${agent}/setup`);
  const models = useChatModelChoices();
  const [model, setModel] = useState<string | null>(null);
  const [skills, setSkills] = useState<string[] | null>(null);
  const [instructions, setInstructions] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<unknown>();
  const setup = query.data;
  const savedModel = setup?.model ? modelKey(setup.model) : DEFAULT;
  const chosen = model ?? savedModel;
  const checked = skills ?? setup?.skills ?? [];
  const written = instructions ?? setup?.instructions ?? '';
  const dirty = Boolean(
    setup &&
    (chosen !== savedModel ||
      !same(checked, setup.skills) ||
      written !== setup.instructions),
  );
  const edit = (): void => setSaved(false);
  const ownInstructions = Boolean(
    setup && written.trim() !== setup.defaultInstructions.trim(),
  );
  // The chosen skills' field, which the dropdown opens under.
  const anchor = useComboboxAnchor();
  const nameOf = (id: string): string =>
    setup?.library.find((skill) => skill.id === id)?.name ?? id;
  const save = async (): Promise<void> => {
    if (!setup) return;
    setSaving(true);
    setError(undefined);
    try {
      const picked = models.find((choice) => modelKey(choice) === chosen);
      await api(`aiAgents/${agent}/setup`, 'PUT', {
        model: picked
          ? { modelService: picked.modelService, model: picked.model }
          : null,
        // In the library's order.
        skills: setup.library
          .map((skill) => skill.id)
          .filter((id) => checked.includes(id)),
        instructions:
          written.trim() === setup.defaultInstructions.trim() ? null : written,
      });
      await refresh();
      setModel(null);
      setSkills(null);
      setInstructions(null);
      setSaved(true);
    } catch (cause) {
      setError(cause);
    } finally {
      setSaving(false);
    }
  };
  const effective = setup?.effectiveModel
    ? models.find(
        (choice) => modelKey(choice) === modelKey(setup.effectiveModel!),
      )
    : undefined;
  // Save keeps the model, skills and instructions; the triggers under them
  // switch at once.
  const saveRow = (
    <div className='flex items-center justify-end gap-3'>
      {saved && !dirty ? (
        <span role='status' className='text-xs text-muted-foreground'>
          {text('settingsSaved')}
        </span>
      ) : null}
      <Button size='sm' disabled={!dirty || saving} onClick={() => void save()}>
        {saving ? text('saving') : text('save')}
      </Button>
    </div>
  );
  if (!setup)
    return query.error ? <ErrorNotice error={query.error} /> : <Loading />;
  return (
    <div className='grid gap-5'>
      <ErrorNotice error={error} />
      <Field>
        <FieldLabel>{text('agents.setup.model')}</FieldLabel>
        <Select
          value={chosen}
          onValueChange={(next) => {
            if (typeof next !== 'string') return;
            setModel(next);
            edit();
          }}
        >
          <SelectTrigger aria-label={toText(text('agents.setup.model'))}>
            <SelectValue>
              {chosen === DEFAULT
                ? text('agents.setup.defaultModel', {
                    model: effective
                      ? `${effective.serviceTitle} · ${effective.modelLabel}`
                      : '—',
                  })
                : (() => {
                    const picked = models.find(
                      (choice) => modelKey(choice) === chosen,
                    );
                    return picked
                      ? `${picked.serviceTitle} · ${picked.modelLabel}`
                      : chosen;
                  })()}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={DEFAULT}>
              {text('agents.setup.defaultModel', {
                model:
                  effective && !setup.model
                    ? `${effective.serviceTitle} · ${effective.modelLabel}`
                    : '—',
              })}
            </SelectItem>
            {models.map((choice) => (
              <SelectItem key={modelKey(choice)} value={modelKey(choice)}>
                {choice.serviceTitle} · {choice.modelLabel}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      <Field>
        <div className='flex items-center justify-between gap-2'>
          <FieldLabel>{text('agents.setup.skills')}</FieldLabel>
          <Button
            variant='ghost'
            size='xs'
            disabled={same(checked, setup.defaultSkills)}
            onClick={() => {
              setSkills(setup.defaultSkills);
              edit();
            }}
          >
            {text('agents.setup.restore')}
          </Button>
        </div>
        {setup.library.length ? (
          <Combobox
            multiple
            items={setup.library.map((skill) => skill.id)}
            value={checked}
            itemToStringLabel={(id: string) => nameOf(id)}
            onValueChange={(next: string[]) => {
              setSkills(next);
              edit();
            }}
          >
            <ComboboxChips ref={anchor}>
              <ComboboxValue>
                {(values: string[]) => (
                  <>
                    {values.map((id) => (
                      <ComboboxChip key={id}>
                        {/* Its name opens it in the drawer for a
                                      reader of the library. */}
                        {onOpenSkill ? (
                          <button
                            type='button'
                            className='font-mono underline-offset-4 hover:underline'
                            onPointerDown={(event) => event.stopPropagation()}
                            onMouseDown={(event) => event.stopPropagation()}
                            onClick={(event) => {
                              event.stopPropagation();
                              onOpenSkill(id);
                            }}
                          >
                            {nameOf(id)}
                          </button>
                        ) : (
                          <span className='font-mono'>{nameOf(id)}</span>
                        )}
                      </ComboboxChip>
                    ))}
                    <ComboboxChipsInput
                      aria-label={toText(text('agents.setup.skills'))}
                      placeholder={
                        values.length
                          ? undefined
                          : toText(text('agents.setup.chooseSkills'))
                      }
                    />
                  </>
                )}
              </ComboboxValue>
            </ComboboxChips>
            <ComboboxContent anchor={anchor}>
              <ComboboxEmpty>
                {text('agents.setup.noMatchingSkills')}
              </ComboboxEmpty>
              <ComboboxList>
                {(id: string) => (
                  <ComboboxItem key={id} value={id}>
                    <span className='truncate font-mono'>{nameOf(id)}</span>
                    {setup.defaultSkills.includes(id) ? (
                      <span className='shrink-0 rounded bg-muted px-1.5 text-xs text-muted-foreground'>
                        {text('agents.setup.isDefault')}
                      </span>
                    ) : null}
                  </ComboboxItem>
                )}
              </ComboboxList>
            </ComboboxContent>
          </Combobox>
        ) : (
          <p className='text-sm text-muted-foreground'>
            {text('agents.setup.noSkills')}
          </p>
        )}
        <FieldDescription>{text('agents.setup.skillsHint')}</FieldDescription>
      </Field>
      {/* The instructions, the shipped ones or written over. */}
      <Field>
        <div className='flex items-center justify-between gap-2'>
          {/* No tag once written over (since 2026-12-03): Restore the
              default, enabled only then, says enough. */}
          <FieldLabel>{text('agents.setup.instructions')}</FieldLabel>
          <Button
            variant='ghost'
            size='xs'
            disabled={!ownInstructions}
            onClick={() => {
              setInstructions(setup.defaultInstructions);
              edit();
            }}
          >
            {text('agents.setup.restore')}
          </Button>
        </div>
        <Textarea
          aria-label={toText(text('agents.setup.instructions'))}
          value={written}
          onChange={(event) => {
            setInstructions(event.target.value);
            edit();
          }}
          className='max-h-[60svh] min-h-64 font-mono text-xs'
        />
      </Field>
      {saveRow}
    </div>
  );
}
