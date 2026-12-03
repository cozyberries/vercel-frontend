// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const getDocument = vi.fn();
vi.mock("pdfjs-dist", () => ({ GlobalWorkerOptions: {}, getDocument: (...a: unknown[]) => getDocument(...a) }));
import PdfPreview, { MAX_CANVAS_PIXELS, drawRatio, fitZoom, nextZoom } from "./PdfPreview";

const docOf = () => ({
  numPages: 1,
  getPage: async () => ({ getViewport: ({ scale }: { scale: number }) => ({ width: 600 * scale, height: 800 * scale }), render: () => ({ promise: Promise.resolve(), cancel: vi.fn() }) }),
});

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

  it("does not reload when the parent re-renders with an equal source", async () => {
    getDocument.mockImplementation(() => ({ destroy: vi.fn(), promise: Promise.resolve(docOf()) }));
    const { rerender, container } = render(<PdfPreview source={{ blob }} onClose={() => {}} />);
    await waitFor(() => expect(container.querySelectorAll("canvas")).toHaveLength(1));
    rerender(<PdfPreview source={{ blob }} onClose={() => {}} />);
    await new Promise((r) => setTimeout(r, 10));
    expect(getDocument).toHaveBeenCalledTimes(1);
  });

  it("destroys the document on unmount and on a source change", async () => {
    const destroys: ReturnType<typeof vi.fn>[] = [];
    getDocument.mockImplementation(() => {
      const d = vi.fn();
      destroys.push(d);
      return { destroy: d, promise: Promise.resolve(docOf()) };
    });
    const other = new Blob(["%PDF-2"], { type: "application/pdf" });
    const { rerender, unmount, container } = render(<PdfPreview source={{ blob }} onClose={() => {}} />);
    await waitFor(() => expect(container.querySelectorAll("canvas")).toHaveLength(1));
    rerender(<PdfPreview source={{ blob: other }} onClose={() => {}} />);
    expect(destroys[0]).toHaveBeenCalled();
    await waitFor(() => expect(destroys).toHaveLength(2));
    unmount();
    expect(destroys[1]).toHaveBeenCalled();
  });

  it("shows an error instead of a canvas when there is no 2d context", async () => {
    HTMLCanvasElement.prototype.getContext = vi.fn(() => null) as never;
    getDocument.mockReturnValue({ destroy: vi.fn(), promise: Promise.resolve(docOf()) });
    const { container } = render(<PdfPreview source={{ blob }} onClose={() => {}} />);
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(container.querySelectorAll("canvas")).toHaveLength(0);
  });

  // Regression: the preview used to scale an A4 page down to the box width, so on a phone
  // (~340 px) or in the dialog the invoice text came out around 6-8 px and was unreadable.
  describe("readable size", () => {
    const pageWidth = 600;
    const setBoxWidth = (w: number) =>
      Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => w });

    it("never opens below 100% in a narrow box, and scrolls sideways instead", async () => {
      setBoxWidth(340);
      getDocument.mockReturnValue({ destroy: vi.fn(), promise: Promise.resolve(docOf()) });
      const { container } = render(<PdfPreview source={{ blob }} onClose={() => {}} />);
      await waitFor(() => expect(container.querySelectorAll("canvas")).toHaveLength(1));
      const canvas = container.querySelector("canvas")!;
      expect(canvas.style.width).toBe(`${pageWidth}px`);
      expect(screen.getByText("100%")).toBeInTheDocument();
      expect(screen.getByTestId("pdf-pages").className).toContain("overflow-auto");
    });

    it("fills a box wider than the page", async () => {
      setBoxWidth(900);
      getDocument.mockReturnValue({ destroy: vi.fn(), promise: Promise.resolve(docOf()) });
      const { container } = render(<PdfPreview source={{ blob }} onClose={() => {}} />);
      await waitFor(() => expect(container.querySelector("canvas")?.style.width).toBe("900px"));
      expect(screen.getByText("150%")).toBeInTheDocument();
    });

    it("zooms in, out and to fit without reloading the document", async () => {
      setBoxWidth(340);
      getDocument.mockReturnValue({ destroy: vi.fn(), promise: Promise.resolve(docOf()) });
      const { container } = render(<PdfPreview source={{ blob }} onClose={() => {}} />);
      const width = () => container.querySelector("canvas")?.style.width;
      await waitFor(() => expect(width()).toBe("600px"));
      fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
      await waitFor(() => expect(width()).toBe("750px"));
      expect(screen.getByText("125%")).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Zoom out" }));
      fireEvent.click(screen.getByRole("button", { name: "Zoom out" }));
      await waitFor(() => expect(width()).toBe("450px"));
      fireEvent.click(screen.getByRole("button", { name: "Fit" }));
      await waitFor(() => expect(width()).toBe("324px")); // 340 minus 16 for the scrollbar
      expect(container.querySelectorAll("canvas")).toHaveLength(1);
      expect(getDocument).toHaveBeenCalledTimes(1);
    });
  });

  describe("helpers", () => {
    it("fitZoom falls back to 100% when the box has no width yet", () => {
      expect(fitZoom(0, 595)).toBe(1);
      expect(fitZoom(1190, 595)).toBe(2);
    });
    it("nextZoom steps through the fixed levels and stops at the ends", () => {
      expect(nextZoom(1, 1)).toBe(1.25);
      expect(nextZoom(0.57, 1)).toBe(0.75);
      expect(nextZoom(0.57, -1)).toBe(0.5);
      expect(nextZoom(3, 1)).toBe(3);
      expect(nextZoom(0.5, -1)).toBe(0.5);
    });
    it("drawRatio keeps the bitmap under the canvas pixel limit", () => {
      expect(drawRatio(595, 842, 2)).toBe(2);
      const r = drawRatio(1785, 2526, 3); // 300% on a 3x phone
      expect(1785 * r * 2526 * r).toBeLessThanOrEqual(MAX_CANVAS_PIXELS + 1);
      expect(r).toBeLessThan(3);
    });
  });
});
