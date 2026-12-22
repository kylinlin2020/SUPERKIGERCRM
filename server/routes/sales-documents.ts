import type { Application } from '@nocobase/app-server/application';
import {
  apiErrorResponse,
  apiErrorResponses,
  apiValidator,
  dataResponse,
  describeRoute,
  executeIdempotentMutation,
} from '@nocobase/app-server/router';
import type { Hono } from 'hono';
import { z } from 'zod';
import { crmToken } from '../providers/crm/index.js';
import { PRINT_LOCALES } from '../providers/crm/sales-document-print.js';
import { withNumberRetry } from '../providers/crm/sales-documents.js';
import {
  salesDocumentKinds,
  toText,
  type CrmRecord,
} from '../providers/crm/schema.js';
import { agentReadOptOut, type CrmEnv } from './context.js';
import { RecordParams, RecordSchemas } from './schemas/records.js';

// The sales documents' own operations: the printable page of a quotation
// or a proforma invoice, submitting one for approval, and shipping a
// delivery note. Registered before the standard record methods.

const PrintQuery = z.object({
  // Every language the application offers (server/locales/index.ts); an
  // unknown one is refused.
  lang: z.enum(PRINT_LOCALES).optional().meta({
    description:
      "The labels' language; the application's language when left out.",
  }),
});

// What a conversion makes: a document of the target kind
// (salesDocumentConversions in providers/crm/schema.ts decides which
// conversions are allowed, and the service refuses the rest).
const ConvertInput = z.object({
  kind: z.enum(salesDocumentKinds).meta({
    description: 'The kind of document to create from this one.',
  }),
});

export function registerSalesDocumentRoutes(
  app: Application,
  router: Hono<CrmEnv>,
): void {
  const service = app.container.resolve(crmToken);

  router.get(
    '/salesDocuments/:salesDocumentId/print',
    describeRoute({
      ...agentReadOptOut(
        "The printable page is for a person's browser; an agent reads the document through the crm commands.",
      ),
      tags: ['SalesDocuments'],
      summary: 'Print a sales document',
      operationId: 'printSalesDocument',
      description:
        "A quotation or a proforma invoice as one complete printable HTML page (A4, its styles inline) for a reader who may read it: its number, dates, customer company and contact, opportunity, lines, subtotal, discount, tax and total with the currency, notes, terms and the saved exchange rate. The company, contact and opportunity are shown only while the reader may read them too. `lang` picks the labels' language.",
      responses: {
        '200': {
          description: 'The printable page.',
          content: {
            'text/html': { schema: { type: 'string' } },
          },
        },
        ...apiErrorResponses,
        '404': apiErrorResponse(
          404,
          'The sales document does not exist or the reader may not see it.',
        ),
      },
    }),
    apiValidator('param', RecordParams.salesDocuments),
    apiValidator('query', PrintQuery),
    async (c) => {
      const html = await service.printSalesDocument(
        c.get('actor'),
        toText(c.req.valid('param').salesDocumentId),
        {
          lang: c.req.valid('query').lang,
          defaultLocale: app.config?.get<{ defaultLocale?: string }>('i18n')
            ?.defaultLocale,
        },
      );
      return c.body(html, 200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'private, no-store',
      });
    },
  );

  // The same document as a PDF: what the printable page shows, laid out on
  // the server (sales-document-pdf.ts) for whoever wants a file rather than
  // a browser print.
  router.get(
    '/salesDocuments/:salesDocumentId/print.pdf',
    describeRoute({
      ...agentReadOptOut(
        "The PDF is for a person's browser; an agent reads the document through the crm commands.",
      ),
      tags: ['SalesDocuments'],
      summary: 'Print a sales document as PDF',
      operationId: 'printSalesDocumentPdf',
      description:
        "A quotation, a proforma invoice or a packing list as an A4 PDF for a reader who may read it: the same number, dates, parties, lines, totals, notes, terms and saved exchange rate as the printable page, in an embedded CJK font. `lang` picks the labels' language.",
      responses: {
        '200': {
          description: 'The PDF.',
          content: {
            'application/pdf': { schema: { type: 'string', format: 'binary' } },
          },
        },
        ...apiErrorResponses,
        '404': apiErrorResponse(
          404,
          'The sales document does not exist or the reader may not see it.',
        ),
      },
    }),
    apiValidator('param', RecordParams.salesDocuments),
    apiValidator('query', PrintQuery),
    async (c) => {
      const { filename, buffer } = await service.printSalesDocumentPdf(
        c.get('actor'),
        toText(c.req.valid('param').salesDocumentId),
        {
          lang: c.req.valid('query').lang,
          defaultLocale: app.config?.get<{ defaultLocale?: string }>('i18n')
            ?.defaultLocale,
        },
      );
      // An ASCII fallback for old clients, then the real name.
      const ascii = filename
        .replace(/[^\x20-\x7e]/g, '_')
        .replace(/["\\]/g, '_');
      return c.body(new Uint8Array(buffer), 200, {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
        'Cache-Control': 'private, no-store',
      });
    },
  );

  // The approval a document is submitted for (CrmSalesDocuments.submitApproval):
  // a write, so no agent run may call it (crmGuard); the person's own read
  // access to the document and the approvals' create permission decide it.
  router.post(
    '/salesDocuments/:salesDocumentId/submitApproval',
    describeRoute({
      tags: ['SalesDocuments'],
      summary: 'Submit a sales document for approval',
      operationId: 'submitSalesDocumentApproval',
      description:
        "Creates an approval for the document's opportunity, about its discount when it gives one and otherwise its payment terms, sent to the approver the approval rule names. The reader must be able to read the document and to create an approval, which needs edit access to its opportunity; the document must be linked to one, must not be expired or past its validity date, and must not already have an approval waiting: a repeat submission answers with the waiting one instead of creating another. An optional `Idempotency-Key` header (of the form `<milliseconds>.<uuid>`) makes a retry answer from its receipt as well.",
      responses: {
        '201': dataResponse(RecordSchemas.approvals, 'The approval created.'),
        ...apiErrorResponses,
        '400': apiErrorResponse(
          400,
          'The document is not linked to an opportunity (`REQUIRED`), no approver may take it (`INVALID_APPROVER`), or it is expired or past its validity date (`INVALID_INPUT`).',
        ),
        '404': apiErrorResponse(
          404,
          'The sales document does not exist or the reader may not see it.',
        ),
        '409': apiErrorResponse(
          409,
          'The document is already settled (`APPROVAL_LOCKED`), or the operation key belongs to another request (`OPERATION_CONFLICT`).',
        ),
      },
    }),
    apiValidator('param', RecordParams.salesDocuments),
    async (c) => {
      const actor = c.get('actor');
      const id = toText(c.req.valid('param').salesDocumentId);
      const key = c.req.header('Idempotency-Key');
      if (!key)
        return c.json(
          { data: await service.submitSalesDocumentApproval(actor, id) },
          201,
        );
      // The same operation key sent again answers from its receipt, not by
      // running the submission twice (server/providers/submission.ts keeps
      // the receipts for the standard writes; this action opts in). The
      // actor is prepared before the receipt's transaction, as
      // CrmService.mutate prepares it, and its after-commit work runs once
      // that transaction has committed.
      const afterCommit: (() => Promise<void>)[] = [];
      const prepared = await service.prepareActor(actor, (work) =>
        afterCommit.push(work),
      );
      const { data } = await executeIdempotentMutation({
        connection: service.database.connection(),
        key,
        principal: `${toText(app.appName) || 'crm'}:${actor.id}`,
        operation: 'crm.salesDocuments.submitApproval',
        input: { salesDocumentId: id },
        // Both check what the person may do now, the replay included: the
        // receipt answers the result, not the permission.
        authorize: async () => {
          await service.get(actor, 'salesDocuments', id);
        },
        authorizeReplay: async () => {
          await service.get(actor, 'salesDocuments', id);
        },
        execute: async (transaction) => {
          prepared.transaction = transaction;
          return service.submitSalesDocumentApproval(prepared, id, transaction);
        },
      });
      for (const work of afterCommit) await work();
      return c.json({ data }, 201);
    },
  );

  // Shipping a delivery note (CrmSalesDocuments.ship): a write, so no agent
  // run may call it (crmGuard). The reader's update access to the document
  // decides it, and the products its lines name are read by the server.
  router.post(
    '/salesDocuments/:salesDocumentId/ship',
    describeRoute({
      tags: ['SalesDocuments'],
      summary: 'Ship a sales document',
      operationId: 'shipSalesDocument',
      description:
        "Takes the goods of a delivery note out of stock, once: every line must name a product (`productId`), the quantities of the same product on several lines are added up, and each product's stock is checked and reduced in one transaction, the product rows locked in id order. The document's `stockMovedAt` records when it shipped; a document that shipped already is answered as it is and takes nothing more. The reader must be able to update the document. An optional `Idempotency-Key` header (of the form `<milliseconds>.<uuid>`) makes a retry answer from its receipt as well.",
      responses: {
        '200': dataResponse(
          RecordSchemas.salesDocuments,
          'The shipped document.',
        ),
        ...apiErrorResponses,
        '400': apiErrorResponse(
          400,
          'The document is not a delivery note (`kind`), or a line names no product, has no positive quantity or names a product with too little stock (`items`; the metadata names the product, what is needed and what is available).',
        ),
        '404': apiErrorResponse(
          404,
          'The sales document does not exist or the reader may not see it.',
        ),
        '409': apiErrorResponse(
          409,
          'The operation key belongs to another request (`OPERATION_CONFLICT`).',
        ),
      },
    }),
    apiValidator('param', RecordParams.salesDocuments),
    async (c) => {
      const actor = c.get('actor');
      const id = toText(c.req.valid('param').salesDocumentId);
      const key = c.req.header('Idempotency-Key');
      if (!key)
        return c.json({ data: await service.shipSalesDocument(actor, id) });
      // The same operation key sent again answers from its receipt, not by
      // shipping twice (server/providers/submission.ts keeps the receipts
      // for the standard writes; this action opts in). The actor is prepared
      // before the receipt's transaction, as CrmService.mutate prepares it.
      const prepared = await service.prepareActor(actor);
      const { data } = await executeIdempotentMutation<CrmRecord>({
        connection: service.database.connection(),
        key,
        principal: `${toText(app.appName) || 'crm'}:${actor.id}`,
        operation: 'crm.salesDocuments.ship',
        input: { salesDocumentId: id },
        // Both check what the person may do now, the replay included: the
        // receipt answers the result, not the permission.
        authorize: async () => {
          await service.get(actor, 'salesDocuments', id, undefined, 'update');
        },
        authorizeReplay: async (result) => {
          await service.get(
            actor,
            'salesDocuments',
            toText(result.id),
            undefined,
            'update',
          );
        },
        execute: async (transaction) => {
          prepared.transaction = transaction;
          return service.shipSalesDocument(prepared, id, transaction);
        },
      });
      return c.json({ data });
    },
  );

  // The document a conversion makes (CrmSalesDocuments.convert): a draft of
  // the target kind, numbered again, owned by the reader. It is a write, so
  // no agent run may call it; the person's read access to the source and
  // their create access to the documents decide it.
  router.post(
    '/salesDocuments/:salesDocumentId/convert',
    describeRoute({
      tags: ['SalesDocuments'],
      summary: 'Convert a sales document',
      operationId: 'convertSalesDocument',
      description:
        "Creates a new draft document of the target kind from this one: its company, contact, opportunity, currency, exchange rate, lines (with their products, customs codes, cartons and weights), notes, terms, country of origin, shipment details, validity date and expected ship date are copied (the lines are checked again as the target kind checks them), while the new document is numbered again, starts as a draft and is owned by the reader. Only these conversions are allowed: a quotation to a sales order, a proforma invoice or a commercial invoice; a proforma invoice to a sales order or a commercial invoice; a sales order to a delivery note, a commercial invoice or a packing list; a commercial invoice to a packing list; a delivery note to a commercial invoice. The source's approval, received amount and payment status are not copied. The reader must be able to read the source and to create sales documents. An optional `Idempotency-Key` header (of the form `<milliseconds>.<uuid>`) makes a retry answer with the same document.",
      responses: {
        '201': dataResponse(
          RecordSchemas.salesDocuments,
          'The document created.',
        ),
        ...apiErrorResponses,
        '400': apiErrorResponse(
          400,
          'The source kind cannot become the target kind (`INVALID_INPUT`, the field `kind`).',
        ),
        '404': apiErrorResponse(
          404,
          'The sales document does not exist or the reader may not see it.',
        ),
        '409': apiErrorResponse(
          409,
          'The operation key belongs to another request (`OPERATION_CONFLICT`).',
        ),
      },
    }),
    apiValidator('param', RecordParams.salesDocuments),
    apiValidator('json', ConvertInput),
    async (c) => {
      const actor = c.get('actor');
      const id = toText(c.req.valid('param').salesDocumentId);
      const { kind } = c.req.valid('json');
      const key = c.req.header('Idempotency-Key');
      if (!key)
        return c.json(
          { data: await service.convertSalesDocument(actor, id, kind) },
          201,
        );
      // The same operation key sent again answers from its receipt, not by
      // converting twice (server/providers/submission.ts keeps the receipts
      // for the standard writes; this action opts in). The actor is prepared
      // before the receipt's transaction, as CrmService.mutate prepares it,
      // and its after-commit work runs once that transaction has committed.
      //
      // The conversion numbers its document from the highest of its kind that
      // day: two at once may take the same number, which the unique index
      // refuses. A failed attempt keeps nothing (the receipt is committed
      // with the business write), so the whole operation is tried again,
      // reading the committed number and taking the next (withNumberRetry,
      // sales-documents.ts).
      const { data } = await withNumberRetry(async () => {
        const afterCommit: (() => Promise<void>)[] = [];
        const prepared = await service.prepareActor(actor, (work) =>
          afterCommit.push(work),
        );
        const result = await executeIdempotentMutation<CrmRecord>({
          connection: service.database.connection(),
          key,
          principal: `${toText(app.appName) || 'crm'}:${actor.id}`,
          operation: 'crm.salesDocuments.convert',
          input: { salesDocumentId: id, kind },
          // Both check what the person may do now, the replay included: the
          // receipt answers the result, not the permission.
          authorize: async () => {
            await service.get(actor, 'salesDocuments', id);
          },
          authorizeReplay: async (result) => {
            await service.get(actor, 'salesDocuments', id);
            await service.get(actor, 'salesDocuments', result.id);
          },
          execute: async (transaction) => {
            prepared.transaction = transaction;
            return service.convertSalesDocument(
              prepared,
              id,
              kind,
              transaction,
            );
          },
        });
        for (const work of afterCommit) await work();
        return result;
      });
      return c.json({ data }, 201);
    },
  );
}
