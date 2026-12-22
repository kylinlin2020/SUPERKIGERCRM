import type { ApiCall } from '@nocobase/app-testing/client';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import { crmMetadata, crmText, renderCrm } from '../helpers/crm-client.js';

// The models the assistant's conversations may answer with, on its page
// (client/components/crm/assistant-model-setup.tsx): every model while
// none is picked, the default automatic until chosen, saved together; and
// the company's ask box at the bottom of pages (assistantDock), saved
// through the settings route only once switched.

const { text: english } = await crmText();

// The company's choice saved before, and its ask box's switch.
let setting = {
  models: [] as string[],
  defaultModel: null as string | null,
  offered: [] as string[],
};
let dock = true;
const api = vi.fn((call: ApiCall): unknown => {
  if (call.method === 'GET' && call.path === 'aiAgents/assistant/models')
    return { data: setting };
  if (call.method === 'PUT') return { data: call.json };
  return undefined;
});
// The writes sent, as method, path and body.
const writes = () =>
  api.mock.calls
    .map(([call]) => call)
    .filter((call) => call.method !== 'GET')
    .map(({ method, path, json }) => [path, method, json]);
const render = (ui: ReactElement) =>
  renderCrm(ui, {
    api,
    metadata: {
      settings: { ...crmMetadata().settings, assistantDock: dock },
    },
  });

// The chat models the Agents plugin's model services offer, which this
// test does not register the plugin for.
vi.mock(
  '../../client/components/crm/agent-chat/ask.js',
  async (importOriginal) => ({
    ...(await importOriginal<
      typeof import('../../client/components/crm/agent-chat/ask.js')
    >()),
    useChatModelChoices: () => [
      {
        modelService: 'deepseek',
        model: 'deepseek-flash',
        serviceTitle: 'DeepSeek',
        modelLabel: 'DeepSeek Flash',
      },
      {
        modelService: 'ollama-cloud',
        model: 'glm-5.4',
        serviceTitle: 'Ollama Cloud',
        modelLabel: 'GLM 5.4',
      },
    ],
  }),
);

const { AssistantModelSetup } =
  await import('../../client/components/crm/assistant-model-setup.js');

beforeEach(() => {
  api.mockClear();
  setting = { models: [], defaultModel: null, offered: [] };
  dock = true;
});

it('offers every model while none is picked, the first the automatic default', async () => {
  await render(<AssistantModelSetup />);
  expect(
    await screen.findByRole('combobox', {
      name: english('agents.setup.chatModels'),
    }),
  ).toHaveAttribute('placeholder', english('agents.setup.allModels'));
  expect(
    screen.getByRole('combobox', { name: english('agents.setup.startModel') }),
  ).toHaveTextContent(
    english('agents.setup.startModelAuto', {
      model: 'DeepSeek · DeepSeek Flash',
    }),
  );
  expect(screen.getByRole('button', { name: english('save') })).toBeDisabled();
});

it('saves the models picked and the default among them', async () => {
  const user = userEvent.setup();
  await render(<AssistantModelSetup />);
  await user.click(
    await screen.findByRole('combobox', {
      name: english('agents.setup.chatModels'),
    }),
  );
  await user.click(
    await screen.findByRole('option', { name: /Ollama Cloud · GLM 5\.4/ }),
  );
  await user.keyboard('{Escape}');
  await user.click(
    screen.getByRole('combobox', { name: english('agents.setup.startModel') }),
  );
  await user.click(
    await screen.findByRole('option', { name: 'Ollama Cloud · GLM 5.4' }),
  );
  await user.click(screen.getByRole('button', { name: english('save') }));
  await waitFor(() =>
    expect(writes()).toContainEqual([
      'aiAgents/assistant/models',
      'PUT',
      {
        models: ['ollama-cloud/glm-5.4'],
        defaultModel: 'ollama-cloud/glm-5.4',
      },
    ]),
  );
});

it('lets a default outside those picked go back to automatic', async () => {
  // Saved: both picked, DeepSeek the default.
  setting = {
    models: ['deepseek/deepseek-flash', 'ollama-cloud/glm-5.4'],
    defaultModel: 'deepseek/deepseek-flash',
    offered: ['deepseek/deepseek-flash', 'ollama-cloud/glm-5.4'],
  };
  const user = userEvent.setup();
  await render(<AssistantModelSetup />);
  await waitFor(() =>
    expect(document.querySelectorAll('[data-slot=combobox-chip]')).toHaveLength(
      2,
    ),
  );
  // DeepSeek taken out of those picked, by its chip's remove button.
  const chip = [
    ...document.querySelectorAll<HTMLElement>('[data-slot=combobox-chip]'),
  ].find((item) => item.textContent?.includes('DeepSeek Flash'));
  await user.click(within(chip!).getByRole('button'));
  await user.click(screen.getByRole('button', { name: english('save') }));
  await waitFor(() =>
    expect(writes()).toContainEqual([
      'aiAgents/assistant/models',
      'PUT',
      { models: ['ollama-cloud/glm-5.4'], defaultModel: null },
    ]),
  );
});

it('switches the ask box at the bottom of pages off alone', async () => {
  const user = userEvent.setup();
  await render(<AssistantModelSetup />);
  const dockSwitch = await screen.findByRole('switch', {
    name: english('fields.assistantDock'),
  });
  expect(dockSwitch).toBeChecked();
  await user.click(dockSwitch);
  await user.click(screen.getByRole('button', { name: english('save') }));
  await waitFor(() =>
    expect(writes()).toContainEqual([
      'systemSettings',
      'PUT',
      { assistantDock: false },
    ]),
  );
  // The models, unchanged, are not sent.
  expect(writes()).toHaveLength(1);
});

it('shows the ask box off as the company switched it', async () => {
  dock = false;
  await render(<AssistantModelSetup />);
  expect(
    await screen.findByRole('switch', {
      name: english('fields.assistantDock'),
    }),
  ).not.toBeChecked();
});
