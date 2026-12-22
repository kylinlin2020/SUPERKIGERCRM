import { screen } from '@testing-library/react';
import type { ReactElement } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import { useMetadata, type Metadata } from '../../client/components/crm/api.js';
import { renderCrm } from '../helpers/crm-client.js';

// The agent doing a dialog's AI work, named in it
// (client/components/crm/work-agent.tsx): "by <agent> Agent" with what it
// does, its name translated as the Agents page translates
// it, and nothing while it is archived or gone.
let names: Record<string, unknown> | undefined;
beforeEach(() => {
  names = undefined;
});
// The Agents plugin's avatar and name translation, which this test does not
// register the plugin for.
vi.mock('@nocobase/app-plugin-agents/client/chat', () => ({
  // Its avatar, marked to show where it stands, no text of its own.
  AgentAvatar: () => <i data-avatar />,
  // The plugin's translation of a built-in agent's name: its reference
  // read in Chinese here, to tell it from the name as written.
  useAgentText: () => ({
    name: (agent: { name: string; nameText: { key: string } | null }) =>
      agent.nameText?.key === 'crm.agentWork.names.tasks'
        ? '任务准备'
        : agent.name,
  }),
}));
const { AgentSentence, AgentWords, WorkAgentLabel } =
  await import('../../client/components/crm/work-agent.js');
const { useAgentWords } =
  await import('../../client/components/crm/work-agent-name.js');
const { FollowUpOption } =
  await import('../../client/components/crm/follow-up-option.js');

// Renders `ui` once the workspace with the agents' names is read, and reads
// what it says.
function Ready({ children }: { children: ReactElement }): ReactElement {
  const { data } = useMetadata();
  return data ? <div data-testid='probe'>{children}</div> : <p />;
}
async function render(ui: ReactElement) {
  const view = await renderCrm(<Ready>{ui}</Ready>, {
    metadata: {
      assistant: true,
      workAgentNames: names as Metadata['workAgentNames'],
    },
  });
  const container = await screen.findByTestId('probe');
  return { container, unmount: view.unmount };
}

it("names the agent doing the dialog's work, translated while it keeps its name", async () => {
  names = {
    tasks: {
      name: 'Task preparation',
      nameText: { key: 'crm.agentWork.names.tasks', ns: 'crm' },
    },
    // Renamed by an administrator: shown as they wrote it.
    leads: { name: 'Our leads', nameText: null },
  };
  const merge = await render(<WorkAgentLabel work='leads' />);
  expect(screen.getByText('Our leads Agent')).toBeTruthy();
  expect(merge.container.textContent).toBe('Proposed by Our leads Agent');
});

it('names nothing while the work has no agent of its own', async () => {
  names = {};
  const { container } = await render(<WorkAgentLabel work='opportunities' />);
  expect(container.textContent).toBe('');
});

it('names the agent on the timeline as one, and says AI without it', async () => {
  names = {
    tasks: {
      name: 'Task preparation',
      nameText: { key: 'crm.agentWork.names.tasks', ns: 'crm' },
    },
  };
  const { container, unmount } = await render(
    <AgentWords work='tasks' wordKey='name' fallback='feed.ai' bare />,
  );
  expect(container.textContent).toBe('任务准备 Agent');
  expect(container.querySelector('[data-avatar]')).toBeNull();
  unmount();
  names = {};
  const none = await render(
    <AgentWords work='tasks' wordKey='name' fallback='feed.ai' bare />,
  );
  expect(none.container.textContent).toBe('AI');
});

it('sets the agent among the words around it', async () => {
  const { container } = await render(
    <AgentSentence textKey='agentWork.by.propose' name='Task preparation' />,
  );
  expect(container.textContent).toBe('Proposed by Task preparation Agent');
});

it('names the agent a follow-up option runs, and keeps the AI words without it', async () => {
  names = {
    opportunities: { name: 'Opportunity follow-up', nameText: null },
  };
  const option = (label: string) => (
    <FollowUpOption
      checked
      onChange={() => {}}
      label={label}
      agent='opportunities'
      trigger='taskDone'
    />
  );
  const { container, unmount } = await render(
    option('evaluation.followUpAfter'),
  );
  expect(container.textContent).toBe(
    'Run Opportunity follow-up Agent once recorded',
  );
  unmount();
  names = {};
  const plain = await render(option('dealFollowUpNow'));
  expect(plain.container.textContent).toBe(
    'AI follows up the opportunity at once',
  );
});

it("words a record's AI button by its agent, and by the AI without one", async () => {
  names = {
    tasks: {
      name: 'Task preparation',
      nameText: { key: 'crm.agentWork.names.tasks', ns: 'crm' },
    },
  };
  function Words(): ReactElement {
    const words = useAgentWords();
    return (
      <p>
        {words('tasks', 'run', 'taskPrep.ask')}|
        {words('tasks', 'running.prep', 'taskPrep.running')}|
        {words('approvals', 'run', 'approvalReview.ask')}
      </p>
    );
  }
  const { container } = await render(<Words />);
  expect(container.textContent).toBe(
    'Run 任务准备|任务准备 is preparing this task…|AI review',
  );
});

it('names the agent in a sentence as one, with no avatar, and a button by its name alone', async () => {
  names = { leads: { name: 'Lead follow-up', nameText: null } };
  const { container, unmount } = await render(<WorkAgentLabel work='leads' />);
  expect(container.querySelector('[data-avatar]')).toBeNull();
  expect(screen.getByText('Lead follow-up Agent')).toBeTruthy();
  unmount();
  const button = await render(
    <AgentWords work='leads' wordKey='run' fallback='feed.ai' inButton />,
  );
  expect(button.container.textContent).toBe('Run Lead follow-up');
});
