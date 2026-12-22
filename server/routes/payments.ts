import type { Application } from '@nocobase/app-server/application';
import {
  apiErrorResponse,
  apiErrorResponses,
  apiValidator,
  dataResponse,
  describeRoute,
} from '@nocobase/app-server/router';
import type { Hono } from 'hono';
import { crmToken } from '../providers/crm/index.js';
import { toText } from '../providers/crm/schema.js';
import type { CrmEnv } from './context.js';
import { RecordParams, RecordSchemas } from './schemas/records.js';

// The payments' own operations: issuing the receipt sales document of one.
// Registered before the standard record methods.

export function registerPaymentRoutes(
  app: Application,
  router: Hono<CrmEnv>,
): void {
  const service = app.container.resolve(crmToken);

  // The receipt of a payment (CrmSalesDocuments.receipt): a sales document of
  // kind receipt whose total is what the payment received, linked back from
  // the payment. Sent again, it answers the receipt already issued.
  router.post(
    '/payments/:paymentId/receipt',
    describeRoute({
      tags: ['Payments'],
      summary: 'Issue a payment receipt',
      operationId: 'createPaymentReceipt',
      description:
        "Issues the receipt sales document of a payment: kind receipt, its currency the payment's, its one line and total the amount received, its company, contact and deal from the payment and the document it pays, its notes naming the payment and its bank slip number. The payment's `receiptId` names it. The reader must be able to update the payment and to create a sales document. Sent again, it answers the receipt already issued instead of creating another; a receipt deleted since leaves the payment free to get another.",
      responses: {
        '201': dataResponse(RecordSchemas.salesDocuments, 'The receipt.'),
        ...apiErrorResponses,
        '404': apiErrorResponse(
          404,
          'The payment does not exist or the reader may not see it.',
        ),
      },
    }),
    apiValidator('param', RecordParams.payments),
    async (c) => {
      const data = await service.createPaymentReceipt(
        c.get('actor'),
        toText(c.req.valid('param').paymentId),
      );
      return c.json({ data }, 201);
    },
  );
}
