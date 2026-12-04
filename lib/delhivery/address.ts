// Builds the consignee address line ("add") for a Delhivery manifest.
// No imports, so scripts/ can load it straight into Node (type stripping),
// like ./pickup.ts.

export type ShipmentAddressParts = {
  address_line_1?: string | null;
  address_line_2?: string | null;
  area?: string | null;
};

/**
 * Address lines plus the area (locality), comma-joined. The area comes from the
 * pincode lookup at checkout and is often the town the courier needs (e.g.
 * "Batlagundu" for 624202), so it must not be dropped. It is skipped only when
 * the lines already name it.
 */
export function shipmentAddressLine(addr: ShipmentAddressParts): string {
  const lines = [addr.address_line_1, addr.address_line_2]
    .map((part) => (part ?? "").trim().replace(/,+$/, "").trim())
    .filter(Boolean);
  const area = (addr.area ?? "").trim();
  if (area && !lines.join(" ").toLowerCase().includes(area.toLowerCase())) {
    lines.push(area);
  }
  return lines.join(", ");
}
