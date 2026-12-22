import { useTranslation } from '@nocobase/i18n/client';
import { ArrowLeft } from 'lucide-react';
import type { ReactElement } from 'react';
import { Link } from 'react-router';
import { Button } from '#components/ui/button';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '#components/ui/tooltip';
import { toText } from './api.js';

// The way back to the page above, ahead of an inner page's heading (an
// agent's page, the business guidance under Agents), drawn as a record
// page's is (DetailBack in pages/crm-detail.tsx): an arrow, its name in a
// tooltip. It leads to the parent page itself, not back in the history,
// since an inner page's filters and tabs change the address.
export function PageBack({ to }: { to: string }): ReactElement {
  const { t } = useTranslation();
  const label = toText(t('navigation.back'));
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant='ghost'
            size='icon'
            aria-label={label}
            nativeButton={false}
            // Level with the heading's first line, past its own padding.
            className='-ml-2 shrink-0 text-muted-foreground hover:text-foreground'
            render={<Link to={to} />}
          />
        }
      >
        <ArrowLeft className='size-4' />
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}
