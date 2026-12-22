import type { DemoTrade } from './types.js';

// The trade records' text in English (demo-trade.ts holds the figures and
// the order of every list).
export const enTrade: DemoTrade = {
  products: [
    {
      name: 'Loomstack Edge Appliance R3',
      description:
        'An edge server with Loomstack Enterprise preinstalled, made for on-site deployments at factories and stores: it keeps working offline and syncs when the network returns.',
    },
    {
      name: 'Loomstack Rugged Tablet 10"',
      description:
        'A rugged tablet for shop floors and warehouses, IP65, for scanning, photos and offline forms.',
    },
    {
      name: 'Loomstack 2D Scanner',
      description:
        'A wired 2D imager scanner with USB-C, for the QR codes on materials and equipment.',
    },
    {
      name: 'Loomstack Industrial Gateway G2',
      description:
        'An industrial gateway collecting PLC and meter data: 4 x RS-485, 2 x Ethernet and a 4G backup link.',
    },
    {
      name: 'Loomstack Enterprise Licence (annual)',
      description:
        'An annual Enterprise licence for up to 500 named users, including private deployment and audit logs.',
    },
    {
      name: 'Loomstack Edge Appliance R2 (end of sale)',
      description:
        'The previous edge server: no longer sold, still under support for installed units.',
    },
  ],
  rates: {
    USD: {
      name: 'USD reference rate',
      note: 'PBOC central parity, as the day it is dated.',
    },
    CNY: {
      name: 'CNY reference rate',
      note: 'PBOC central parity, as the day it is dated.',
    },
    EUR: {
      name: 'EUR reference rate',
      note: 'PBOC central parity, as the day it is dated.',
    },
    JPY: {
      name: 'JPY reference rate',
      note: 'PBOC central parity, as the day it is dated.',
    },
    HKD: {
      name: 'HKD reference rate',
      note: "A commercial bank's quotation.",
    },
  },
  documents: [
    {
      notes:
        'Quotation for the pilot lines: one edge appliance, five tablets and two scanners, with the Enterprise licence for 500 users.\n\nThe price holds for 30 days; delivery is four weeks after the order is confirmed. The customer is comparing another platform vendor, so the licence and the first year of support are quoted together.',
      terms:
        'Payment: 30% with the order, the balance 30 days after acceptance.\nWarranty: 24 months on the hardware; the licence renews yearly.',
    },
    {
      notes:
        "Proforma invoice for the upgrade from Community to Professional. The 30% advance starts the delivery; the licence is issued within two working days of the payment.\n\nThe customer's finance team asked for the invoice before the contract is sealed, and the tax is shown at 13% VAT.",
      terms:
        "Payment: 30% in advance, the balance before shipment.\nBank details: as in the seller's profile.",
    },
    {
      notes:
        'Commercial invoice for the first shipment: two edge appliances, twenty tablets and ten scanners. The goods leave Shanghai for Hamburg; the container and the bill of lading are above.\n\nA discount of 4,000 was agreed for the volume, so the total is 240,000.',
      terms:
        'Payment: 60 days after the invoice date.\nIncoterms: CIF Hamburg.',
      shipping: {
        portOfLoading: 'Shanghai',
        portOfDestination: 'Hamburg',
        vessel: 'COSCO HARMONY V.024E',
        blNumber: 'COSU6123456789',
        containerNo: 'TCLU1234567',
        shippingMarks: 'LS/SE-2026-014\nHAMBURG\nC/NO. 1-5\nMADE IN CHINA',
      },
    },
    {
      notes:
        'Packing list for the first shipment, under the commercial invoice. Five cartons on three pallets: 63.5 kg gross and 52 kg net in all.\n\nCheck the cartons against the marks above on arrival; the tablets are in anti-static bags.',
      terms: 'Handling: keep dry, no stacking over three cartons.',
      shipping: {
        portOfLoading: 'Shanghai',
        portOfDestination: 'Hamburg',
        vessel: 'COSCO HARMONY V.024E',
        blNumber: 'COSU6123456789',
        containerNo: 'TCLU1234567',
        shippingMarks: 'LS/SE-2026-014\nHAMBURG\nC/NO. 1-5\nMADE IN CHINA',
      },
    },
    {
      notes:
        "Contract for the dealer collaboration platform: ten gateways and five tablets, with ten days of configuration.\n\nThe service scope follows Appendix A; the acceptance criteria were agreed with the customer's IT department, and the payment milestones are in clause 6.",
      terms:
        "Payment: 30% on signing, 40% at go-live, 30% on acceptance.\nDisputes are settled by arbitration in the customer's city.",
    },
    {
      notes:
        "Sales order confirming the quotation. The licence key and the hardware ship together; the customer's site is ready for installation on the agreed date.",
      terms:
        'Payment: 30% with the order, the balance 30 days after acceptance.\nDelivery: four weeks after the order.',
      shipping: {
        portOfLoading: 'Shanghai',
        portOfDestination: 'Rotterdam',
        vessel: 'EVER GLORY V.118W',
        blNumber: 'EGLV142600123456',
        containerNo: 'EGHU9876543',
        shippingMarks: 'LS/SE-2026-021\nROTTERDAM\nC/NO. 1-4\nMADE IN CHINA',
      },
    },
    {
      notes:
        'Commercial invoice for the second shipment: the same hardware as the order, with a discount of 6,400 for the early payment agreed with finance. The total is 200,000.',
      terms:
        'Payment: 60 days after the invoice date.\nIncoterms: CIF Rotterdam.',
      shipping: {
        portOfLoading: 'Shanghai',
        portOfDestination: 'Rotterdam',
        vessel: 'EVER GLORY V.118W',
        blNumber: 'EGLV142600123456',
        containerNo: 'EGHU9876543',
        shippingMarks: 'LS/SE-2026-021\nROTTERDAM\nC/NO. 1-4\nMADE IN CHINA',
      },
    },
    {
      notes:
        'Packing list for the second shipment. Four cartons on one pallet: 25.5 kg gross and 21 kg net.\n\nThe pallet number is on the marks; the scanners are packed separately.',
      shipping: {
        portOfLoading: 'Shanghai',
        portOfDestination: 'Rotterdam',
        vessel: 'EVER GLORY V.118W',
        blNumber: 'EGLV142600123456',
        containerNo: 'EGHU9876543',
        shippingMarks: 'LS/SE-2026-021\nROTTERDAM\nC/NO. 1-4\nMADE IN CHINA',
      },
    },
    {
      notes:
        "Delivery note for the equipment the customer's Hangzhou branch ordered: one gateway and five tablets.\n\nReceived by the customer's IT manager; the invoice is issued separately.",
      terms: 'Please check the quantities and serial numbers when receiving.',
      shipping: {
        portOfLoading: 'Shanghai',
        portOfDestination: 'Ningbo',
        vessel: 'XIN MING ZHOU 88 V.2601',
        blNumber: 'XMHZ2601122',
        containerNo: 'CBHU7654321',
        shippingMarks: 'INTIME HANGZHOU\nC/NO. 1-3',
      },
    },
    {
      notes:
        'Certificate of origin for the goods listed, made in China.\n\nThe exporter is the seller named above; the consignee is the buyer on the commercial invoice.',
      originCountry: 'China',
      shipping: {
        portOfLoading: 'Shanghai',
        portOfDestination: 'Rotterdam',
        vessel: 'EVER GLORY V.118W',
        blNumber: 'EGLV142600123456',
        containerNo: 'EGHU9876543',
        shippingMarks: 'LS/SE-2026-021\nROTTERDAM\nC/NO. 1-4\nMADE IN CHINA',
      },
    },
    {
      notes:
        "Receipt for the first payment of 150,000 received against the commercial invoice.\n\nIssued at the customer's request; the remaining balance is due 60 days after the invoice.",
    },
  ],
  payments: [
    {
      name: 'First payment for the commercial invoice',
      notes:
        'Received by bank transfer; the customer asked for a receipt document.',
    },
    {
      name: 'Balance under the letter of credit',
      notes:
        "The balance settled under the letter of credit; the bank charges are the buyer's.",
    },
    {
      name: 'Early payment for the second invoice',
      notes: 'Paid early to keep the 6,400 discount agreed with finance.',
    },
  ],
  documentProfile: {
    companyName: 'Loomstack Inc.',
    companyAddress: '100 Hudson Street, New York, NY 10013',
    companyPhone: '+1 212 555 0170',
    companyEmail: 'sales@loomstack.example',
    bankName: 'Meridian Trade Bank, New York',
    bankAccountName: 'Loomstack Inc.',
    bankAccountNumber: '4002 1188 7765 001',
    bankSwift: 'MRTDUS33',
  },
};
