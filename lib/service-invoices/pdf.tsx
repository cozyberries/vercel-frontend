import React from "react";
import QRCode from "qrcode";
import { Document, Page, Text, View, renderToBuffer, type DocumentProps } from "@react-pdf/renderer";
import type { ServiceInvoiceView, TaxInvoiceView } from "./view";

import { Banners, Lines, PaymentBox, s } from "./pdf-shared";
import { ReimbursementDocument } from "./pdf-reimbursement";

/** Server-only. The monthly Cellstrat invoices: the GST tax invoice here, the reimbursement one in pdf-reimbursement.tsx. */
function ServiceInvoiceDocument({ v, qr }: { v: TaxInvoiceView; qr: string }) {
  return (
    <Document title={`Tax Invoice ${v.invoiceNo}`} author={v.supplier.name}>
      <Page size="A4" style={s.page}>
        <Banners cancelled={v.cancelled} draft={v.draft} />
        <Text style={s.heading}>TAX INVOICE</Text>
        <Text style={s.sub}>Original for Recipient</Text>

        <View style={s.grid}>
          <View style={[s.gridRow, s.cellBorderB]}>
            <View style={[s.cell, s.cellBorderR]}>
              <Text style={s.label}>SUPPLIER</Text>
              <Text style={s.name}>{v.supplier.name}</Text>
              <Lines lines={v.supplier.lines} />
              <Text><Text style={s.bold}>GSTIN: </Text>{v.supplier.gstin}</Text>
              <Text><Text style={s.bold}>State: </Text>{v.supplier.state}</Text>
              <Text><Text style={s.bold}>Contact: </Text>{v.supplier.contact}</Text>
            </View>
            <View style={s.cell}>
              <Text style={s.label}>INVOICE DETAILS</Text>
              <Text><Text style={s.bold}>Invoice No.: </Text>{v.invoiceNo}</Text>
              <Text><Text style={s.bold}>Invoice Date: </Text>{v.invoiceDate}</Text>
              <Text><Text style={s.bold}>Service Period: </Text>{v.servicePeriod}</Text>
              <Text><Text style={s.bold}>Place of Supply: </Text>{v.placeOfSupply}</Text>
              <Text style={s.bold}>Tax payable on reverse charge: No</Text>
              {v.replaces ? <Text>{v.replaces}</Text> : null}
            </View>
          </View>
          <View style={s.gridRow}>
            <View style={[s.cell, s.cellBorderR]}>
              <Text style={s.label}>BILL TO (RECIPIENT)</Text>
              <Text style={s.bold}>{v.buyer.legalName}</Text>
              <Lines lines={v.buyer.lines} />
              <Text><Text style={s.bold}>GSTIN: </Text>{v.buyer.gstin}</Text>
              <Text><Text style={s.bold}>State: </Text>{v.buyer.state}</Text>
            </View>
            <View style={s.cell}>
              <Text style={s.label}>KIND ATTENTION</Text>
              <Lines lines={v.buyer.attention} />
            </View>
          </View>
        </View>

        <View style={s.tableWrap}>
          <View style={s.th}>
            <Text style={s.cNo}>#</Text>
            <Text style={s.cDesc}>Description of Service</Text>
            <Text style={s.cSac}>SAC</Text>
            <Text style={s.cAmt}>Taxable Value (₹)</Text>
          </View>
          <View style={s.tr}>
            <Text style={s.cNo}>1</Text>
            <View style={s.cDesc}>
              <Text style={s.bold}>{v.line.title}</Text>
              <Text style={s.detail}>{v.line.detail}</Text>
            </View>
            <Text style={s.cSac}>{v.line.sac}</Text>
            <Text style={s.cAmt}>{v.line.taxable}</Text>
          </View>
          {v.rows.map(([label, value]) => (
            <View key={label} style={s.sumRow}>
              <Text style={s.sumLabel}>{label}</Text>
              <Text style={s.sumAmt}>{value}</Text>
            </View>
          ))}
          <View style={[s.sumRow, s.totalRow]}>
            <Text style={s.sumLabel}>Total Invoice Value</Text>
            <Text style={s.sumAmt}>{v.total}</Text>
          </View>
          <Text style={s.words}><Text style={s.bold}>Amount in words: </Text>{v.amountInWords}</Text>
        </View>

        <PaymentBox p={v.payment} qr={qr} />

        <Text style={s.declTitle}>Declaration</Text>
        <Text style={s.decl}>We declare that this invoice shows the actual price of the services described and that all particulars are true and correct.</Text>
      </Page>
    </Document>
  );
}

/** The document element for a view; exported so tests can read the copy without parsing a PDF. */
export function serviceInvoiceElement(view: ServiceInvoiceView, qr: string): React.ReactElement<DocumentProps> {
  switch (view.kind) {
    case "reimbursement":
      return <ReimbursementDocument v={view} qr={qr} />;
    case "tax":
      return <ServiceInvoiceDocument v={view} qr={qr} />;
    default: {
      const never: never = view;
      throw new Error(`Unknown invoice kind: ${JSON.stringify(never)}`);
    }
  }
}

export async function renderServiceInvoicePdf(view: ServiceInvoiceView): Promise<Buffer> {
  // The static merchant QR, no amount: the payer types it.
  const qr = await QRCode.toDataURL(view.payment.qrPayload, { margin: 0, width: 400 });
  return renderToBuffer(serviceInvoiceElement(view, qr));
}
