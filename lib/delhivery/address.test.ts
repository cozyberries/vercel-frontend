import { describe, expect, it } from "vitest";
import { shipmentAddressLine } from "./address";

describe("shipmentAddressLine", () => {
  it("adds the area after the address lines (Batlagundu was dropped on 2026-12-04)", () => {
    expect(
      shipmentAddressLine({
        address_line_1: "17/14/3, BAK House, Near Ram Leela Hospital, Gandhi Nagar",
        area: "Batlagundu",
      })
    ).toBe("17/14/3, BAK House, Near Ram Leela Hospital, Gandhi Nagar, Batlagundu");
  });

  it("keeps line 2 before the area", () => {
    expect(shipmentAddressLine({ address_line_1: "No. 5", address_line_2: "2nd Cross", area: "Periyakulam" })).toBe(
      "No. 5, 2nd Cross, Periyakulam"
    );
  });

  it("does not repeat an area the lines already name, whatever the case", () => {
    expect(
      shipmentAddressLine({ address_line_1: "No.99, North Agraharam, periyakulam  ", area: "Periyakulam" })
    ).toBe("No.99, North Agraharam, periyakulam");
  });

  it("trims trailing commas and skips empty parts", () => {
    expect(shipmentAddressLine({ address_line_1: "12 Main Rd,", address_line_2: "  ", area: "" })).toBe("12 Main Rd");
    expect(shipmentAddressLine({ address_line_1: "12 Main Rd", area: null })).toBe("12 Main Rd");
    expect(shipmentAddressLine({})).toBe("");
  });
});
