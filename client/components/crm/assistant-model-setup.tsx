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
import { Switch } from '#components/ui/switch';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';
import {
  toText,
  useCrmApi,
  useCrmQuery,
  useCrmText,
  useMetadata,
  useRefresh,
} from './api.js';
import { ErrorNotice, Loading } from './common.js';
import { modelKey, useChatModelChoices } from './agent-chat/ask.js';

// The models the assistant's conversations may answer with, on its page
// (/agents/assistant) for whoever manages the settings
// (server/providers/crm-agents/assistant-models.ts): those picked in a
// multiple-choice dropdown (every chat model of the enabled services
// while none is, those added later too), and the one a new conversation
// starts on (the first offered until one is chosen). Below them, whether
// the pages show its ask box at the bottom (assistant-dock.tsx), for
// everyone, a company setting (assistantDock) saved through the settings
// route; the header's ✨ button stays either way. It was on Settings →
// General until 2026-12-03. Nothing is kept until Save. The fields sit two
// to a row from md up (2026-12-11, as NocoITAM's), one under another below.

interface Setting {
  models: string[];
  defaultModel: string | null;
  offered: string[];
}

// The automatic default's value in the select.
const AUTOMATIC = '';

const same = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((key) => b.includes(key));

export function AssistantModelSetup(): ReactElement {
  const { text } = useCrmText();
  const api = useCrmApi();
  const refresh = useRefresh();
  const query = useCrmQuery<Setting>('aiAgents/assistant/models');
  const { data: meta } = useMetadata();
  const choices = useChatModelChoices();
  const [picked, setPicked] = useState<string[] | null>(null);
  const [start, setStart] = useState<string | null>(null);
  const [dock, setDock] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<unknown>();
  const anchor = useComboboxAnchor();
  const setting = query.data;
  const keys = choices.map(modelKey);
  // A model picked that no service offers any more is let go.
  const savedModels = (setting?.models ?? []).filter((key) =>
    keys.includes(key),
  );
  const models = picked ?? savedModels;
  const savedStart = setting?.defaultModel ?? AUTOMATIC;
  const startable = models.length ? models : keys;
  // A default no longer among those picked goes back to automatic.
  const chosenStart = start ?? savedStart;
  const startKey = startable.includes(chosenStart) ? chosenStart : AUTOMATIC;
  const savedDock = meta?.settings.assistantDock !== false;
  const dockOn = dock ?? savedDock;
  const modelsDirty = Boolean(
    setting && (!same(models, savedModels) || startKey !== savedStart),
  );
  const dockDirty = Boolean(meta && dockOn !== savedDock);
  const dirty = modelsDirty || dockDirty;
  const labelOf = (key: string): string => {
    const choice = choices.find((item) => modelKey(item) === key);
    return choice ? `${choice.serviceTitle} · ${choice.modelLabel}` : key;
  };
  const save = async (): Promise<void> => {
    setSaving(true);
    setError(undefined);
    try {
      // Each part saved only once it differs from what is stored.
      if (modelsDirty)
        await api('aiAgents/assistant/models', 'PUT', {
          // In the services' order, as conversations list them.
          models: keys.filter((key) => models.includes(key)),
          defaultModel: startKey === AUTOMATIC ? null : startKey,
        });
      if (dockDirty)
        await api('systemSettings', 'PUT', { assistantDock: dockOn });
      await refresh();
      setPicked(null);
      setStart(null);
      setDock(null);
      setSaved(true);
    } catch (cause) {
      setError(cause);
    } finally {
      setSaving(false);
    }
  };
  if (!setting)
    return query.error ? <ErrorNotice error={query.error} /> : <Loading />;
  // What automatic starts on now: the first of those offered.
  const automatic = startable[0];
  return (
    <div className='grid gap-5'>
      <ErrorNotice error={error} />
      <div className='grid gap-5 md:grid-cols-2 md:items-start'>
        <Field>
          <FieldLabel>{text('agents.setup.chatModels')}</FieldLabel>
          <Combobox
            multiple
            items={keys}
            value={models}
            itemToStringLabel={(key: string) => labelOf(key)}
            onValueChange={(next: string[]) => {
              setPicked(next);
              setSaved(false);
            }}
          >
            <ComboboxChips ref={anchor}>
              <ComboboxValue>
                {(values: string[]) => (
                  <>
                    {values.map((key) => (
                      <ComboboxChip key={key}>{labelOf(key)}</ComboboxChip>
                    ))}
                    <ComboboxChipsInput
                      aria-label={toText(text('agents.setup.chatModels'))}
                      placeholder={
                        values.length
                          ? undefined
                          : toText(text('agents.setup.allModels'))
                      }
                    />
                  </>
                )}
              </ComboboxValue>
            </ComboboxChips>
            <ComboboxContent anchor={anchor}>
              <ComboboxEmpty>
                {text('agents.setup.noMatchingModels')}
              </ComboboxEmpty>
              <ComboboxList>
                {(key: string) => (
                  <ComboboxItem key={key} value={key}>
                    <span className='truncate'>{labelOf(key)}</span>
                  </ComboboxItem>
                )}
              </ComboboxList>
            </ComboboxContent>
          </Combobox>
          <FieldDescription>
            {text('agents.setup.chatModelsHint')}
          </FieldDescription>
        </Field>
        <Field>
          <FieldLabel>{text('agents.setup.startModel')}</FieldLabel>
          <Select
            value={startKey}
            onValueChange={(next) => {
              if (typeof next !== 'string') return;
              setStart(next);
              setSaved(false);
            }}
          >
            <SelectTrigger
              className='w-full'
              aria-label={toText(text('agents.setup.startModel'))}
            >
              <SelectValue>
                {startKey === AUTOMATIC
                  ? text('agents.setup.startModelAuto', {
                      model: automatic ? labelOf(automatic) : '—',
                    })
                  : labelOf(startKey)}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={AUTOMATIC}>
                {text('agents.setup.startModelAuto', {
                  model: automatic ? labelOf(automatic) : '—',
                })}
              </SelectItem>
              {startable.map((key) => (
                <SelectItem key={key} value={key}>
                  {labelOf(key)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <FieldDescription>
            {text('agents.setup.startModelHint')}
          </FieldDescription>
        </Field>
        <Field>
          <FieldLabel>{text('fields.assistantDock')}</FieldLabel>
          <div className='flex min-h-9 items-center gap-3'>
            <Switch
              checked={dockOn}
              onCheckedChange={(on) => {
                setDock(on);
                setSaved(false);
              }}
              aria-label={toText(text('fields.assistantDock'))}
            />
            <FieldDescription>
              {text('fields.assistantDockHint')}
            </FieldDescription>
          </div>
        </Field>
      </div>
      <div className='flex items-center justify-end gap-3'>
        {saved && !dirty ? (
          <span role='status' className='text-xs text-muted-foreground'>
            {text('settingsSaved')}
          </span>
        ) : null}
        <Button
          size='sm'
          disabled={!dirty || saving}
          onClick={() => void save()}
        >
          {saving ? text('saving') : text('save')}
        </Button>
      </div>
    </div>
  );
}
