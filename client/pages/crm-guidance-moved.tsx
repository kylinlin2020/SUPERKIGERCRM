import type { ReactElement } from 'react';
import { Navigate } from 'react-router';

// The business guidance's former address (/guidance, a menu entry of its
// own until 2026-12-02), leading to where it is now, under the Agents page.
export default function GuidanceMoved(): ReactElement {
  return <Navigate replace to='/agents/guidance' />;
}
