import { describe, expect, it } from "vitest";
import { serviceRpcError } from "./rpc-errors";

describe("serviceRpcError", () => {
  it.each([
    ["BAD_MONTH", 400, "Pick a valid month"],
    ["BAD_INPUT", 400, "Check the amounts and descriptions"],
    ["BAD_BUYER_STATE", 500, "Cellstrat's state has changed: the invoice needs IGST. Ask before issuing."],
    ["NOT_YET", 409, "That month can't be invoiced until its last 7 days"],
    ["CLOSED_MONTH", 400, "That month is closed for GST (GSTR-1 is due on the 11th). Ask your CA."],
    ["ALREADY_INVOICED", 409, "That month is already invoiced"],
    ["NOT_FOUND", 404, "Not found"],
    ["ALREADY_CANCELLED", 409, "Already cancelled"],
    ["TOO_LATE", 409, "That month is closed for GST (GSTR-1 is due on the 11th). A credit note is needed: ask your CA."],
    ["SOMETHING_ELSE", 500, "Couldn't save"],
  ])("%s -> %i", (code, status, error) => {
    expect(serviceRpcError(code)).toEqual({ status, error });
    expect(serviceRpcError(`${code}: detail`)).toEqual({ status, error });
  });
});
