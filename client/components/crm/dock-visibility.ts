import { isAnySettingsPath } from '../../routing/settings-shell.js';
// Pages the dock is not shown on: the overview, which opens on an ask box of
// its own (assistant-ask-box.tsx); the Mail plugin's workspace, the inbox and
// the WhatsApp page (its connection page with it), which fill the window
// with fixed panes whose bottom (pagination, keyboard hints, the open
// conversation's last messages) it would cover; the agents' conversations, which have a composer
// of their own; and the Settings pages (their home of cards, users,
// permission sets, API keys, scheduled tasks), whose tables and sticky save
// bar it would cover, and
// App foundation (the Foundation plugin's page), a Settings page of its
// own, which keeps no room at its bottom for it.
export function hideAssistantDock(pathname: string): boolean {
  return (
    pathname === '/' ||
    pathname === '/mail' ||
    pathname === '/inbox' ||
    pathname.startsWith('/inbox/') ||
    pathname === '/whatsapp' ||
    pathname.startsWith('/whatsapp/') ||
    // The agents' conversations have a composer of their own.
    pathname === '/agent-chat' ||
    pathname.startsWith('/agent-chat/') ||
    // System and personal settings (since template 2.0.0-beta.7, `/me`).
    isAnySettingsPath(pathname)
  );
}
