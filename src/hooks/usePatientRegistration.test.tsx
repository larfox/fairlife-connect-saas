import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { usePatientRegistration } from "./usePatientRegistration";

const { auditMock, fromMock, toastMock } = vi.hoisted(() => ({
  auditMock: vi.fn(),
  fromMock: vi.fn(),
  toastMock: vi.fn(),
}));

vi.mock("@/lib/audit", () => ({ logAudit: auditMock }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: toastMock }) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: fromMock } }));

type Write = { table: string; operation: string; payload: any };
let writes: Write[];

fromMock.mockImplementation((table: string) => {
  let operation = "select";
  let payload: any = null;
  const finish = (single = false) => {
    if (table === "services") return { data: { id: "kyn" }, error: null };
    if (table === "patients" && single) {
      const data = operation === "select"
        ? { id: "existing-patient", first_name: "Jane", last_name: "Existing" }
        : { id: payload.id || (operation === "insert" ? "new-patient" : "existing-patient"), ...payload };
      return { data, error: null };
    }
    if (table === "patient_visits" && single && operation === "insert") {
      return { data: { id: `visit-${payload.patient_id}`, ...payload }, error: null };
    }
    return { data: single ? null : [], error: null };
  };
  const builder: any = {
    select: () => builder,
    insert: (value: any) => {
      operation = "insert";
      payload = Array.isArray(value) ? value[0] : value;
      writes.push({ table, operation, payload });
      return builder;
    },
    update: (value: any) => {
      operation = "update";
      payload = value;
      writes.push({ table, operation, payload });
      return builder;
    },
    eq: () => builder,
    ilike: () => builder,
    order: () => builder,
    limit: () => Promise.resolve({ data: table === "patient_visits" ? [{ queue_number: 3 }] : [], error: null }),
    single: () => Promise.resolve(finish(true)),
    maybeSingle: () => Promise.resolve({ data: null, error: null }),
    then: (resolve: (value: unknown) => unknown) => Promise.resolve(finish()).then(resolve),
  };
  return builder;
});

const eventA = { id: "event-a", name: "Shrewsbury Health Fair" };
const eventB = { id: "event-b", name: "Port Maria Health Fair" };

const renderRegistration = () => renderHook(
  ({ event }) => usePatientRegistration(event, vi.fn()),
  { initialProps: { event: eventA } },
);

describe("usePatientRegistration active event", () => {
  beforeEach(() => {
    writes = [];
    auditMock.mockClear();
    fromMock.mockClear();
    toastMock.mockClear();
  });

  it("creates a new patient and visit under the event selected after switching", async () => {
    const { result, rerender } = renderRegistration();
    await waitFor(() => expect(result.current.selectedServices).toEqual(["kyn"]));

    act(() => {
      result.current.updatePatientData("first_name", "John");
      result.current.updatePatientData("last_name", "Brown");
    });
    rerender({ event: eventB });
    await act(async () => { await result.current.handleRegisterPatient(); });

    const patientWrite = writes.find((write) => write.table === "patients" && write.operation === "insert");
    const visitWrite = writes.find((write) => write.table === "patient_visits" && write.operation === "insert");
    expect(patientWrite?.payload.event_id).toBe("event-b");
    expect(visitWrite?.payload.event_id).toBe("event-b");
    expect(visitWrite?.payload.queue_number).toBe(4);
    expect(writes.some((write) => write.payload?.event_id === "event-a")).toBe(false);
  });

  it("registers an existing patient under the newly selected event without rewriting the patient's original event", async () => {
    const { result, rerender } = renderRegistration();
    await waitFor(() => expect(result.current.selectedServices).toEqual(["kyn"]));

    act(() => result.current.populateFromExistingPatient({
      id: "existing-patient",
      first_name: "Jane",
      last_name: "Existing",
      patient_visits: [],
    }));
    rerender({ event: eventB });
    await act(async () => { await result.current.handleRegisterPatient(); });

    const patientUpdate = writes.find((write) => write.table === "patients" && write.operation === "update");
    const visitWrite = writes.find((write) => write.table === "patient_visits" && write.operation === "insert");
    expect(patientUpdate?.payload).not.toHaveProperty("event_id");
    expect(visitWrite?.payload).toMatchObject({ patient_id: "existing-patient", event_id: "event-b", queue_number: 4 });
    expect(auditMock).toHaveBeenCalledWith(expect.objectContaining({
      metadata: expect.objectContaining({ event_id: "event-b", event_name: "Port Maria Health Fair" }),
    }));
  });
});
