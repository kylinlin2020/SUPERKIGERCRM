import { PushPreferences } from '@nocobase/app-plugin-notification-web-push/client';
import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { Card, CardContent } from '#components/ui/card';

/**
 * Browser push for this device: the web push plugin's preferences
 * (subscribe, pause, resume, test, remove). It is a personal setting because
 * a subscription belongs to this person in this browser; nothing beyond the
 * browser's own permission applies.
 */
export default function PushPreferencesPage(): ReactElement {
  const { t } = useTranslation();
  return (
    <PageContainer>
      <PageHeader
        title={t('settings.personal.push.title')}
        description={t('settings.personal.push.description')}
      />
      <Card>
        <CardContent>
          <PushPreferences />
        </CardContent>
      </Card>
    </PageContainer>
  );
}
