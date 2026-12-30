/** Maps a service_invoice_* function error (P0001 message) to an HTTP status and a message for the admin. */
export function serviceRpcError(message: string): { status: number; error: string } {
  const [code] = message.split(":");
  switch (code) {
    case "BAD_MONTH":
      return { status: 400, error: "Pick a valid month" };
    case "BAD_INPUT":
      return { status: 400, error: "Check the amounts and descriptions" };
    case "BAD_BUYER_STATE":
      return { status: 500, error: "Cellstrat's state has changed: the invoice needs IGST. Ask before issuing." };
    case "NOT_YET":
      return { status: 409, error: "That month can't be invoiced until its last 7 days" };
    case "CLOSED_MONTH":
      return { status: 400, error: "That month is closed for GST (GSTR-1 is due on the 11th). Ask your CA." };
    case "ALREADY_INVOICED":
      return { status: 409, error: "That month is already invoiced" };
    case "NOT_FOUND":
      return { status: 404, error: "Not found" };
    case "ALREADY_CANCELLED":
      return { status: 409, error: "Already cancelled" };
    case "TOO_LATE":
      return { status: 409, error: "That month is closed for GST (GSTR-1 is due on the 11th). A credit note is needed: ask your CA." };
    default:
      return { status: 500, error: "Couldn't save" };
  }
}
