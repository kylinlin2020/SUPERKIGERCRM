import { describe, expect, it } from 'vitest';
import { toApiError } from '../../../server/routes/errors.js';
import { Workspace } from '../../../server/routes/schemas/workspace.js';
import {
  findApiDocumentSchemaProblems,
  findUndeclaredApiRoutes,
  generateApiDocument,
} from '@nocobase/app-server/router';
import { request, router, startCrmServer } from '../../helpers/crm-server.js';

startCrmServer();

describe('CRM API document', () => {
  it('declares every route, each with its own operation and valid schemas', async () => {
    expect(findUndeclaredApiRoutes(router)).toEqual([]);
    const document = await generateApiDocument(router, {
      info: { title: 'CRM', version: 'test' },
    });
    expect(findApiDocumentSchemaProblems(document)).toEqual([]);
    const operations = Object.values(document.paths ?? {}).flatMap((item) =>
      Object.values(item ?? {}).flatMap((op) =>
        op && typeof op === 'object' && 'operationId' in op
          ? [String(op.operationId)]
          : [],
      ),
    );
    expect(new Set(operations).size).toBe(operations.length);
    const leads = document.paths?.['/api/leads/{leadId}'];
    expect(leads?.get?.operationId).toBe('getLead');
    expect(Object.keys(leads?.delete?.responses ?? {}).sort()).toEqual([
      '204',
      '400',
      '401',
      '403',
      '404',
      '500',
    ]);
    expect(
      document.paths?.['/api/leads/{leadId}/convert']?.post?.operationId,
    ).toBe('convertLead');
    // Tasks are neither exported nor imported.
    expect(document.paths?.['/api/tasks/export']).toBeUndefined();
    const numbers = document.paths?.['/api/whatsapp/numbers'];
    const number = document.paths?.['/api/whatsapp/numbers/{numberId}'];
    const send =
      document.paths?.['/api/whatsapp/conversations/{conversationId}/messages'];
    expect(numbers?.post?.responses).toHaveProperty('409');
    expect(number?.put?.responses).toHaveProperty('409');
    for (const responses of [
      number?.delete?.responses,
      send?.post?.responses,
    ]) {
      expect(responses).toHaveProperty('400');
      expect(responses).not.toHaveProperty('409');
    }
    const workspace = await (await request('/workspace', 'admin')).json();
    expect(Workspace.parse(workspace.data).whatsapp).toEqual({
      configured: false,
    });
  });

  it('validates signal and WhatsApp record ids before looking up records', async () => {
    const id = 'x'.repeat(37);
    for (const [path, method, body] of [
      [`/companies/${id}/signals`, 'GET'],
      [`/companies/${id}/signals/watch`, 'PUT', { watched: true }],
      [`/companies/${id}/signals/check`, 'POST'],
      [`/companies/${id}/signals/request`, 'POST'],
      [`/signals/${id}`, 'PATCH', { status: 'new' }],
      [`/leads/${id}/whatsappMessages`, 'GET'],
      [`/contacts/${id}/whatsappMessages`, 'GET'],
      [`/companies/${id}/whatsappMessages`, 'GET'],
      [`/opportunities/${id}/whatsappMessages`, 'GET'],
    ] as const) {
      const response = await request(path, 'admin', method, body);
      expect({ path, status: response.status }).toEqual({ path, status: 400 });
      expect(await response.json()).toMatchObject({
        error: { reason: 'INVALID_INPUT' },
      });
    }
  });

  it('rejects unknown fields in signal, approver and work agent requests', async () => {
    for (const [path, method, body] of [
      ['/companies/id/signals/watch', 'PUT', { watched: true }],
      ['/signals/id', 'PATCH', { status: 'new' }],
      [
        '/approverRule',
        'PUT',
        {
          roles: ['sales-manager'],
          users: [],
          revision: 0,
          requestId: 'extra',
        },
      ],
      ['/aiAgents/leads/setup', 'PUT', { model: null, instructions: null }],
    ] as const) {
      const response = await request(path, 'admin', method, {
        ...body,
        unknown: true,
      });
      expect({ path, status: response.status }).toEqual({ path, status: 400 });
      expect(await response.json()).toMatchObject({
        error: { reason: 'INVALID_INPUT' },
      });
    }
  });

  it('rejects malformed request JSON but leaves internal syntax errors to the server', async () => {
    const bad = await router.request('/signals/id', {
      method: 'PATCH',
      headers: { 'x-test-user': 'admin', 'Content-Type': 'application/json' },
      body: '{',
    });
    expect(bad.status).toBe(400);
    const internal = new SyntaxError('invalid persisted value');
    expect(toApiError(internal)).toBe(internal);
  });
});
