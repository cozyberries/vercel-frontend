import type { ServiceInvoice } from "./types";

/** Invoice 16 as seeded (November 2026). */
export function invoice16(over: Partial<ServiceInvoice> = {}): ServiceInvoice {
  return {
    id: "44444444-4444-4444-8444-444444444444",
    invoiceNumber: 16,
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
