import type { ApiCall } from '@nocobase/app-testing/client';
import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { describeLifecycle } from '@nocobase/lifecycle';
import { beforeEach, expect, it, vi } from 'vitest';
import { approvalLifecycle } from '../../server/lifecycles/approvals.js';
import { renderCrm } from '../helpers/crm-client.js';

// Settings → Approval process: the approvals' lifecycle, read only, drawn
// as a diagram with who takes each step beside it, and who may approve,
// shown above it and edited in a dialog opened from there or from the
// diagram's submit step.
const diagram = vi.hoisted(() => ({ props: {} as Record<string, unknown> }));
const initialRule = {
  roles: ['sales-manager'],
  users: [] as string[],
  revision: 0,
  updatedById: null as string | null,
  updatedAt: null as string | null,
  approvers: ['wang'],
};
let rule = initialRule;
// The lifecycle and the rule as the server describes them; a saved rule
// answers with the rule as it was.
const api = vi.fn((call: ApiCall): unknown => {
  if (call.path === 'approverRule') return { data: rule };
  if (call.method === 'GET' && call.path === 'approvalLifecycle')
    return { data: describeLifecycle(approvalLifecycle) };
  return undefined;
});
const saves = () =>
  api.mock.calls
    .map(([call]) => call)
    .filter((call) => call.method === 'PUT' && call.path === 'approverRule');
const person = (id: string, name: string, disabled = false) => ({
  id,
  name,
  roles: [],
  disabled,
  canApprove: !disabled,
});
const renderPage = () =>
  renderCrm(<ApprovalFlowPage />, {
    api,
    metadata: {
      users: [
        person('wang', 'Wang Fang'),
        person('li', 'Li Ming'),
        person('gone', 'Gone', true),
      ],
    },
  });
beforeEach(() => {
  rule = initialRule;
  diagram.props = {};
  api.mockClear();
});
// The multi-selects are the form's, a popup jsdom does not open; ticks
// stand in for them.
vi.mock('../../client/components/crm/form.js', () => ({
  MultiChoice: ({
    label,
    value,
    onChange,
    choices,
  }: {
    label: string;
    value: string[];
    onChange: (next: string[]) => void;
    choices: { value: string; label: string }[];
  }) => (
    <fieldset aria-label={label}>
      {choices.map((choice) => (
        <label key={choice.value}>
          <input
            type='checkbox'
            checked={value.includes(choice.value)}
            onChange={() =>
              onChange(
                value.includes(choice.value)
                  ? value.filter((item) => item !== choice.value)
                  : [...value, choice.value],
              )
            }
          />
          {choice.label}
        </label>
      ))}
    </fieldset>
  ),
}));
// The diagram's layout and canvas need a browser; its props are what this
// page decides.
vi.mock('#components/lifecycle-diagram', () => ({
  LifecycleDiagram: (props: Record<string, unknown>) => {
    diagram.props = props;
    return <div data-testid='diagram' />;
  },
}));
const { default: ApprovalFlowPage } =
  await import('../../client/pages/settings/approval-flow/index.js');

it('draws the approval process with its states and actions named as the CRM names them, and who takes each step', async () => {
  await renderPage();
  expect(await screen.findByTestId('diagram')).toBeTruthy();
  const stateLabel = diagram.props.stateLabel as (state: {
    name: string;
  }) => string;
  const transitionLabel = diagram.props.transitionLabel as (transition: {
    name: string;
  }) => string;
  expect(stateLabel({ name: 'pending' })).toBe('Pending approval');
  expect(transitionLabel({ name: 'submit' })).toBe('Submit for approval');
  // One card a step, saying who takes it.
  expect(screen.getByText('Withdraw request')).toBeTruthy();
  expect(
    screen.getAllByText('The chosen approver, who is never the applicant.'),
  ).toHaveLength(2);
  // The final states, named.
  expect(
    screen.getByText(
      'Approved and Rejected end a request: to ask again, raise a new approval.',
    ),
  ).toBeTruthy();
});

it('shows who may approve now above the diagram, and edits the rule in a dialog saved from the version shown', async () => {
  await renderPage();
  const summary = await screen.findByRole('region', {
    name: 'Who may approve',
  });
  expect(
    await within(summary).findByText(
      'Approvers now: Wang Fang. Each must be active and hold the Decide approvals permission.',
    ),
  ).toBeTruthy();
  // Nothing to edit on the page itself.
  expect(within(summary).queryByRole('button', { name: 'Save' })).toBeNull();
  fireEvent.click(within(summary).getByRole('button', { name: 'Edit' }));
  const dialog = await screen.findByRole('dialog');
  expect(
    await within(dialog).findByText('The default: sales managers.'),
  ).toBeTruthy();
  const save = await within(dialog).findByRole('button', { name: 'Save' });
  // Nothing changed yet.
  expect((save as HTMLButtonElement).disabled).toBe(true);
  // A disabled user is not offered.
  expect(within(dialog).queryByLabelText('Gone')).toBeNull();
  fireEvent.click(within(dialog).getByLabelText('Administrator'));
  fireEvent.click(within(dialog).getByLabelText('Li Ming'));
  expect((save as HTMLButtonElement).disabled).toBe(false);
  fireEvent.click(save);
  await waitFor(() => expect(saves()).toHaveLength(1));
  const body = saves()[0]!.json as Record<string, unknown>;
  expect(body).toMatchObject({
    roles: ['sales-manager', 'system-administrator'],
    users: ['li'],
    revision: 0,
  });
  expect(typeof body.requestId).toBe('string');
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
});

it('says in the dialog who set the rule and when, once an administrator has', async () => {
  rule = {
    ...initialRule,
    revision: 2,
    updatedById: 'li',
    updatedAt: '2026-10-14T02:30:00.000Z',
  };
  await renderPage();
  fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
  const dialog = await screen.findByRole('dialog');
  expect(
    await within(dialog).findByText(
      'Version 2, set by Li Ming at 2026-10-14 10:30.',
    ),
  ).toBeTruthy();
});

it('opens who may approve from the diagram, the one parameter it binds, and closes once saved', async () => {
  // Set once by an administrator, as the version saved from says.
  rule = { ...initialRule, revision: 2 };
  await renderPage();
  await screen.findByTestId('diagram');
  const configuration = diagram.props.configuration as {
    label: (target: { kind: string; name: string }) => string;
    canConfigure: (group: { key: string }, field: string) => boolean;
    onConfigure: (selection: unknown) => void;
  };
  expect(configuration.label({ kind: 'transition', name: 'submit' })).toBe(
    'Approvers',
  );
  expect(configuration.canConfigure({ key: 'approvers' }, 'approverRule')).toBe(
    true,
  );
  expect(configuration.canConfigure({ key: 'other' }, 'approverRule')).toBe(
    false,
  );
  expect(screen.queryByRole('dialog')).toBeNull();
  act(() => configuration.onConfigure({}));
  const dialog = await screen.findByRole('dialog');
  expect(within(dialog).getByText('Who may approve')).toBeTruthy();
  const save = await within(dialog).findByRole('button', { name: 'Save' });
  expect((save as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(within(dialog).getByLabelText('Li Ming'));
  fireEvent.click(save);
  await waitFor(() => expect(saves()).toHaveLength(1));
  expect(saves()[0]!.json).toMatchObject({
    roles: ['sales-manager'],
    users: ['li'],
    revision: 2,
  });
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
});
