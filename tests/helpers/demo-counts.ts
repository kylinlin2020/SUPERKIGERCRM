// How many records of each kind the demo dataset holds, read from its
// content (server/providers/crm/demo-content/) rather than written down, so
// a test follows the dataset when it grows. Keyed by table, as the Demo Mode
// plugin's data status counts them. tests/logic/crm/demo-first-import.test.ts
// checks these against what an import actually creates.
import {
  demoContent,
  type DemoLanguage,
} from '../../server/providers/crm/demo-content/index.js';
import {
  demoExchangeRates,
  demoSalesDocuments,
} from '../../server/providers/crm/demo-trade.js';

export type DemoCounts = {
  readonly crmLeads: number;
  readonly crmCompanies: number;
  readonly crmContacts: number;
  readonly crmOpportunities: number;
  readonly crmApprovals: number;
  readonly crmProducts: number;
  readonly crmExchangeRates: number;
  readonly crmSalesDocuments: number;
  readonly crmPayments: number;
};

export function demoCounts(language: DemoLanguage): DemoCounts {
  const content = demoContent(language);
  const { hworld, gac, newHope } = content.projects;
  // The importer's projects: H World, GAC and New Hope are companies with
  // their people and deals (New Hope's expansion a second deal); SF
  // Express and H World arrive as leads. H World's third person is the buyer
  // the AI only proposes adding.
  const projectCompanies = [hworld, gac, newHope].length;
  const projectContacts =
    hworld.people.length - 1 + gac.people.length + newHope.people.length;
  const projectDeals = [hworld.deal, gac.deal, newHope.deal, newHope.expansion]
    .length;
  const projectLeads = ['sf', 'hworld'].length;
  return {
    crmLeads: content.leads.length + projectLeads,
    // The trade show's prospect is a company of its own.
    crmCompanies: content.companies.length + 1 + projectCompanies,
    // Two people at each of the dataset's companies.
    crmContacts: content.people.length * 2 + projectContacts,
    crmOpportunities: content.deals.length + projectDeals,
    // The dataset's own approvals, one each on H World's and GAC's deals,
    // and the two its sales documents were submitted for (demo-trade.ts).
    crmApprovals:
      Object.keys(content.approvals).length +
      2 +
      demoSalesDocuments.filter((document) => document.approval).length,
    // The trade records (demo-trade.ts): the catalog, the rate history, the
    // documents and the payments received.
    crmProducts: content.trade.products.length,
    crmExchangeRates: demoExchangeRates.length,
    crmSalesDocuments: content.trade.documents.length,
    crmPayments: content.trade.payments.length,
  };
}
