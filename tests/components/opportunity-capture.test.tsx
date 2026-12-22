import type { ApiCall } from '@nocobase/app-testing/client';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { crmMetadata, crmText, renderCrm } from '../helpers/crm-client.js';

const { text } = await crmText();

// "New opportunity" with the AI (opportunity-capture.tsx): another company
// picked matches the contacts again, only the latest answer counts and it
// keeps what was edited meanwhile; creating again after the opportunity was
// refused reuses the contacts already created rather than repeat them.

type Data = Record<string, unknown>;
const state = vi.hoisted(() => ({
  requests: [] as { path: string; method: string; input?: unknown }[],
  // Answers held back by path, released by the test.
  held: new Map<string, ((value: unknown) => void)[]>(),
  // The opportunity is refused this many times.
  refuse: 0,
  form: null as null | {
    initial: Data;
    onChange: (next: Data) => void;
  },
}));

const deal = {
  input: { name: 'Renewal', companyId: 'a1', contacts: [] },
  company: 'Orbit',
  companies: [{ id: 'a1', name: 'Orbit' }],
  people: [],
  duplicates: [],
  uncertain: [],
};

// The API as the dialog asks it: the capture, each company's match held
// back until the test releases it, new contacts, and the opportunity,
// refused as many times as the test says.
const api = (call: ApiCall): unknown => {
  const { method, path, json } = call;
  if (method === 'GET' && path === 'workspace') return undefined;
  state.requests.push({ path, method, input: json });
  if (path === 'opportunities/capture') return { data: { deal } };
  if (path === 'opportunities/matchCompany')
    return new Promise((resolve) => {
      const id = (json as { companyId: string }).companyId;
      state.held.set(id, [...(state.held.get(id) ?? []), resolve]);
    });
  if (path === 'contacts')
    return { data: { id: `c${String(state.requests.length)}` } };
  if (method === 'POST' && path === 'opportunities') {
    if (state.refuse > 0) {
      state.refuse -= 1;
      return Response.json({ error: { message: 'refused' } }, { status: 500 });
    }
    return { data: { id: 'o1' } };
  }
  return { data: {} };
};
// The form stands in for the record form: what it starts from, and its
// changes, are the test's, driven directly rather than typed into the real
// form (covered by crm-form.test.tsx).
vi.mock('../../client/components/crm/form.js', () => ({
  RecordForm: (props: { initial: Data; embedded: { onChange: never } }) => {
    state.form = { initial: props.initial, onChange: props.embedded.onChange };
    return <output data-testid='form'>{JSON.stringify(props.initial)}</output>;
  },
}));

const { OpportunityCaptureDialog } =
  await import('../../client/components/crm/opportunity-capture.js');

function renderCapture() {
  return renderCrm(
    <OpportunityCaptureDialog
      draft='Orbit wants to renew'
      onDraft={() => undefined}
      onClose={() => undefined}
      onForm={() => undefined}
    />,
    {
      api,
      // The currency's name falls back to its code (options.USD).
      strictTranslations: false,
      metadata: {
        assistant: true,
        agents: {},
        // No field the form must have: the test's form stands in for it.
        definitions: {
          ...crmMetadata().definitions,
          opportunities: {
            ...crmMetadata().definitions.opportunities,
            fields: [],
          },
        },
        settings: { ...crmMetadata().settings, currency: 'USD' },
      },
    },
  );
}

const form = (): Data =>
  JSON.parse(screen.getByTestId('form').textContent ?? '{}') as Data;
// Releases a company's match once its request has reached the API.
const answer = async (company: string, contacts: Data[]): Promise<void> => {
  await waitFor(() => expect(state.held.get(company)?.length).toBeTruthy());
  const resolve = state.held.get(company)?.shift();
  resolve?.({ data: { people: [], contacts, duplicates: [] } });
};

describe('new opportunity with the AI', () => {
  beforeEach(() => {
    state.requests = [];
    state.held = new Map();
    state.refuse = 0;
    state.form = null;
  });

  it('takes only the match for the company picked last, keeping edits made meanwhile', async () => {
    const user = userEvent.setup();
    await renderCapture();
    await user.click(
      await screen.findByRole('button', { name: text('leadCapture.organise') }),
    );
    await screen.findByTestId('form');
    const base = form();
    act(() => state.form?.onChange({ ...base, companyId: 'a2' }));
    act(() => state.form?.onChange({ ...form(), companyId: 'a3' }));
    act(() =>
      state.form?.onChange({ ...base, companyId: 'a3', name: 'Edited' }),
    );
    await answer('a3', [{ contactId: 'k3', role: 'buyer' }]);
    await answer('a2', [{ contactId: 'k2', role: 'buyer' }]);
    await waitFor(() =>
      expect(form()).toMatchObject({
        companyId: 'a3',
        name: 'Edited',
        contacts: [{ contactId: 'k3', role: 'buyer' }],
      }),
    );
  });

  it('keeps a contact added by hand while the new company was matched, and creates the opportunity with it', async () => {
    const user = userEvent.setup();
    await renderCapture();
    await user.click(
      await screen.findByRole('button', { name: text('leadCapture.organise') }),
    );
    await screen.findByTestId('form');
    act(() => state.form?.onChange({ ...form(), companyId: 'a2' }));
    // Picked by hand before the match came back.
    act(() =>
      state.form?.onChange({
        ...form(),
        contacts: [{ contactId: 'k9', role: 'buyer' }],
      }),
    );
    // The match finds nobody: it must not empty the contacts.
    await answer('a2', []);
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
    expect(form()).toMatchObject({
      companyId: 'a2',
      contacts: [{ contactId: 'k9', role: 'buyer' }],
    });
    await user.click(
      screen.getByRole('button', { name: text('dealCapture.create') }),
    );
    await waitFor(() =>
      expect(
        state.requests.find(
          (r) => r.method === 'POST' && r.path === 'opportunities',
        )?.input,
      ).toMatchObject({ contacts: [{ contactId: 'k9', role: 'buyer' }] }),
    );
  });

  it('creates a new contact once when creating again after a refusal', async () => {
    const user = userEvent.setup();
    state.refuse = 1;
    await renderCapture();
    await user.click(
      await screen.findByRole('button', { name: text('leadCapture.organise') }),
    );
    await screen.findByTestId('form');
    act(() =>
      state.form?.onChange({
        ...form(),
        contacts: [{ person: { name: 'Li Na' }, role: 'buyer' }],
      }),
    );
    const create = screen.getByRole('button', {
      name: text('dealCapture.create'),
    });
    await user.click(create);
    await waitFor(() => expect(create).not.toBeDisabled());
    await user.click(create);
    await waitFor(() =>
      expect(
        state.requests.filter(
          (r) => r.method === 'POST' && r.path === 'opportunities',
        ),
      ).toHaveLength(2),
    );
    expect(state.requests.filter((r) => r.path === 'contacts')).toHaveLength(1);
    const contacts = state.requests
      .filter((r) => r.method === 'POST' && r.path === 'opportunities')
      .map((r) => (r.input as { contacts: Data[] }).contacts);
    expect(contacts[1]).toEqual(contacts[0]);
  });
});
