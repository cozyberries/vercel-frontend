import path from "node:path";
import React from "react";
import QRCode from "qrcode";
import { Document, Font, Image, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";
import type { ServiceInvoiceView } from "./view";

/**
 * Server-only. The monthly Cellstrat tax invoice. Noto Sans (OFL) is embedded because the built-in
 * PDF fonts have no ₹ glyph; the files are traced into the route via next.config.mjs.
 */
const fontDir = path.join(process.cwd(), "lib/service-invoices/fonts");
Font.register({
  family: "NotoSans",
  fonts: [
    { src: path.join(fontDir, "NotoSans-Regular.ttf") },
    { src: path.join(fontDir, "NotoSans-Bold.ttf"), fontWeight: 700 },
  ],
});
Font.registerHyphenationCallback((word) => [word]);

const BORDER = "#cfcfcf";
const s = StyleSheet.create({
  page: { paddingTop: 44, paddingHorizontal: 50, paddingBottom: 40, fontFamily: "NotoSans", fontSize: 9, lineHeight: 1.12, color: "#111" },
  banner: { textAlign: "center", color: "#b91c1c", fontWeight: 700, fontSize: 14, borderWidth: 1.5, borderColor: "#b91c1c", paddingVertical: 4, marginBottom: 10 },
  heading: { textAlign: "center", fontSize: 17, fontWeight: 700, lineHeight: 1.3 },
  sub: { textAlign: "center", fontSize: 7, lineHeight: 1.3, color: "#666", marginTop: 1, marginBottom: 14 },
  grid: { borderWidth: 0.75, borderColor: BORDER },
  gridRow: { flexDirection: "row" },
  cell: { width: "50%", padding: 5 },
  cellBorderR: { borderRightWidth: 0.75, borderRightColor: BORDER },
  cellBorderB: { borderBottomWidth: 0.75, borderBottomColor: BORDER },
  label: { fontSize: 6.5, color: "#666", fontWeight: 700, marginBottom: 2 },
  name: { fontSize: 11, fontWeight: 700, lineHeight: 1.2 },
  bold: { fontWeight: 700 },
  tableWrap: { marginTop: 26, borderWidth: 0.75, borderColor: BORDER },
  th: { flexDirection: "row", backgroundColor: "#efefef", borderBottomWidth: 0.75, borderBottomColor: BORDER, fontWeight: 700 },
  tr: { flexDirection: "row", borderBottomWidth: 0.75, borderBottomColor: BORDER },
  cNo: { width: "6%", padding: 5 },
  cDesc: { width: "58%", padding: 5, borderLeftWidth: 0.75, borderLeftColor: BORDER },
  cSac: { width: "14%", padding: 5, borderLeftWidth: 0.75, borderLeftColor: BORDER },
  cAmt: { width: "22%", padding: 5, textAlign: "right", borderLeftWidth: 0.75, borderLeftColor: BORDER },
  detail: { fontSize: 7, color: "#555", marginTop: 2 },
  sumRow: { flexDirection: "row", justifyContent: "flex-end", borderBottomWidth: 0.75, borderBottomColor: BORDER },
  sumLabel: { width: "78%", padding: 5, textAlign: "right" },
  sumAmt: { width: "22%", padding: 5, textAlign: "right" },
  totalRow: { backgroundColor: "#efefef", fontWeight: 700 },
  words: { padding: 5 },
  payTitle: { marginTop: 24, marginBottom: 6, fontSize: 7, fontWeight: 700, color: "#555" },
  payBox: { flexDirection: "row", borderWidth: 0.75, borderColor: BORDER },
  payText: { width: "70%", padding: 10, justifyContent: "center", lineHeight: 1.2 },
  payQr: { width: "30%", padding: 8, alignItems: "center", borderLeftWidth: 0.75, borderLeftColor: BORDER },
  qr: { width: 90, height: 90 },
  qrCaption: { fontSize: 6, color: "#666", marginTop: 4 },
  declTitle: { marginTop: 28, fontWeight: 700 },
  decl: { marginTop: 2, fontSize: 8.5 },
});

const Lines = ({ lines }: { lines: string[] }) => (
  <>
    {lines.map((l, i) => (
      <Text key={`${i}-${l}`}>{l}</Text>
    ))}
  </>
);

function ServiceInvoiceDocument({ v, qr }: { v: ServiceInvoiceView; qr: string }) {
  return (
    <Document title={`Tax Invoice ${v.invoiceNo}`} author={v.supplier.name}>
      <Page size="A4" style={s.page}>
        {v.cancelled ? <Text style={s.banner}>CANCELLED</Text> : null}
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

        <Text style={s.payTitle}>PAYMENT DETAILS</Text>
        <View style={s.payBox}>
          <View style={s.payText}>
            <Text><Text style={s.bold}>Account Name: </Text>{v.payment.name}</Text>
            <Text><Text style={s.bold}>Account Number: </Text>{v.payment.number}</Text>
            <Text><Text style={s.bold}>Bank, Branch: </Text>{v.payment.bankBranch}</Text>
            <Text><Text style={s.bold}>IFSC Code: </Text>{v.payment.ifsc}</Text>
            <Text><Text style={s.bold}>UPI ID: </Text>{v.payment.upiId}</Text>
          </View>
          <View style={s.payQr}>
            <Image src={qr} style={s.qr} />
            <Text style={s.qrCaption}>Scan to pay with any UPI app</Text>
          </View>
        </View>

        <Text style={s.declTitle}>Declaration</Text>
        <Text style={s.decl}>We declare that this invoice shows the actual price of the services described and that all particulars are true and correct.</Text>
      </Page>
    </Document>
  );
}

export async function renderServiceInvoicePdf(view: ServiceInvoiceView): Promise<Buffer> {
  // The static merchant QR, no amount: the payer types it.
  const qr = await QRCode.toDataURL(view.payment.qrPayload, { margin: 0, width: 400 });
  return renderToBuffer(<ServiceInvoiceDocument v={view} qr={qr} />);
}
