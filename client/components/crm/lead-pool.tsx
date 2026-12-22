import { useToaster } from '@nocobase/app-client';
import { HandHelping, Waves } from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { Button } from '#components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '#components/ui/dialog';
import { Textarea } from '#components/ui/textarea';
import { errorCode, toText, useCrmApi, useCrmText, useRefresh } from './api.js';
import { ErrorNotice } from './common.js';

// The lead pool on the pages (server/providers/crm/lead-pool.ts): the leads
// nobody owns, which anyone who sells may claim, and which an owner gives
// back with a reason.

// "This lead is in the pool" beside the Claim button, as a quiet line of
// muted text with the pool's icon (the overview card's), the button's
// height rather than a filled tag. Where an owner's name
// would be, the pages say "Unassigned" instead (`pool.unassigned`).
export function PoolTag(): ReactElement {
  const { text } = useCrmText();
  return (
    <span className='inline-flex h-7 items-center gap-1.5 px-1 text-sm text-muted-foreground'>
      <Waves className='size-4' aria-hidden />
      {text('pool.tag')}
    </span>
  );
}

// Claiming the lead: it becomes the reader's. Someone who claimed it a
// moment before wins, and the reader is told so.
export function ClaimButton({
  leadId,
  size = 'sm',
  variant = 'outline',
}: {
  leadId: string;
  size?: 'xs' | 'sm';
  variant?: 'outline' | 'contrast';
}): ReactElement {
  const { text } = useCrmText();
  const api = useCrmApi();
  const refresh = useRefresh();
  const toaster = useToaster();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      size={size}
      variant={variant}
      disabled={busy}
      onClick={(event) => {
        // A row's button, whose row opens the lead.
        event.stopPropagation();
        setBusy(true);
        api(`leads/${leadId}/claim`, 'POST', {})
          .then(async () => {
            toaster.show({ type: 'success', title: text('pool.claimed') });
            await refresh();
          })
          .catch(async (error: unknown) => {
            const { code } = errorCode(error);
            toaster.show({
              type: 'error',
              title: text(`errors.${code}`, {
                defaultValue: text('errors.serverError'),
              }),
            });
            await refresh();
          })
          .finally(() => setBusy(false));
      }}
    >
      <HandHelping />
      {text('pool.claim')}
    </Button>
  );
}

// Giving the lead back to the pool, saying why: the reason stays on its
// timeline for whoever claims it next.
export function ReleaseDialog({
  leadId,
  name,
  onClose,
}: {
  leadId: string;
  name: string;
  onClose: (released: boolean) => void;
}): ReactElement {
  const { text } = useCrmText();
  const api = useCrmApi();
  const refresh = useRefresh();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose(false);
      }}
    >
      <DialogContent showCloseButton={false} className='sm:max-w-sm'>
        <DialogHeader>
          <DialogTitle>{text('pool.releaseTitle')}</DialogTitle>
          <DialogDescription>
            {text('pool.releaseDescription', { name })}
          </DialogDescription>
        </DialogHeader>
        <label className='grid gap-1.5 text-sm'>
          {text('pool.reason')}
          <Textarea
            rows={3}
            maxLength={500}
            value={reason}
            placeholder={toText(text('pool.reasonPlaceholder'))}
            onChange={(e) => setReason(e.target.value)}
          />
        </label>
        <ErrorNotice error={error} />
        <DialogFooter>
          <Button
            variant='outline'
            disabled={busy}
            onClick={() => onClose(false)}
          >
            {text('cancel')}
          </Button>
          <Button
            disabled={busy || !reason.trim()}
            onClick={() => {
              setBusy(true);
              setError(undefined);
              api(`leads/${leadId}/release`, 'POST', { reason: reason.trim() })
                .then(async () => {
                  await refresh();
                  onClose(true);
                })
                .catch(setError)
                .finally(() => setBusy(false));
            }}
          >
            {busy ? text('saving') : text('pool.release')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
