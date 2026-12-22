import type { ReactElement, ReactNode } from 'react';
import { Link } from 'react-router';
import { FileText, Sparkles } from 'lucide-react';
import { Button } from '#components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '#components/ui/dialog';
import { Spinner } from '#components/ui/spinner';
import { Textarea } from '#components/ui/textarea';
import { ErrorNotice } from './common.js';
import { LengthHint } from './length-hint.js';
import { fieldLabelKey, useCrmText, type Entity } from './api.js';
import { LONG_TEXT_LIMIT } from '../../../server/providers/crm/limits.js';

// What the AI's "new record" dialogs share (lead-capture.tsx,
// opportunity-capture.tsx, company-capture.tsx): the dialog with its title
// and the switch to the form, the step where the text is pasted, the side
// panel with the text and the conversation that adjusts the values, and the
// banner atop the filled form.

export interface Turn {
  id: string;
  from: 'user' | 'ai';
  text: string;
}

// The conversation that adjusts the captured values, on the capture's side
// panel (bg-muted/30): the user's words in a bubble on the right, the AI's
// reply on the left behind its mark.
export function AdjustTurns({ turns }: { turns: Turn[] }): ReactElement {
  return (
    <>
      {turns.map((turn) =>
        turn.from === 'user' ? (
          <p
            key={turn.id}
            className='ml-auto max-w-[90%] rounded-lg bg-muted px-3 py-1.5 text-sm whitespace-pre-wrap'
          >
            {turn.text}
          </p>
        ) : (
          <p
            key={turn.id}
            className='flex max-w-[90%] gap-1.5 text-sm text-muted-foreground'
          >
            {/* As tall as one line of the text, so the mark sits on its
                first line whatever the theme's line height. */}
            <span className='flex h-[1lh] shrink-0 items-center'>
              <Sparkles className='size-3.5 text-primary' />
            </span>
            <span className='whitespace-pre-wrap'>{turn.text}</span>
          </p>
        ),
      )}
    </>
  );
}

// The two ways to enter a new record, beside the title of both the AI dialog
// and the record form, so either can switch to the other.
export function CaptureTabs({
  current,
  disabled,
  onSwitch,
}: {
  current: 'ai' | 'form';
  disabled?: boolean;
  onSwitch: () => void;
}): ReactElement {
  const { text } = useCrmText();
  return (
    <div role='tablist' className='flex w-fit gap-1 rounded-lg bg-muted p-1'>
      {(['ai', 'form'] as const).map((tab) => (
        <Button
          key={tab}
          type='button'
          role='tab'
          aria-selected={tab === current}
          size='sm'
          variant={tab === current ? 'secondary' : 'ghost'}
          // The AI tab reads in the AI colour whether or not it is current.
          className={`${tab === current ? 'bg-background shadow-sm' : ''} ${
            tab === 'ai' ? 'text-primary hover:text-primary' : ''
          }`}
          disabled={tab !== current && disabled}
          onClick={() => {
            if (tab !== current) onSwitch();
          }}
        >
          {tab === 'ai' && <Sparkles />}
          {text(tab === 'ai' ? 'leadCapture.aiTab' : 'leadCapture.formTab')}
        </Button>
      ))}
    </div>
  );
}

// The dialog itself: "New <record>" with the switch to the form beside it.
// It stays open while the AI works; `width` is the content's width class,
// narrow for the first step and wide for the review.
export function CaptureDialogShell({
  entity,
  busy,
  width,
  onClose,
  onForm,
  children,
}: {
  entity: Entity;
  busy: boolean;
  width: string;
  onClose: () => void;
  onForm: () => void;
  children: ReactNode;
}): ReactElement {
  const { text } = useCrmText();
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <DialogContent
        showCloseButton={false}
        className={`max-h-[90svh] overflow-y-auto ${width}`}
      >
        <DialogHeader>
          <div className='flex flex-wrap items-center gap-x-4 gap-y-2'>
            <DialogTitle>
              {text('newRecord', { entity: text(`entity.${entity}`) })}
            </DialogTitle>
            <CaptureTabs current='ai' disabled={busy} onSwitch={onForm} />
          </div>
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
}

// The first step: the text pasted, and organising it.
export function CapturePasteStep({
  value,
  onChange,
  placeholder,
  busy,
  error,
  onOrganise,
  onCancel,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  busy: boolean;
  error: unknown;
  onOrganise: () => void;
  onCancel: () => void;
}): ReactElement {
  const { text, language } = useCrmText();
  return (
    <div className='grid gap-4'>
      <ErrorNotice error={error} />
      <div>
        <Textarea
          autoFocus
          value={value}
          // Sized to its content by the primitive: room for a paste to
          // start with, scrolling once it passes half the screen.
          className='max-h-[50svh] min-h-48'
          maxLength={LONG_TEXT_LIMIT}
          disabled={busy}
          placeholder={placeholder}
          aria-label={text('leadCapture.input')}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              onOrganise();
            }
          }}
        />
        <LengthHint length={value.length} language={language} />
      </div>
      <DialogFooter>
        <Button variant='outline' disabled={busy} onClick={onCancel}>
          {text('cancel')}
        </Button>
        <Button
          className='bg-primary text-primary-foreground hover:bg-primary/90'
          disabled={busy || !value.trim()}
          onClick={onOrganise}
        >
          {busy ? <Spinner /> : <Sparkles />}
          {text(busy ? 'leadCapture.organising' : 'leadCapture.organise')}
        </Button>
      </DialogFooter>
    </div>
  );
}

// The side panel of the review: the text beside the values, so each can be
// checked against it, organised again once changed; below it the
// conversation that adjusts the values. It stays in view while the form
// scrolls.
export function CaptureAdjustSidebar({
  className = '',
  busy,
  pasted,
  onDraft,
  changedText,
  reorganiseHint,
  reorganising,
  organiseError,
  onOrganise,
  turns,
  instruction,
  onInstruction,
  adjusting,
  adjustError,
  onAdjust,
}: {
  className?: string;
  busy: boolean;
  pasted: string;
  onDraft: (value: string) => void;
  // The text differs from what the values were organised from.
  changedText: boolean;
  reorganiseHint: string;
  reorganising: boolean;
  organiseError?: unknown;
  onOrganise: () => void;
  turns: Turn[];
  instruction: string;
  onInstruction: (value: string) => void;
  adjusting: boolean;
  adjustError?: unknown;
  onAdjust: () => void;
}): ReactElement {
  const { text } = useCrmText();
  return (
    <aside
      className={`grid content-start gap-3 rounded-lg border bg-muted/30 p-3 ${className}`}
    >
      <div className='grid gap-1.5'>
        <h3 className='flex items-center gap-1.5 text-sm font-medium'>
          <FileText className='size-4 text-muted-foreground' />
          {text('leadCapture.original')}
        </h3>
        <Textarea
          value={pasted}
          disabled={busy}
          maxLength={LONG_TEXT_LIMIT}
          className='max-h-[32svh] min-h-24 bg-background'
          aria-label={text('leadCapture.original')}
          onChange={(e) => onDraft(e.target.value)}
        />
        <ErrorNotice error={organiseError} />
        {changedText && (
          <div className='flex items-center justify-between gap-2'>
            <span className='text-xs text-muted-foreground'>
              {text(reorganiseHint)}
            </span>
            <Button
              size='sm'
              variant='outline'
              className='shrink-0 text-primary hover:text-primary'
              disabled={busy}
              onClick={onOrganise}
            >
              {reorganising ? <Spinner /> : <Sparkles />}
              {text('leadCapture.reorganise')}
            </Button>
          </div>
        )}
      </div>
      <div className='grid gap-2 pt-3'>
        <h3 className='flex items-center gap-1.5 text-sm font-medium'>
          <Sparkles className='size-4 text-primary' />
          {text('leadCapture.adjustTitle')}
        </h3>
        <AdjustTurns turns={turns} />
        <ErrorNotice error={adjustError} />
        <Textarea
          value={instruction}
          disabled={busy}
          maxLength={1000}
          className='min-h-16 bg-background'
          placeholder={text('leadCapture.adjustPlaceholder')}
          aria-label={text('leadCapture.adjust')}
          onChange={(e) => onInstruction(e.target.value)}
          onKeyDown={(e) => {
            // Enter sends, Shift+Enter starts a new line.
            if (
              e.key === 'Enter' &&
              !e.shiftKey &&
              !e.nativeEvent.isComposing
            ) {
              e.preventDefault();
              onAdjust();
            }
          }}
        />
        <Button
          size='sm'
          className='justify-self-end bg-primary text-primary-foreground hover:bg-primary/90'
          disabled={busy || !instruction.trim()}
          onClick={onAdjust}
        >
          {adjusting ? <Spinner /> : <Sparkles />}
          {text(adjusting ? 'leadCapture.adjusting' : 'leadCapture.adjust')}
        </Button>
      </div>
    </aside>
  );
}

// The banner atop the filled form: where the values came from (`filled`,
// a text key), which required fields are still empty, then what the CRM may
// already hold (`children`).
export function CaptureFilledNotice({
  entity,
  filled,
  unfilled,
  children,
}: {
  entity: Entity;
  filled: string;
  unfilled: readonly string[];
  children?: ReactNode;
}): ReactElement {
  const { text, language } = useCrmText();
  return (
    <div className='grid gap-1 rounded-lg bg-primary/10 p-3 text-sm'>
      <p className='flex gap-2'>
        <Sparkles className='mt-0.5 size-4 shrink-0 text-primary' />
        <span>
          {text(filled)}
          {/* The fields still required follow on the same line. */}
          {unfilled.length > 0 && (
            <>
              {/* Chinese sentences run on without a space. */}
              {language.startsWith('zh') ? '' : ' '}
              <span className='font-medium text-warning'>
                {text('leadCapture.fillRequired', {
                  fields: unfilled
                    .map((key) => text(fieldLabelKey(entity, key)))
                    .join(language.startsWith('zh') ? '、' : ', '),
                })}
              </span>
            </>
          )}
        </span>
      </p>
      {children}
    </div>
  );
}

// The records the CRM may already hold, linked to open in a new tab, after
// the words that introduce them (`label`, a text key); `extra` follows each.
export function DuplicateLinks<T extends { id: string; name: string }>({
  label,
  items,
  href,
  name = (item) => item.name,
  extra,
}: {
  label: string;
  items: readonly T[];
  href: (item: T) => string;
  name?: (item: T) => string;
  extra?: (item: T) => ReactNode;
}): ReactElement | null {
  const { text, language } = useCrmText();
  if (!items.length) return null;
  return (
    <p className='text-warning'>
      {text(label)}{' '}
      {items.map((item, index) => (
        <span key={href(item)}>
          {index > 0 && (language.startsWith('zh') ? '、' : ', ')}
          <Link
            to={href(item)}
            target='_blank'
            className='underline underline-offset-2'
          >
            {name(item)}
          </Link>
          {extra?.(item)}
        </span>
      ))}
    </p>
  );
}
