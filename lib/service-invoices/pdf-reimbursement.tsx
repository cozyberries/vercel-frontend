import React from "react";
import { Document, Page, Text, View } from "@react-pdf/renderer";
import { Banners, Lines, PaymentBox, s } from "./pdf-shared";
import type { ReimbursementInvoiceView } from "./view";

/** Server-only. Reimbursement of expenses at actuals: no GST, no state lines, items numbered across sections. */
export function ReimbursementDocument({ v, qr }: { v: ReimbursementInvoiceView; qr: string }) {
  return (
    <Document title={`Reimbursement Invoice ${v.invoiceNo}`} author={v.from.name}>
      <Page size="A4" style={s.page}>
        <Banners cancelled={v.cancelled} draft={v.draft} />
        <Text style={s.heading}>REIMBURSEMENT INVOICE</Text>
        <Text style={s.sub}>Reimbursement of expenses at actuals · No GST charged</Text>

        <View style={s.grid}>
          <View style={[s.gridRow, s.cellBorderB]}>
            <View style={[s.cell, s.cellBorderR]}>
              <Text style={s.label}>FROM</Text>
              <Text style={s.name}>{v.from.name}</Text>
              <Lines lines={v.from.lines} />
              <Text><Text style={s.bold}>GSTIN: </Text>{v.from.gstin}</Text>
              <Text><Text style={s.bold}>Contact: </Text>{v.from.contact}</Text>
            </View>
            <View style={s.cell}>
              <Text style={s.label}>INVOICE DETAILS</Text>
              <Text><Text style={s.bold}>Invoice No.: </Text>{v.invoiceNo}</Text>
              <Text><Text style={s.bold}>Invoice Date: </Text>{v.invoiceDate}</Text>
              <Text><Text style={s.bold}>Period: </Text>{v.period}</Text>
              {v.replaces ? <Text>{v.replaces}</Text> : null}
            </View>
          </View>
          <View style={s.gridRow}>
            <View style={[s.cell, s.cellBorderR]}>
              <Text style={s.label}>TO</Text>
              <Text style={s.bold}>{v.to.legalName}</Text>
              <Lines lines={v.to.lines} />
              <Text><Text style={s.bold}>GSTIN: </Text>{v.to.gstin}</Text>
            </View>
            <View style={s.cell}>
              <Text style={s.label}>KIND ATTENTION</Text>
              <Lines lines={v.to.attention} />
            </View>
          </View>
        </View>

        <View style={s.tableWrap}>
          <View style={s.th}>
            <Text style={s.rNo}>#</Text>
            <Text style={s.rDesc}>Description</Text>
            <Text style={s.rAmt}>Amount (₹)</Text>
          </View>
          {v.sections.map((sec, i) => (
            <View key={`${i}-${sec.heading}`}>
              <Text style={s.secRow}>{sec.heading}</Text>
              {sec.items.map((it) => (
                <View key={it.no} style={s.tr}>
                  <Text style={s.rNo}>{it.no}</Text>
                  <Text style={s.rDesc}>{it.description}</Text>
                  <Text style={s.rAmt}>{it.amount}</Text>
                </View>
              ))}
            </View>
          ))}
          <View style={[s.sumRow, s.totalRow]}>
            <Text style={s.sumLabel}>Total Amount</Text>
            <Text style={s.sumAmt}>{v.total}</Text>
          </View>
          <Text style={s.words}><Text style={s.bold}>Amount in words: </Text>{v.amountInWords}</Text>
        </View>

        <PaymentBox p={v.payment} qr={qr} />

        <Text style={s.declTitle}>Declaration</Text>
        <Text style={s.decl}>The amounts above are reimbursements of expenses incurred on behalf of the recipient, claimed at actual cost.</Text>
      </Page>
    </Document>
  );
}
