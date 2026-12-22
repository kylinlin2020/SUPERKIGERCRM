import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';
import { Link } from 'react-router';

import { NocoCrmLogo, NocoCrmMark } from '#components/brand-logo';

export interface AppBrandProps {
  readonly compact?: boolean;
  /** A size smaller on a phone (below `sm`), as the header draws it there; NocoITAM's header matches. */
  readonly small?: boolean;
}

// Application change to the template's brand: the official NocoBase lockup
// with the application's name, "Noco" heavy and "CRM" light
// (components/brand-logo.tsx), in place of the template's logo image beside
// its name in the heading font; collapsed, the mark alone. Both fill with the
// text colour, so one drawing serves light and dark. The lockup keeps its
// height and draws smaller where it has less width than it needs, as in a
// phone's header beside the Demo Mode entry in a long language.
export function AppBrand(inputProps: AppBrandProps): ReactElement {
  const { t } = useTranslation();
  const { compact = false, small = false } = inputProps;

  return (
    <Link
      aria-label={t('navigation.brandHome', { defaultValue: 'KigerCRM home' })}
      className='flex min-w-0 items-center text-foreground'
      to='/'
    >
      {compact ? (
        <NocoCrmMark aria-hidden='true' className='size-6' />
      ) : (
        <NocoCrmLogo
          aria-hidden='true'
          className={`${small ? 'h-4 sm:h-5' : 'h-5'} w-auto max-w-full min-w-0`}
        />
      )}
    </Link>
  );
}
