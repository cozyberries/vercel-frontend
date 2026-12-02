// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const getDocument = vi.fn();
vi.mock("pdfjs-dist", () => ({ GlobalWorkerOptions: {}, getDocument: (...a: unknown[]) => getDocument(...a) }));
import PdfPreview from "./PdfPreview";

const blob = new Blob(["%PDF"], { type: "application/pdf" });

describe("PdfPreview", () => {
  beforeEach(() => {
    getDocument.mockReset();
    HTMLCanvasElement.prototype.getContext = vi.fn(() => ({})) as never;
  });

  it("renders one canvas per page and offers Download when given a href", async () => {
    const render1 = vi.fn(() => ({ promise: Promise.resolve() }));
    getDocument.mockReturnValue({
      promise: Promise.resolve({
        numPages: 2,
        getPage: async () => ({ getViewport: ({ scale }: { scale: number }) => ({ width: 600 * scale, height: 800 * scale }), render: render1 }),
      }),
    });
    const { container } = render(<PdfPreview source={{ blob }} downloadHref="/x?download=1" onClose={() => {}} />);
    expect(screen.getByText("Loading preview…")).toBeInTheDocument();
    await waitFor(() => expect(container.querySelectorAll("canvas")).toHaveLength(2));
    expect(render1).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("link", { name: "Download" })).toHaveAttribute("href", "/x?download=1");
  });

  it("shows an error when the loader rejects", async () => {
    getDocument.mockReturnValue({ promise: Promise.reject(new Error("Invalid PDF")) });
    render(<PdfPreview source={{ blob }} onClose={() => {}} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Invalid PDF");
    expect(screen.queryByRole("link", { name: "Download" })).toBeNull();
  });
});
