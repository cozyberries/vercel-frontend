import type { ServiceInvoice } from "./types";

/** The November 2026 tax invoice as renumbered: CBS/26-27/0003, replaces 16. */
export function invoice16(over: Partial<ServiceInvoice> = {}): ServiceInvoice {
  return {
    id: "44444444-4444-4444-8444-444444444444",
    kind: "tax",
    invoiceNumber: "CBS/26-27/0003",
    replaces: { number: "16", date: "2026-11-30" },
    items: [],
    serviceMonth: "2026-11",
    invoiceDate: "2026-11-30",
    periodFrom: "2026-11-01",
    periodTo: "2026-11-30",
    title: "Reflexity AI – Architecture and Development",
    detail: "Technical services (IT design and development) for November 2026",
    sac: "998314",
    ratePercent: 18,
    taxablePaise: 15000000,
    cgstPaise: 1350000,
    sgstPaise: 1350000,
    igstPaise: 0,
    totalPaise: 17700000,
    buyer: {
      legalName: "CELLSTRAT INFORMATION SYSTEMS PVT LTD",
      gstin: "29AALCC1242J1ZK",
      addressLines: ["WeWork Vaishnavi Signature, Outer Ring Road,", "Bellandur, Bangalore 560103", "Karnataka, India"],
      stateCode: "29",
      stateName: "Karnataka",
      attention: ["Vishal Singhal", "Vivek Singhal"],
    },
    status: "issued",
    cancelledAt: null,
    cancelReason: null,
    createdAt: "2026-11-30T10:00:00Z",
    ...over,
  };
}

/** The reimbursement invoice for October 2026: CBE/26-27/0002, replaces R10, three items. */
export function reimbursementFixture(over: Partial<ServiceInvoice> = {}): ServiceInvoice {
  return invoice16({
    id: "55555555-5555-4555-8555-555555555555",
    kind: "reimbursement",
    invoiceNumber: "CBE/26-27/0002",
    serviceMonth: "2026-10",
    invoiceDate: "2026-10-31",
    periodFrom: "2026-10-01",
    periodTo: "2026-10-31",
    title: "Reimbursement of expenses",
    detail: "Expenses at actual cost for October 2026",
    sac: null,
    ratePercent: 0,
    taxablePaise: 524500,
    cgstPaise: 0,
    sgstPaise: 0,
    igstPaise: 0,
    totalPaise: 524500,
    replaces: { number: "R10", date: "2026-10-31" },
    items: [
      { position: 1, section: "Reflexity AI – In-person Meetup (26.10.2026)", description: "Fuel + Parking charges", amountPaise: 100000 },
      { position: 2, section: "VTPL Client Visit (28.10.2026)", description: "Lunch", amountPaise: 199500 },
      { position: 3, section: "VTPL Client Visit (28.10.2026)", description: "Fuel + Toll (₹2,000 + ₹250)", amountPaise: 225000 },
    ],
    ...over,
  });
}
