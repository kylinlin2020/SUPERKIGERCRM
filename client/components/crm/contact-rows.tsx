import { Choice } from './choice.js';
import { RecordPicker } from './record-picker.js';
import { toText } from './api.js';
import { type ReactElement } from 'react';
import { StatusBadge } from '#components/status-badge';
import { Plus, Trash2 } from 'lucide-react';
import { Button } from '#components/ui/button';
import { useCrmText, rows, type Data } from './api.js';

// A person to create as the company's contact with the opportunity: what
// the text gave, marked new, in place of the picker.
function NewContact({
  person,
  company,
}: {
  person: Data;
  company: boolean;
}): ReactElement {
  const { text } = useCrmText();
  const details = [person.jobTitle, person.phone, person.email]
    .map((v) => toText(v ?? ''))
    .filter(Boolean)
    .join(' · ');
  return (
    <div
      className='flex min-w-0 items-center gap-2 px-1 text-sm'
      title={text(
        company
          ? 'dealCapture.newContactHint'
          : 'dealCapture.newContactNeedsCompany',
      )}
    >
      <StatusBadge tone={company ? 'ai' : 'warning'} className='shrink-0'>
        {text('dealCapture.newContact')}
      </StatusBadge>
      <span className='shrink-0 font-medium'>{toText(person.name)}</span>
      {details && (
        <span className='truncate text-muted-foreground'>{details}</span>
      )}
    </div>
  );
}

export function ContactRows({
  value,
  companyId,
  titles,
  onChange,
}: {
  value: unknown;
  companyId: unknown;
  titles?: Record<string, string>;
  onChange: (items: Data[]) => void;
}): ReactElement {
  const { text } = useCrmText();
  return (
    <div className='space-y-2'>
      {/* One list, a row per contact: who, their role, remove. */}
      {rows(value).length > 0 && (
        <div className='divide-y rounded-lg border'>
          {rows(value).map((contact, index) => (
            <div
              className='grid grid-cols-[minmax(0,1fr)_minmax(0,10rem)_auto] items-center gap-2 p-2'
              key={
                toText(contact.contactId) ||
                `${contact.person ? 'new' : 'unselected'}-${index.toString()}`
              }
            >
              {/* A person the AI capture found who is not yet the
                      company's contact (opportunity-capture.tsx): created
                      with the opportunity, in the list it is linked from. */}
              {contact.person ? (
                <NewContact
                  person={contact.person as Data}
                  company={Boolean(companyId)}
                />
              ) : (
                <RecordPicker
                  entity='contacts'
                  bare
                  label={text('entities.contacts')}
                  value={toText(contact.contactId ?? '')}
                  exclude={rows(value)
                    .filter((_, i) => i !== index)
                    .map((c) => toText(c.contactId ?? ''))
                    .filter(Boolean)}
                  titles={titles}
                  filter={
                    companyId ? { companyId: toText(companyId) } : undefined
                  }
                  onChange={(v) =>
                    onChange(
                      rows(value).map((c, i) =>
                        i === index ? { ...c, contactId: v } : c,
                      ),
                    )
                  }
                />
              )}
              <Choice
                label={text('fields.role')}
                value={toText(contact.role ?? 'other')}
                choices={[
                  'decisionMaker',
                  'champion',
                  'evaluator',
                  'influencer',
                  'user',
                  'blocker',
                  'other',
                ].map((v) => ({
                  value: v,
                  label: text(`options.${toText(v)}`),
                }))}
                onChange={(v) =>
                  onChange(
                    rows(value).map((c, i) =>
                      i === index ? { ...c, role: v } : c,
                    ),
                  )
                }
              />
              <Button
                type='button'
                variant='ghost'
                size='icon'
                className='text-muted-foreground hover:text-destructive'
                aria-label={text('remove')}
                title={text('remove')}
                onClick={() =>
                  onChange(rows(value).filter((_, i) => i !== index))
                }
              >
                <Trash2 />
              </Button>
            </div>
          ))}
        </div>
      )}
      <Button
        type='button'
        variant='outline'
        disabled={!companyId}
        onClick={() =>
          onChange([
            ...rows(value),
            { contactId: '', role: 'other', primary: false },
          ])
        }
      >
        <Plus />
        {text('addContact')}
      </Button>
    </div>
  );
}
