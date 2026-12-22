import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import DocumentSigning from "@/components/DocumentSigning";

const mocks = vi.hoisted(() => ({
  insert: vi.fn(),
  getUser: vi.fn(),
  logAudit: vi.fn(),
  toast: vi.fn(),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: { getUser: mocks.getUser },
    from: (table: string) => {
      let selectedColumns = "";
      const builder: any = {
        select: vi.fn((columns: string) => {
          selectedColumns = columns;
          return builder;
        }),
        eq: vi.fn(() => builder),
        order: vi.fn(() => builder),
        range: vi.fn(async () => {
          if (table === "patients") {
            return { data: [{ id: "patient-1", first_name: "Existing", last_name: "Patient" }], error: null };
          }
          if (table === "staff") {
            return { data: [{ id: "staff-1", first_name: "Active", last_name: "Staff" }], error: null };
          }
          if (table === "document_signatures" && selectedColumns === "document_name") {
            return { data: [{ document_name: "Privacy Notice" }], error: null };
          }
          return { data: [], error: null };
        }),
        limit: vi.fn(async () => ({ data: [], error: null })),
        insert: vi.fn((payload: Record<string, unknown>) => {
          mocks.insert(payload);
          return {
            select: () => ({
              single: async () => ({
                data: { id: "signature-1", created_at: "2026-12-22T00:00:00Z", ...payload },
                error: null,
              }),
            }),
          };
        }),
      };
      return builder;
    },
  },
}));

vi.mock("@/lib/audit", () => ({ logAudit: mocks.logAudit }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: mocks.toast }) }));

const canvasContext = {
  beginPath: vi.fn(),
  moveTo: vi.fn(),
  lineTo: vi.fn(),
  stroke: vi.fn(),
  clearRect: vi.fn(),
};

const renderForm = () => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <DocumentSigning />
    </QueryClientProvider>,
  );
};

const drawSignature = () => {
  const canvas = screen.getByRole("img", { name: /Signature drawing area/ });
  fireEvent.pointerDown(canvas, { pointerId: 1, button: 0, clientX: 10, clientY: 10 });
  fireEvent.pointerMove(canvas, { pointerId: 1, clientX: 30, clientY: 30 });
  fireEvent.pointerUp(canvas, { pointerId: 1 });
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getUser.mockResolvedValue({ data: { user: { id: "user-1" } }, error: null });
  mocks.logAudit.mockResolvedValue(undefined);
  Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
    configurable: true,
    value: vi.fn(() => canvasContext),
  });
  Object.defineProperty(HTMLCanvasElement.prototype, "toDataURL", {
    configurable: true,
    value: vi.fn(() => "data:image/png;base64,c2lnbmF0dXJl"),
  });
  Object.defineProperty(HTMLCanvasElement.prototype, "setPointerCapture", {
    configurable: true,
    value: vi.fn(),
  });
  Object.defineProperty(HTMLCanvasElement.prototype, "hasPointerCapture", {
    configurable: true,
    value: vi.fn(() => false),
  });
  Object.defineProperty(HTMLCanvasElement.prototype, "releasePointerCapture", {
    configurable: true,
    value: vi.fn(),
  });
  Object.defineProperty(globalThis, "ResizeObserver", {
    configurable: true,
    value: class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  });
  Object.defineProperty(Element.prototype, "scrollIntoView", {
    configurable: true,
    value: vi.fn(),
  });
});

describe("DocumentSigning", () => {
  it("requires a drawn signature and the person and document details", async () => {
    renderForm();
    const accept = screen.getByRole("button", { name: "Accept Signature" });
    expect(accept).toBeDisabled();

    drawSignature();
    expect(accept).toBeEnabled();
    fireEvent.click(accept);

    expect(await screen.findByRole("alert")).toHaveTextContent("person’s name");
    expect(await screen.findByRole("alert")).toHaveTextContent("document name");
    expect(mocks.insert).not.toHaveBeenCalled();
  });

  it("clears only the unsigned drawing when Retry is selected", () => {
    renderForm();
    drawSignature();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    expect(canvasContext.clearRect).toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Accept Signature" })).toBeDisabled();
    expect(mocks.insert).not.toHaveBeenCalled();
  });

  it("accepts typed person and document names, saves the signature, and resets the form", async () => {
    renderForm();

    const personPicker = screen.getByRole("combobox", { name: "Person’s name" });
    fireEvent.click(personPicker);
    fireEvent.change(await screen.findByLabelText("Search patients or staff"), {
      target: { value: "Ann Example" },
    });
    fireEvent.click(await screen.findByRole("option", { name: "Use “Ann Example”" }));
    await waitFor(() => expect(personPicker).toHaveFocus());

    fireEvent.click(screen.getByRole("combobox", { name: "Document name" }));
    fireEvent.change(await screen.findByLabelText("Search or enter a document name"), {
      target: { value: "Receipt of Information" },
    });
    fireEvent.click(await screen.findByRole("option", { name: "Use “Receipt of Information”" }));

    drawSignature();
    fireEvent.click(screen.getByRole("button", { name: "Accept Signature" }));

    await waitFor(() => expect(mocks.insert).toHaveBeenCalledTimes(1));
    expect(mocks.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        signer_name: "Ann Example",
        document_name: "Receipt of Information",
        signature_data: "data:image/png;base64,c2lnbmF0dXJl",
        patient_id: null,
        staff_id: null,
        recorded_by: "user-1",
      }),
    );
    expect(mocks.logAudit).toHaveBeenCalledWith(
      expect.objectContaining({ action: "document_signature_accepted", entityId: "signature-1" }),
    );
    await waitFor(() =>
      expect(screen.getByRole("combobox", { name: "Person’s name" })).toBeInTheDocument(),
    );
    expect(screen.getByRole("button", { name: "Accept Signature" })).toBeDisabled();
  });

  it("links a selected patient and reuses a saved document name", async () => {
    renderForm();

    const personPicker = screen.getByRole("combobox", { name: "Person’s name" });
    fireEvent.click(personPicker);
    fireEvent.click(await screen.findByRole("option", { name: "Existing Patient" }));
    expect(screen.getByText("Linked to the selected patient record.")).toBeInTheDocument();
    await waitFor(() => expect(personPicker).toHaveFocus());

    fireEvent.click(screen.getByRole("combobox", { name: "Document name" }));
    fireEvent.click(await screen.findByRole("option", { name: "Privacy Notice" }));
    expect(screen.getByRole("combobox", { name: "Document name" })).toHaveTextContent("Privacy Notice");
  });
});
