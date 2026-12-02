#!/usr/bin/env node
// Post-build guard: the /bill PDF route must ship pdfkit's built-in fonts.
//
// @react-pdf/renderer draws with pdfkit, which loads its standard fonts through
// package subpath imports (`require('#standard-fonts/Helvetica')`). Next's
// output file tracing cannot follow those, so without the explicit
// `outputFileTracingIncludes` entry in next.config.mjs the fonts are missing
// from the Vercel function and every bill link 500s with
// "Cannot find module …/pdfkit/js/standard-fonts/Helvetica.cjs".
// The Cellstrat service-invoice PDF route is checked the same way, and must also
// list its Noto Sans font files (read from disk at render time).
// Runs as `postbuild`, so a regression fails the build instead of production.
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

const CHECKS = [
  {
    label: "/bill",
    trace: ".next/server/app/bill/[orderId]/[sig]/route.js.nft.json",
    standardFonts: ["Helvetica.cjs", "HelveticaBold.cjs"],
    extra: [],
  },
  {
    label: "service-invoice PDF",
    trace: ".next/server/app/api/admin/services/invoices/[id]/pdf/route.js.nft.json",
    standardFonts: ["Helvetica.cjs", "HelveticaBold.cjs"],
    extra: [
      "lib/service-invoices/fonts/NotoSans-Regular.ttf",
      "lib/service-invoices/fonts/NotoSans-Bold.ttf",
    ],
  },
];

let failed = false;
for (const { label, trace, standardFonts, extra } of CHECKS) {
  if (!existsSync(trace)) {
    console.error(`check-bill-trace: ${trace} not found — did the build emit the ${label} route?`);
    failed = true;
    continue;
  }
  const { files } = JSON.parse(readFileSync(trace, "utf8"));
  const traced = new Set(files.map((f) => resolve(dirname(trace), f)));
  const missing = [
    ...standardFonts.filter(
      (font) => ![...traced].some((f) => f.endsWith(`/pdfkit/js/standard-fonts/${font}`))
    ),
    ...extra.filter((file) => ![...traced].some((f) => f.endsWith(`/${file}`))),
  ];
  if (missing.length) {
    console.error(`check-bill-trace: ${label} route bundle is missing: ${missing.join(", ")}`);
    failed = true;
  } else {
    console.log(`check-bill-trace: ${label} route bundle includes ${[...standardFonts, ...extra].join(", ")}`);
  }
}
if (failed) process.exit(1);
