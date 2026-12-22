import type { ReactElement } from 'react';
import { Navigate } from 'react-router';

// General's former address (/settings/crm until 2026-12-03), leading to
// where it is now.
export default function GeneralMoved(): ReactElement {
  return <Navigate replace to='/settings/general' />;
}
