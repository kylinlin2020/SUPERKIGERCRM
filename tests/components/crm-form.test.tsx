import type { ApiCall } from '@nocobase/app-testing/client';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { ReactElement } from 'react';
import { useMetadata } from '../../client/components/crm/api.js';
import { RecordForm } from '../../client/components/crm/form.js';
import { definitions } from '../../server/providers/crm/schema.js';
import { csvCell, parseCsv } from '../../client/components/crm/csv.js';
import {
  crmMetadata,
  crmText,
  renderCrm,
  type CrmLocale,
} from '../helpers/crm-client.js';

const zh = await crmText('zh-CN');
const state = {
  locale: 'en-US' as CrmLocale,
  assistant: false,
  // Further people, such as an approver, for the tests that need them.
  extraUsers: [] as {
    id: string;
    name: string;
    roles: string[];
    disabled: boolean;
    canApprove: boolean;
  }[],
  // What a save answers: the saved record, or a refusal.
  reply: { data: { id: 'saved' } } as unknown,
};
// A refusal as the server sends it: a failure, or one about a field.
const failure = () =>
  Response.json({ error: { message: 'failed' } }, { status: 500 });
const refusal = (field: string) =>
  Response.json({ code: 'invalidInput', field }, { status: 400 });
// The API as the forms ask it: a picker's preset record by id, a place's
// subdivisions, and every save answering with the test's reply.
const api = vi.fn((call: ApiCall): unknown => {
  const { method, path, query } = call;
  if (method !== 'GET') return state.reply;
  if (path === 'workspace') return undefined;
  if (query?.ids) {
    const id = String(query.ids);
    return {
      data: [{ id, name: id === 'lead-a' ? 'Lead A' : id }],
      meta: { total: 1, page: 1, pageSize: 1, titles: {}, names: {} },
    };
  }
  return { data: [{ value: 'CN-11', label: 'Beijing' }] };
});
// The calls that would change a record.
const writes = () =>
  api.mock.calls.map(([call]) => call).filter((call) => call.method !== 'GET');
// A form opens over a page that has read the workspace already, as its
// defaults (the owner, the currency) come from it.
function AfterWorkspace({ children }: { children: ReactElement }) {
  return useMetadata().data ? children : null;
}
const render = async (ui: ReactElement) => {
  const view = await renderCrm(<AfterWorkspace>{ui}</AfterWorkspace>, {
    api,
    // Option values without a word of the CRM's (a currency's code, a
    // headcount band) read as themselves through their defaultValue.
    strictTranslations: false,
    locale: state.locale,
    metadata: {
      assistant: state.assistant,
      settings: crmMetadata().settings,
      users: [
        {
          id: 'rep',
          name: 'Representative',
          roles: ['sales-representative'],
          disabled: false,
          canApprove: false,
        },
        ...state.extraUsers,
      ],
      permissions: Object.fromEntries(
        Object.keys(definitions).map((entity) => [
          entity,
          { create: { fields: '*' }, update: { fields: '*' } },
        ]),
      ) as never,
    },
  });
  // The form shows once the workspace has been read.
  await waitFor(() => expect(document.querySelector('form')).not.toBeNull());
  return view;
};
beforeEach(() => {
  api.mockClear();
  state.locale = 'en-US';
  state.assistant = false;
  state.extraUsers = [];
  state.reply = { data: { id: 'saved' } };
});
describe('CRM forms and file interchange', () => {
  it('lets the AI follow a new lead up at once, unless unticked', async () => {
    state.assistant = true;
    state.reply = { data: { id: 'saved', name: 'Ada' } };
    await render(<RecordForm entity='leads' onClose={vi.fn()} />);
    const option = screen.getByRole('checkbox', {
      name: 'AI follows up at once',
    });
    expect(option).toBeChecked();
    await userEvent.click(option);
    await userEvent.type(screen.getByLabelText('Name'), 'Ada');
    await userEvent.click(screen.getByRole('combobox', { name: 'Source' }));
    await userEvent.click(
      await screen.findByRole('option', { name: 'Website' }),
    );
    await userEvent.click(
      screen.getByRole('button', { name: 'Save', exact: true }),
    );
    await waitFor(() =>
      expect(api).toHaveBeenCalledWith({
        method: 'POST',
        path: 'leads',
        query: { followUp: 'false' },
        json: expect.objectContaining({ name: 'Ada' }),
      }),
    );
  });

  it('offers no follow-up while the AI is off', async () => {
    await render(<RecordForm entity='leads' onClose={vi.fn()} />);
    expect(
      screen.queryByRole('checkbox', { name: 'AI follows up at once' }),
    ).toBeNull();
  });

  it('saves a lead, refreshes lists and closes', async () => {
    const onClose = vi.fn();
    const onSaved = vi.fn();
    state.reply = { data: { id: 'saved', name: 'Ada' } };
    await render(
      <RecordForm entity='leads' onClose={onClose} onSaved={onSaved} />,
    );
    await userEvent.type(screen.getByLabelText('Name'), 'Ada');
    // Source has no default: saving without one is refused on the client.
    await userEvent.click(
      screen.getByRole('button', { name: 'Save', exact: true }),
    );
    expect(writes()).toEqual([]);
    expect(screen.getByText('This field is required')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('combobox', { name: 'Source' }));
    await userEvent.click(
      await screen.findByRole('option', { name: 'Website' }),
    );
    await userEvent.click(
      screen.getByRole('button', { name: 'Save', exact: true }),
    );
    await waitFor(() =>
      expect(api).toHaveBeenCalledWith({
        method: 'POST',
        path: 'leads',
        json: expect.objectContaining({
          name: 'Ada',
          ownerId: 'rep',
          source: 'website',
        }),
      }),
    );
    // A new lead is new; the server sets that, the form does not ask.
    expect(writes()[0]?.json).not.toHaveProperty('status');
    expect(
      screen.queryByRole('combobox', { name: 'Status' }),
    ).not.toBeInTheDocument();
    // The lists refresh: the workspace is read again.
    await waitFor(() =>
      expect(
        api.mock.calls.filter(([call]) => call.path === 'workspace'),
      ).toHaveLength(2),
    );
    expect(onClose).toHaveBeenCalled();
    expect(onSaved).toHaveBeenCalledWith({ id: 'saved', name: 'Ada' });
  });
  it("asks an opportunity's amount as one field, its currency leading the number", async () => {
    await render(<RecordForm entity='opportunities' onClose={vi.fn()} />);
    const amount = screen.getByLabelText('Amount');
    const currency = screen.getByRole('combobox', { name: 'Currency' });
    // One label, Amount; the currency sits in the same block, before it.
    expect(
      screen.queryByText('Currency', { selector: 'label span' }),
    ).toBeNull();
    const block = amount.closest('.space-y-1\\.5') as HTMLElement;
    expect(block.contains(currency)).toBe(true);
    expect(
      currency.compareDocumentPosition(amount) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });
  it("picks a contact's yes / no fields as choices, each in its own cell", async () => {
    await render(<RecordForm entity='contacts' onClose={vi.fn()} />);
    const employed = screen.getByRole('combobox', { name: 'Employed' });
    const primary = screen.getByRole('combobox', { name: 'Primary contact' });
    // Unpicked on a new contact.
    expect(employed).not.toHaveTextContent(/Yes|No/);
    expect(primary).not.toHaveTextContent(/Yes|No/);
    expect(screen.queryByRole('checkbox')).toBeNull();
  });
  it("asks for a new contact's employment", async () => {
    await render(<RecordForm entity='contacts' onClose={vi.fn()} />);
    fireEvent.change(screen.getByRole('textbox', { name: /^Name/ }), {
      target: { value: 'Jane Doe' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    const employed = screen.getByRole('combobox', { name: 'Employed' });
    expect(
      await screen.findAllByText('This field is required'),
    ).not.toHaveLength(0);
    expect(employed.closest('[data-field]')).toHaveTextContent(
      'This field is required',
    );
  });
  // Editing keeps the whole form, a task opened from a lead keeps its lead.
  it('keeps a lead task linked in the whole form when editing it', async () => {
    await render(
      <RecordForm
        entity='tasks'
        id='task-a'
        initial={{ leadId: 'lead-a', name: 'Call back' }}
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByRole('combobox', { name: 'Lead' })).toBeInTheDocument();
  });
  it('creates a task from a title and chips', async () => {
    state.locale = 'en-US';
    state.reply = { data: { id: 'saved', name: 'Call back' } };
    const onClose = vi.fn();
    await render(<RecordForm entity='tasks' onClose={onClose} />);
    const add = screen.getByRole('button', { name: 'Add' });
    expect(add).toBeDisabled();
    for (const chip of ['Time', 'Record', 'Participants'])
      expect(screen.getByRole('button', { name: chip })).toBeInTheDocument();
    fireEvent.change(screen.getByRole('textbox', { name: 'Title' }), {
      target: { value: 'Call back' },
    });
    fireEvent.change(screen.getByRole('textbox', { name: 'Description' }), {
      target: { value: 'About the quote' },
    });
    await userEvent.click(add);
    await waitFor(() =>
      expect(api).toHaveBeenCalledWith({
        method: 'POST',
        path: 'tasks',
        json: expect.objectContaining({
          name: 'Call back',
          description: 'About the quote',
          // Whoever sells owns what they create.
          ownerId: 'rep',
        }),
      }),
    );
    expect(onClose).toHaveBeenCalled();
  });
  // A new approval opens as a new task does: a title and a description
  // over chips, saved as a draft or submitted to its approver at once.
  it('creates an approval from a title and chips, submitting it once an approver is picked', async () => {
    state.extraUsers = [
      {
        id: 'mgr',
        name: 'Manager',
        roles: ['sales-manager'],
        disabled: false,
        canApprove: true,
      },
    ];
    state.reply = { data: { id: 'ap-1', name: 'Discount' } };
    const run = vi.fn().mockResolvedValue(undefined);
    await render(
      <RecordForm
        entity='approvals'
        initial={{ opportunityId: 'deal-1' }}
        titles={{ 'deal-1': 'Big deal' }}
        andThen={{ label: 'Save and submit', run }}
        onClose={vi.fn()}
      />,
    );
    const draft = screen.getByRole('button', { name: 'Save draft' });
    const submit = screen.getByRole('button', { name: 'Submit' });
    expect(draft).toBeDisabled();
    // Opened from the deal: the deal is that one.
    expect(screen.getByRole('button', { name: 'Big deal' })).toBeDisabled();
    fireEvent.change(screen.getByRole('textbox', { name: 'Subject' }), {
      target: { value: '15% discount' },
    });
    await userEvent.click(
      screen.getByRole('button', { name: 'Approval topic' }),
    );
    await userEvent.click(
      await screen.findByRole('button', { name: 'Discount' }),
    );
    expect(draft).toBeEnabled();
    // Submitting needs an approver.
    expect(submit).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Approver' }));
    await userEvent.click(
      await screen.findByRole('button', { name: 'Manager' }),
    );
    expect(submit).toBeEnabled();
    await userEvent.click(submit);
    await waitFor(() =>
      expect(api).toHaveBeenCalledWith({
        method: 'POST',
        path: 'approvals',
        json: expect.objectContaining({
          name: '15% discount',
          topic: 'discount',
          opportunityId: 'deal-1',
          approverId: 'mgr',
        }),
      }),
    );
    await waitFor(() => expect(run).toHaveBeenCalled());
  });
  it('shows a task time as a date and a 24-hour time of day, with no end', async () => {
    state.locale = 'en-US';
    const dueAt = new Date(2026, 8, 24, 14, 30).toISOString();
    await render(
      <RecordForm entity='tasks' initial={{ dueAt }} onClose={vi.fn()} />,
    );
    const time = screen.getByRole('button', { name: 'Time' });
    expect(time).toHaveTextContent('2026-09-24 14:30');
    await userEvent.click(time);
    // Picked from an hour and a minute column, not typed or a native
    // control, whose clock would read 02:30 PM in English.
    const hours = await screen.findByRole('listbox', { name: 'Hour' });
    const minutes = screen.getByRole('listbox', { name: 'Minute' });
    expect(
      within(hours).getByRole('option', { selected: true }),
    ).toHaveTextContent('14');
    expect(
      within(minutes).getByRole('option', { selected: true }),
    ).toHaveTextContent('30');
    expect(screen.queryByLabelText('End time')).not.toBeInTheDocument();
  });
  it('renders Chinese labels and keeps a failed submission editable', async () => {
    state.locale = 'zh-CN';
    state.reply = failure();
    const onClose = vi.fn();
    await render(
      <RecordForm
        entity='leads'
        initial={{ source: 'website' }}
        onClose={onClose}
      />,
    );
    fireEvent.change(screen.getByLabelText('姓名'), {
      target: { value: '新线索' },
    });
    await userEvent.click(
      screen.getByRole('button', { name: '保存', exact: true }),
    );
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(
        zh.text('errors.serverError'),
      ),
    );
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByLabelText('姓名')).toHaveValue('新线索');
  });
  it('opens a lead the AI captured prefilled, marking its doubts', async () => {
    state.reply = { data: { id: 'captured' } };
    await render(
      <RecordForm
        entity='leads'
        initial={{ name: 'Zhou Li', source: 'exhibition' }}
        review={['name']}
        notice={<p>Filled in by the AI</p>}
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByText('Filled in by the AI')).toBeInTheDocument();
    expect(screen.getByLabelText('Name')).toHaveValue('Zhou Li');
    // The doubt sits beside its field.
    expect(screen.getAllByText('Check')).toHaveLength(1);
    await userEvent.click(
      screen.getByRole('button', { name: 'Save', exact: true }),
    );
    await waitFor(() =>
      expect(api).toHaveBeenCalledWith({
        method: 'POST',
        path: 'leads',
        json: expect.objectContaining({
          name: 'Zhou Li',
          source: 'exhibition',
        }),
      }),
    );
  });
  it('tells an AI-filled form which required fields are still empty', async () => {
    await render(
      <RecordForm
        entity='leads'
        initial={{ name: 'Wang Lei' }}
        review={[]}
        notice={(unfilled) => <p>Still needed: {unfilled.join(', ')}</p>}
        onClose={vi.fn()}
      />,
    );
    // The owner defaults to the reader; the source is the one left empty.
    expect(screen.getByText('Still needed: source')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('combobox', { name: 'Source' }));
    await userEvent.click(
      await screen.findByRole('option', { name: 'Website' }),
    );
    expect(screen.getByText('Still needed:')).toBeInTheDocument();
  });
  it('opens a new lead with the main fields, the rest behind More', async () => {
    await render(
      <RecordForm
        entity='leads'
        initial={{ city: 'Hangzhou' }}
        onClose={vi.fn()}
      />,
    );
    // A field with a value stays out; an empty one waits behind More.
    expect(screen.getByLabelText('City')).toHaveValue('Hangzhou');
    expect(screen.queryByLabelText('Website')).not.toBeInTheDocument();
    // Two groups: the company's, then the contact's.
    expect(screen.queryByLabelText('LinkedIn')).not.toBeInTheDocument();
    await userEvent.click(
      screen.getByRole('button', { name: 'More company details' }),
    );
    expect(screen.getByLabelText('Website')).toBeInTheDocument();
    expect(screen.queryByLabelText('LinkedIn')).not.toBeInTheDocument();
    await userEvent.click(
      screen.getByRole('button', { name: 'More contact details' }),
    );
    expect(screen.getByLabelText('LinkedIn')).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole('button', { name: 'Hide company details' }),
    );
    expect(screen.queryByLabelText('Website')).not.toBeInTheDocument();
    expect(screen.getByLabelText('LinkedIn')).toBeInTheDocument();
  });
  it('leaves the fields the server owns out of a sales document form', async () => {
    const { unmount } = await render(
      <RecordForm
        entity='salesDocuments'
        id='doc-1'
        initial={{
          kind: 'quotation',
          status: 'draft',
          currency: 'CNY',
          number: 'QT-20261219-0001',
          paidAmount: 100,
          paymentStatus: 'partial',
        }}
        onClose={vi.fn()}
      />,
    );
    // The number, the received amount and the payment status are the
    // server's: a form neither shows nor sends them.
    for (const label of ['Number', 'Paid amount', 'Payment status'])
      expect(screen.queryByLabelText(label)).not.toBeInTheDocument();
    // An ordinary field is still asked for.
    expect(screen.getByLabelText('Notes')).toBeInTheDocument();
    unmount();
    // A new document asks for the same fields.
    await render(<RecordForm entity='salesDocuments' onClose={vi.fn()} />);
    for (const label of ['Number', 'Paid amount', 'Payment status'])
      expect(screen.queryByLabelText(label)).not.toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Type' })).toBeInTheDocument();
  });
  it('preserves CSV text and neutralizes spreadsheet formulas', async () => {
    const values = [
      'Jane, Doe',
      'A "quoted" company',
      'Line one\nLine two',
      '中文',
    ];
    expect(
      parseCsv('\uFEFF' + values.map(csvCell).join(',') + '\r\n')[0],
    ).toEqual(values);
    expect(csvCell('=HYPERLINK("bad")')).toMatch(/^"'/);
    expect(() => parseCsv('"unfinished')).toThrow('invalidCsv');
  });
});
describe('record form feedback, leaving and phone layout', () => {
  it('says what is missing under the field in the interface language, with no browser bubble', async () => {
    const { container } = await render(
      <RecordForm entity='companies' onClose={vi.fn()} />,
    );
    const form = container.ownerDocument.querySelector('form');
    expect(form).toHaveAttribute('novalidate');
    // No native constraint is left for the browser to report in its own words.
    expect(
      container.ownerDocument.querySelectorAll(
        'form [required], form [pattern]',
      ),
    ).toHaveLength(0);
    await userEvent.click(
      screen.getByRole('button', { name: 'Save', exact: true }),
    );
    expect(writes()).toEqual([]);
    const name = screen.getByLabelText('Name');
    expect(name).toHaveAttribute('aria-invalid', 'true');
    expect(name).toHaveAccessibleDescription('This field is required');
    expect(name).toHaveFocus();
    await userEvent.type(name, 'Acme');
    expect(name).not.toHaveAttribute('aria-invalid');
    expect(name).not.toHaveAccessibleDescription('This field is required');
  });
  it('says it in Chinese under a Chinese interface', async () => {
    state.locale = 'zh-CN';
    await render(<RecordForm entity='companies' onClose={vi.fn()} />);
    await userEvent.click(
      screen.getByRole('button', { name: '保存', exact: true }),
    );
    expect(screen.getByLabelText('名称')).toHaveAccessibleDescription(
      '此字段必填',
    );
  });
  it('checks an email address and shows a refusal about a field under it', async () => {
    await render(
      <RecordForm
        entity='contacts'
        initial={{ name: 'Ada', companyId: 'co-1', employed: true }}
        onClose={vi.fn()}
      />,
    );
    const email = screen.getByLabelText('Email');
    await userEvent.type(email, 'not-an-address');
    await userEvent.click(
      screen.getByRole('button', { name: 'Save', exact: true }),
    );
    expect(writes()).toEqual([]);
    expect(email).toHaveAccessibleDescription('Enter a valid email address');
    await userEvent.clear(email);
    await userEvent.type(email, 'ada@example.com');
    // A refusal shaped as the server's, naming the field it is about.
    state.reply = refusal('phone');
    await userEvent.click(
      screen.getByRole('button', { name: 'Save', exact: true }),
    );
    await waitFor(() =>
      expect(screen.getByLabelText('Phone')).toHaveAccessibleDescription(
        'Check the values and try again.',
      ),
    );
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
  it('asks before Esc or Cancel throws input away, and keeps it on "Keep editing"', async () => {
    const onClose = vi.fn();
    await render(<RecordForm entity='companies' onClose={onClose} />);
    await userEvent.type(screen.getByLabelText('Name'), 'Acme');
    await userEvent.keyboard('{Escape}');
    expect(
      await screen.findByRole('alertdialog', { name: 'Discard changes?' }),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
    await waitFor(() =>
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument(),
    );
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Name')).toHaveValue('Acme');
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await userEvent.click(
      await screen.findByRole('button', { name: 'Discard' }),
    );
    expect(onClose).toHaveBeenCalledTimes(1);
  });
  it('closes an untouched form, or one changed back, without asking', async () => {
    const onClose = vi.fn();
    await render(<RecordForm entity='companies' onClose={onClose} />);
    await userEvent.type(screen.getByLabelText('Name'), 'A');
    await userEvent.clear(screen.getByLabelText('Name'));
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });
  it('asks before a new task with a title is closed', async () => {
    const onClose = vi.fn();
    await render(<RecordForm entity='tasks' onClose={onClose} />);
    await userEvent.type(screen.getByLabelText('Title'), 'Call back');
    await userEvent.keyboard('{Escape}');
    expect(
      await screen.findByRole('alertdialog', { name: 'Discard changes?' }),
    ).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });
  it('keeps Save in a bar outside the scrolling fields', async () => {
    await render(<RecordForm entity='companies' onClose={vi.fn()} />);
    expect(screen.getByLabelText('Name').closest('.overflow-y-auto')).not.toBe(
      null,
    );
    expect(
      screen
        .getByRole('button', { name: 'Save', exact: true })
        .closest('.overflow-y-auto'),
    ).toBe(null);
  });
});
describe('record form review fixes', () => {
  it('refuses a number the field cannot read instead of saving it empty', async () => {
    await render(
      <RecordForm
        entity='companies'
        initial={{ name: 'Acme', source: 'website' }}
        onClose={vi.fn()}
      />,
    );
    const revenue = screen.getByLabelText('Annual revenue');
    // What a browser reports for "123e": the text shows, the value is empty.
    Object.defineProperty(revenue, 'validity', {
      configurable: true,
      value: { ...(revenue as HTMLInputElement).validity, badInput: true },
    });
    await userEvent.click(
      screen.getByRole('button', { name: 'Save', exact: true }),
    );
    expect(writes()).toEqual([]);
    expect(revenue).toHaveAccessibleDescription('Enter a number');
    expect(revenue).toHaveFocus();
  });
  it('focuses a picker left empty and ties its message to it', async () => {
    await render(
      <RecordForm
        entity='companies'
        initial={{ name: 'Acme' }}
        onClose={vi.fn()}
      />,
    );
    await userEvent.click(
      screen.getByRole('button', { name: 'Save', exact: true }),
    );
    const source = screen.getByRole('combobox', { name: 'Source' });
    expect(source).toHaveFocus();
    expect(source).toHaveAttribute('aria-invalid', 'true');
    expect(source).toHaveAccessibleDescription('This field is required');
    await userEvent.click(source);
    await userEvent.click(
      await screen.findByRole('option', { name: 'Website' }),
    );
    expect(source).not.toHaveAttribute('aria-invalid');
  });
  it('asks before switching to the AI entry with input, and switches at once without', async () => {
    const onSwitch = vi.fn();
    const tabs = (leave: (then: () => void) => void) => (
      <button type='button' onClick={() => leave(onSwitch)}>
        AI
      </button>
    );
    const { unmount } = await render(
      <RecordForm entity='companies' tabs={tabs} onClose={vi.fn()} />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'AI' }));
    expect(onSwitch).toHaveBeenCalledTimes(1);
    unmount();
    await render(
      <RecordForm entity='companies' tabs={tabs} onClose={vi.fn()} />,
    );
    await userEvent.type(screen.getByLabelText('Name'), 'Acme');
    await userEvent.click(screen.getByRole('button', { name: 'AI' }));
    await userEvent.click(
      await screen.findByRole('button', { name: 'Keep editing' }),
    );
    expect(onSwitch).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText('Name')).toHaveValue('Acme');
    await userEvent.click(screen.getByRole('button', { name: 'AI' }));
    await userEvent.click(
      await screen.findByRole('button', { name: 'Discard' }),
    );
    expect(onSwitch).toHaveBeenCalledTimes(2);
  });
  it('counts an unticked AI follow-up as a change', async () => {
    state.assistant = true;
    const onClose = vi.fn();
    await render(<RecordForm entity='opportunities' onClose={onClose} />);
    await userEvent.click(
      screen.getByRole('checkbox', {
        name: 'AI follows up the opportunity at once',
      }),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(
      await screen.findByRole('alertdialog', { name: 'Discard changes?' }),
    ).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });
  it('says under the quick task what is missing or refused', async () => {
    await render(
      <RecordForm
        entity='tasks'
        initial={{ ownerId: null }}
        onClose={vi.fn()}
      />,
    );
    await userEvent.type(screen.getByLabelText('Title'), 'Call back');
    await userEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(writes()).toEqual([]);
    expect(
      screen.getByText('Owner: This field is required'),
    ).toBeInTheDocument();
  });
  it('shows a refusal of a quick task field under the chips', async () => {
    state.reply = refusal('dueAt');
    await render(<RecordForm entity='tasks' onClose={vi.fn()} />);
    await userEvent.type(screen.getByLabelText('Title'), 'Call back');
    await userEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(
      await screen.findByText(/: Check the values and try again\.$/),
    ).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
  it('asks before an edited record loses its changes, and closes an untouched one', async () => {
    const onClose = vi.fn();
    const record = {
      name: 'Acme',
      status: 'prospect',
      ownerId: 'rep',
      source: 'website',
    };
    const { unmount } = await render(
      <RecordForm
        entity='companies'
        id='co-1'
        initial={record}
        onClose={onClose}
      />,
    );
    await userEvent.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
    unmount();
    await render(
      <RecordForm
        entity='companies'
        id='co-1'
        initial={record}
        onClose={onClose}
      />,
    );
    await userEvent.clear(screen.getByLabelText('Name'));
    await userEvent.type(screen.getByLabelText('Name'), 'Acme Group');
    await userEvent.keyboard('{Escape}');
    await userEvent.click(
      await screen.findByRole('button', { name: 'Keep editing' }),
    );
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText('Name')).toHaveValue('Acme Group');
  });
});
