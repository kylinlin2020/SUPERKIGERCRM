import { copyText } from '@nocobase/app-client';
import { useState, type ReactElement, type ReactNode } from 'react';
import { Copy, Mail } from 'lucide-react';
import { Button } from '#components/ui/button';
import { useCrmText } from '../api.js';
// The email the next step proposes, to copy into the mail client: the CRM
// never sends it.
export function EmailDraft({
  draft,
  heading,
}: {
  draft: { subject: string; body: string };
  heading?: ReactNode;
}): ReactElement {
  const { text } = useCrmText();
  const [copied, setCopied] = useState(false);
  return (
    <div className='grid gap-1.5 rounded-lg border border-border bg-background/60 p-3'>
      <div className='flex items-start justify-between gap-2'>
        {heading ?? <span />}
        <Button
          size='xs'
          variant='ghost'
          className='-my-1 shrink-0'
          onClick={() => {
            void copyText(`${draft.subject}\n\n${draft.body}`).then(
              (copied) => {
                if (copied) setCopied(true);
              },
            );
          }}
        >
          <Copy />
          {text(copied ? 'evaluation.copied' : 'evaluation.copy')}
        </Button>
      </div>
      <p className='font-medium'>{draft.subject}</p>
      <p className='break-words whitespace-pre-wrap'>{draft.body}</p>
    </div>
  );
}

// An email box's heading, as the field updates' box is headed: the email
// to send, and when.
export function EmailHeading({ when }: { when?: string }): ReactElement {
  const { text } = useCrmText();
  return (
    <div className='flex items-center gap-1.5 font-medium'>
      <Mail className='size-4 text-muted-foreground' />
      {text('evaluation.emailToSend')}
      {when ? (
        <span className='font-normal text-muted-foreground'>· {when}</span>
      ) : null}
    </div>
  );
}
