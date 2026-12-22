import type { ApiCall } from '@nocobase/app-testing/client';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useMetadata } from '../../client/components/crm/api.js';
import { UploadZone } from '../../client/components/crm/attachments.js';
import { renderCrm } from '../helpers/crm-client.js';

// The requests as sent, for the upload's form data, and the API's answers:
// the upload gives the new file's id, the record's update succeeds.
let requests: Request[] = [];
let failUpload = false;
const api = vi.fn(({ method, path }: ApiCall): unknown => {
  if (method === 'POST' && path === 'attachments/upload') {
    if (failUpload)
      return Response.json({ error: { message: 'nope' } }, { status: 500 });
    return { data: [{ id: 'new-file' }] };
  }
  if (method === 'PATCH' && path === 'leads/lead-1') return { data: true };
  return undefined;
});

beforeEach(() => {
  requests = [];
  failUpload = false;
  api.mockClear();
});

const calls = () => api.mock.calls.map(([call]) => call);
// The CRM's pages read the workspace; refreshing them after an upload
// reads it again.
const workspaceReads = () =>
  calls().filter((call) => call.method === 'GET' && call.path === 'workspace')
    .length;
function Page() {
  useMetadata();
  return null;
}

const file = (name: string): File =>
  new File(['name,amount\nA,1\n'], name, { type: 'text/csv' });

async function renderZone(busy = false) {
  const setBusy = vi.fn();
  const onError = vi.fn();
  await renderCrm(
    <>
      <Page />
      <UploadZone
        entity='leads'
        record={{ id: 'lead-1', attachments: ['old-file'] }}
        busy={busy}
        setBusy={setBusy}
        onError={onError}
      />
    </>,
    { api, onRequest: (request) => requests.push(request) },
  );
  await waitFor(() => expect(workspaceReads()).toBe(1));
  return { setBusy, onError, zone: await screen.findByRole('button') };
}

describe('UploadZone', () => {
  it('uploads dropped files and appends them to the record', async () => {
    const { setBusy, zone } = await renderZone();
    fireEvent.drop(zone, { dataTransfer: { files: [file('a.csv')] } });
    await waitFor(() => expect(workspaceReads()).toBe(2));
    const [upload, patch] = calls().filter((call) => call.path !== 'workspace');
    expect(upload).toMatchObject({
      method: 'POST',
      path: 'attachments/upload',
      query: { entity: 'leads' },
    });
    const sent = requests.find((request) =>
      request.url.includes('/attachments/upload'),
    );
    // One file part in the multipart body, read as sent: jsdom's File is
    // not the one Request.formData() parses back.
    const body = await sent!.text();
    expect(body.match(/name="file"/gu)).toHaveLength(1);
    expect(patch).toEqual({
      method: 'PATCH',
      path: 'leads/lead-1',
      json: { attachments: ['old-file', 'new-file'] },
    });
    expect(setBusy.mock.calls).toEqual([[true], [false]]);
  });

  it('highlights while a drag is over it and clears on leave', async () => {
    const { zone } = await renderZone();
    fireEvent.dragEnter(zone, { dataTransfer: { files: [] } });
    expect(zone.className).toContain('border-primary');
    fireEvent.dragLeave(zone);
    expect(zone.className).not.toContain('border-primary ');
  });

  it('uploads files picked through the hidden input', async () => {
    const { zone } = await renderZone();
    const input = zone.querySelector('input[type=file]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file('b.csv')] } });
    await waitFor(() => expect(workspaceReads()).toBe(2));
    expect(calls().find((call) => call.method === 'PATCH')?.json).toEqual({
      attachments: ['old-file', 'new-file'],
    });
  });

  it('reports a failed upload and does not touch the record', async () => {
    failUpload = true;
    const { onError, zone } = await renderZone();
    fireEvent.drop(zone, { dataTransfer: { files: [file('c.csv')] } });
    await waitFor(() => expect(onError).toHaveBeenCalled());
    expect(calls().filter((call) => call.path !== 'workspace')).toHaveLength(1);
    expect(workspaceReads()).toBe(1);
  });

  it('ignores drops while an upload is in flight', async () => {
    const { zone } = await renderZone(true);
    fireEvent.drop(zone, { dataTransfer: { files: [file('d.csv')] } });
    expect(calls().filter((call) => call.path !== 'workspace')).toEqual([]);
    expect(zone).toHaveAttribute('aria-disabled', 'true');
  });
});
