import { useState, type ReactElement } from 'react';
import { isDemoReadOnlyError } from '#lib/demo-mode';
import { Button } from '../components/ui/button.js';
import { Textarea } from '../components/ui/textarea.js';
import { CrmFrame, Loading, ErrorNotice } from '../components/crm/common.js';
import { ConfirmDialog } from '../components/crm/confirm-dialog.js';
import { settingsGuidance } from '../../server/providers/crm/guidance.js';
import { LONG_TEXT_LIMIT } from '../../server/providers/crm/limits.js';
import {
  toText,
  useCrmApi,
  useCrmQuery,
  useCrmText,
  useRefresh,
  type CrmSettings,
} from '../components/crm/api.js';

// The business guidance the AI works from (server/providers/crm/guidance.ts),
// under the Agents page (/agents/guidance, crm-agents.tsx): the shipped one, which follows the reminders'
// days and the AI language, until an administrator writes over it. It is a
// setting (`businessGuidance`), saved on its own; writing it back to the
// shipped text, or leaving it blank, returns to the shipped one.
export default function GuidancePage(): ReactElement {
  const settings = useCrmQuery<CrmSettings>('systemSettings');
  const { text } = useCrmText();
  if (settings.isLoading) return <Loading />;
  if (!settings.data)
    return (
      <CrmFrame back='/agents' title={text('guidance')}>
        <ErrorNotice error={settings.error} />
      </CrmFrame>
    );
  return <GuidanceForm settings={settings.data} />;
}

function GuidanceForm({ settings }: { settings: CrmSettings }): ReactElement {
  const { text } = useCrmText();
  const api = useCrmApi();
  const refresh = useRefresh();
  const shipped = settingsGuidance({ ...settings, businessGuidance: '' });
  const [value, setValue] = useState(settings.businessGuidance);
  // What is typed stays in the box as typed (blank included); until then it
  // shows the guidance in force.
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<unknown>();
  // Restoring the default replaces what was written, so it asks first and
  // then saves at once.
  const [restoring, setRestoring] = useState(false);
  const custom = Boolean(value.trim());
  const change = (next: string): void => {
    setValue(next);
    setSaved(false);
  };
  // Why it did not save, if it did not: what the page shows changes only
  // once it has.
  const save = async (businessGuidance = value): Promise<unknown> => {
    setBusy(true);
    setError(undefined);
    try {
      await api('systemSettings', 'PUT', { businessGuidance });
      await refresh();
      setSaved(true);
      return undefined;
    } catch (cause) {
      setError(cause);
      return cause ?? new Error();
    } finally {
      setBusy(false);
    }
  };
  // The written guidance is replaced only once the shipped one is saved; a
  // refusal keeps it in the box and its reason in the dialog. Demo Mode
  // reports its own refusal, so the dialog simply closes.
  const restore = async (): Promise<void> => {
    const failure = await save('');
    if (!failure) {
      setDraft(null);
      setValue('');
    }
    if (!failure || isDemoReadOnlyError(failure)) setRestoring(false);
  };
  // As wide as the Agents page's other pages (a narrower centred column
  // until 2026-12-02), the arrow ahead of the heading leading back to Agents
  // (the template's page header until then, which has no way back).
  return (
    <CrmFrame
      back='/agents'
      title={text('guidance')}
      description={text('guidanceHint')}
    >
      {restoring ? null : <ErrorNotice error={error} />}
      {saved && (
        <p role='status' className='rounded-lg bg-primary/10 p-3 text-sm'>
          {text('settingsSaved')}
        </p>
      )}
      <div className='space-y-3'>
        <Textarea
          aria-label={toText(text('guidance'))}
          value={draft ?? (custom ? value : shipped)}
          onChange={(event) => {
            const next = event.target.value;
            setDraft(next);
            change(next === shipped || !next.trim() ? '' : next);
          }}
          maxLength={LONG_TEXT_LIMIT}
          // Grows with the text up to most of the screen, then scrolls.
          className='max-h-[70vh] min-h-96 overflow-y-auto bg-card font-mono text-xs leading-relaxed md:text-xs'
        />
        <div className='flex flex-wrap items-center justify-between gap-2'>
          <p className='text-xs text-muted-foreground'>
            {text(custom ? 'guidanceCustom' : 'guidanceShipped')}
          </p>
          {/* Restore the default, then Save, under the text it keeps (Save
              in the heading until 2026-12-02). */}
          <div className='flex items-center gap-2'>
            <Button
              variant='outline'
              disabled={busy || (!custom && draft === null)}
              onClick={() => {
                // An earlier failed save is not this restore's reason.
                setError(undefined);
                setRestoring(true);
              }}
            >
              {text('guidanceRestore')}
            </Button>
            <Button disabled={busy} onClick={() => void save()}>
              {busy ? text('saving') : text('save')}
            </Button>
          </div>
        </div>
      </div>
      {restoring && (
        <ConfirmDialog
          title={text('guidanceRestoreTitle')}
          description={text('guidanceRestoreHint')}
          confirmLabel={text('guidanceRestore')}
          busy={busy}
          error={error}
          onCancel={() => {
            setError(undefined);
            setRestoring(false);
          }}
          onConfirm={() => void restore()}
        />
      )}
    </CrmFrame>
  );
}
