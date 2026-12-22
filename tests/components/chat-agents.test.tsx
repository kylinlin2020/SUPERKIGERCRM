import { waitFor } from '@testing-library/react';
import type { ReactElement } from 'react';
import { expect, it, vi } from 'vitest';

import { renderCrm } from '../helpers/crm-client.js';

// The agent a person chats with (client/components/crm/agent-chat/ask.ts):
// the assistant alone, named as the CRM names it, offered while the CRM finds
// a model to ask (the metadata's `assistant`). Since Agents 2.0.0-beta.28 the
// plugin's catalog lists one Chat Agent per chat model and no `online` agent;
// neither they nor the agents runners report are offered.
// The plugin's catalog, which this test does not register the plugin for.
vi.mock('@nocobase/app-plugin-agents/client/chat', async (importOriginal) => ({
  ...(await importOriginal<
    typeof import('@nocobase/app-plugin-agents/client/chat')
  >()),
  useChatAgents: () => ({
    data: ['claude-opus', 'chat-0123456789abcdef01234567', 'codex'].map(
      (id) => ({ id, name: id, nameText: null, descriptionText: null }),
    ),
    isLoading: false,
  }),
}));
const { useCrmChatAgents } =
  await import('../../client/components/crm/agent-chat/ask.js');

// What the hook gives once the workspace is read.
async function agentsFor(assistant: boolean) {
  const seen: { data?: unknown; isLoading: boolean }[] = [];
  function Probe(): ReactElement {
    const result = useCrmChatAgents();
    seen.push({ data: result.data, isLoading: result.isLoading });
    return <p />;
  }
  await renderCrm(<Probe />, { metadata: { assistant } });
  await waitFor(() => expect(seen.at(-1)?.isLoading).toBe(false));
  return seen.at(-1)!.data;
}

it('offers the assistant alone while a model can answer, named as the CRM names it', async () => {
  expect(await agentsFor(true)).toMatchObject([
    {
      id: 'online',
      name: 'Sales Expert',
      nameText: { key: 'crm.agentPreset.agentName', ns: 'crm' },
      availability: { online: true },
    },
  ]);
});

it('offers nothing while no model can answer', async () => {
  expect(await agentsFor(false)).toEqual([]);
});
