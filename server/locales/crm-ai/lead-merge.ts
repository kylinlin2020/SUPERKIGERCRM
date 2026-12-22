// Words the merge of two leads (server/providers/crm/lead-merge.ts) reads;
// what it puts in front of the model is in texts/ (mergeLabels).

// The Chinese words at the end of a company's name that only say what kind
// of company it is (joint-stock limited, limited liability, limited, group,
// company), left off when two names are compared; the longer before the
// shorter that ends it.
export const companySuffixes: readonly string[] = [
  '股份有限公司',
  '有限责任公司',
  '有限公司',
  '集团',
  '公司',
];
