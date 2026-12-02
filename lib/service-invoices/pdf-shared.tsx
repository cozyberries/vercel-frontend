import path from "node:path";
import React from "react";
import { Font, Image, StyleSheet, Text, View } from "@react-pdf/renderer";

/**
 * Server-only. Styles and fonts shared by the Cellstrat tax and reimbursement invoices. Noto Sans (OFL) is
 * embedded because the built-in PDF fonts have no ₹ glyph; the files are traced into the route via next.config.mjs.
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

export const BORDER = "#cfcfcf";
export const s = StyleSheet.create({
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
  rNo: { width: "6%", padding: 5 },
  rDesc: { width: "74%", padding: 5, borderLeftWidth: 0.75, borderLeftColor: BORDER },
  rAmt: { width: "20%", padding: 5, textAlign: "right", borderLeftWidth: 0.75, borderLeftColor: BORDER },
  secRow: { padding: 5, fontWeight: 700, backgroundColor: "#f7f7f7", borderBottomWidth: 0.75, borderBottomColor: BORDER },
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
  replaces: { fontWeight: 700 },
  draftBanner: { textAlign: "center", lineHeight: 1.4, color: "#b45309", fontWeight: 700, fontSize: 14, borderWidth: 1.5, borderColor: "#b45309", paddingVertical: 4, marginBottom: 10 },
});

export const Lines = ({ lines }: { lines: string[] }) => (
  <>
    {lines.map((l, i) => (
      <Text key={`${i}-${l}`}>{l}</Text>
    ))}
  </>
);


export const Banners = ({ cancelled, draft }: { cancelled: boolean; draft: boolean }) => (
  <>
    {draft ? <Text style={s.draftBanner}>DRAFT – not issued</Text> : null}
    {cancelled ? <Text style={s.banner}>CANCELLED</Text> : null}
  </>
);

export const PaymentBox = ({ p, qr }: { p: { name: string; number: string; bankBranch: string; ifsc: string; upiId: string }; qr: string }) => (
  <>
    <Text style={s.payTitle}>PAYMENT DETAILS</Text>
    <View style={s.payBox}>
      <View style={s.payText}>
        <Text><Text style={s.bold}>Account Name: </Text>{p.name}</Text>
        <Text><Text style={s.bold}>Account Number: </Text>{p.number}</Text>
        <Text><Text style={s.bold}>Bank, Branch: </Text>{p.bankBranch}</Text>
        <Text><Text style={s.bold}>IFSC Code: </Text>{p.ifsc}</Text>
        <Text><Text style={s.bold}>UPI ID: </Text>{p.upiId}</Text>
      </View>
      <View style={s.payQr}>
        <Image src={qr} style={s.qr} />
        <Text style={s.qrCaption}>Scan to pay with any UPI app</Text>
      </View>
    </View>
  </>
);
