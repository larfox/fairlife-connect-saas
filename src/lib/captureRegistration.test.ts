import { beforeEach, describe, expect, it, vi } from "vitest";
import { saveCapturedRegistration } from "./captureRegistration";
import { emptyScreeningDraft } from "./cardCapture";
import type { PatientData } from "@/hooks/usePatientRegistration";

const { fromMock, auditMock } = vi.hoisted(() => ({ fromMock: vi.fn(), auditMock: vi.fn() }));
vi.mock("@/lib/audit", () => ({ logAudit: auditMock }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {
  from: fromMock,
  storage: { from: () => ({ upload: () => Promise.resolve({ error: null }) }) },
} }));

let existingVisit: { id: string; queue_number: number; visit_date: string } | null;
let writes: { table: string; operation: string; payload: any }[];
const services = [{ id: "pap", name: "Paps Smears" }, { id: "prostate", name: "Prostate Screening" }];
const patientData: PatientData = {
  first_name: "John", last_name: "Brown", date_of_birth: "1985-12-03", gender: "male",
  phone: "", email: "", parish_id: "", town_id: "", town_name: "",
  emergency_contact_name: "", emergency_contact_phone: "", medical_conditions: "",
  allergies: "", medications: "", insurance_provider: "", insurance_number: "",
};
const input = () => ({
  selectedEvent: { id: "event-selected", name: "Selected event" }, patientData,
  selectedServices: ["kyn", "dental"], knowYourNumbersServiceId: "kyn",
  existingPatient: { id: "patient-existing", patient_number: "P001327" },
  screening: emptyScreeningDraft, cardFile: new File(["image"], "card.jpg", { type: "image/jpeg" }),
});

describe("captured visit date and services", () => {
  beforeEach(() => {
    writes = [];
    existingVisit = null;
    auditMock.mockClear();
    fromMock.mockImplementation((table: string) => {
      let operation = "select";
      let payload: any;
      const response = (single = false) => {
        if (operation === "select") {
          if (table === "services") return { data: services, error: null };
          if (table === "patient_visits" && single) return { data: existingVisit, error: null };
          return { data: single ? null : [], error: null };
        }
        return { data: single ? { id: "visit-new", ...payload } : null, error: null };
      };
      const builder: any = {
        select: () => builder, eq: () => builder, ilike: () => builder, order: () => builder, limit: () => builder,
        insert: (value: any) => { operation = "insert"; payload = value; writes.push({ table, operation, payload }); return builder; },
        update: (value: any) => { operation = "update"; payload = value; writes.push({ table, operation, payload }); return builder; },
        single: () => Promise.resolve(response(true)), maybeSingle: () => Promise.resolve(response(true)),
        then: (resolve: (value: unknown) => unknown) => Promise.resolve(response()).then(resolve),
      };
      return builder;
    });
  });

  it("saves a new visit with the reviewed card date under the selected event", async () => {
    await saveCapturedRegistration({ ...input(), registrationDate: "2026-12-20" });
    const visit = writes.find((write) => write.table === "patient_visits" && write.operation === "insert");
    expect(visit?.payload).toMatchObject({ event_id: "event-selected", visit_date: "2026-12-20" });
    expect(visit?.payload).not.toHaveProperty("created_at");
    expect(writes.find((write) => write.table === "patients")?.payload.date_of_birth).toBe("1985-12-03");
  });

  it("updates the selected existing visit with the reviewed date without inserting another visit", async () => {
    existingVisit = { id: "visit-existing", queue_number: 4, visit_date: "2026-12-21" };
    await saveCapturedRegistration({ ...input(), registrationDate: "2026-12-20" });
    expect(writes.some((write) => write.table === "patient_visits" && write.operation === "insert")).toBe(false);
    expect(writes.find((write) => write.payload.visit_date)?.payload).toEqual({ visit_date: "2026-12-20" });
    expect(auditMock).toHaveBeenCalledWith(expect.objectContaining({ entityId: "visit-existing" }));
  });

  it("does not overwrite an existing visit date when the card date is missing", async () => {
    existingVisit = { id: "visit-existing", queue_number: 4, visit_date: "2026-12-21" };
    await saveCapturedRegistration(input());
    expect(writes.some((write) => "visit_date" in write.payload)).toBe(false);
  });

  it("rejects invalid dates before any records are changed", async () => {
    await expect(saveCapturedRegistration({ ...input(), registrationDate: "2026-02-30" })).rejects.toThrow("valid registration date");
    expect(writes).toEqual([]);
  });

  it("saves only the requested gender-specific service while preserving unrelated choices", async () => {
    await saveCapturedRegistration({ ...input(), selectedServices: ["kyn", "pap", "dental"], papProstateRequested: true, papProstateChoice: "prostate" });
    const queue = writes.find((write) => write.table === "service_queue")?.payload;
    expect(queue.map((entry: any) => entry.service_id)).toEqual(["kyn", "dental", "prostate"]);
  });

  it("blocks conflicting marks until staff explicitly review them", async () => {
    await expect(saveCapturedRegistration({ ...input(), papProstateRequested: true, papProstateChoice: "pap" })).rejects.toThrow("Review the patient's gender");
    expect(writes).toEqual([]);
    await saveCapturedRegistration({ ...input(), papProstateRequested: true, papProstateChoice: "pap", papProstateReviewed: true });
    expect(writes.find((write) => write.table === "service_queue")?.payload.map((entry: any) => entry.service_id)).toContain("prostate");
  });
});