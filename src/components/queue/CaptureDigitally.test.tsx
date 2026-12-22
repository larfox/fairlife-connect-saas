import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import CaptureDigitally from "./CaptureDigitally";
import { mergeNonBlank, type CardExtraction } from "@/lib/cardCapture";
import type { Tables } from "@/integrations/supabase/types";

const { invokeMock, saveMock } = vi.hoisted(() => ({ invokeMock: vi.fn(), saveMock: vi.fn() }));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    functions: { invoke: invokeMock },
    from: (table: string) => {
      const result = { data: table === "parishes" ? [] : null, error: null };
      const builder: any = {
        select: () => builder,
        eq: () => builder,
        order: () => Promise.resolve(result),
        maybeSingle: () => Promise.resolve(result),
        then: (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve),
      };
      return builder;
    },
  },
}));

vi.mock("@/hooks/usePatientRegistration", () => ({
  usePatientRegistration: () => {
    const initial = {
      first_name: "", last_name: "", date_of_birth: "", gender: "", phone: "", email: "",
      parish_id: "", town_id: "", town_name: "", emergency_contact_name: "", emergency_contact_phone: "",
      medical_conditions: "", allergies: "", medications: "", insurance_provider: "", insurance_number: "",
    };
    const [patientData, setPatientData] = React.useState(initial);
    const [selectedServices, setSelectedServices] = React.useState(["kyn"]);
    return {
      patientData,
      selectedServices,
      loading: false,
      knowYourNumbersServiceId: "kyn",
      updatePatientData: (field: string, value: string) => setPatientData((current) => ({ ...current, [field]: value })),
      handleServiceToggle: (id: string) => setSelectedServices((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]),
      populateFromExistingPatient: (patient: any) => setPatientData({ ...initial, ...patient }),
      applyCapturedCard: (patch: any, ids: string[], location: any) => {
        setPatientData((current) => ({ ...mergeNonBlank(current, patch), parish_id: location.parish_id || current.parish_id, town_id: location.town_id || current.town_id }));
        setSelectedServices((current) => [...new Set([...current, ...ids])]);
      },
      replaceCapturedGenderService: (previousId: string | null, nextId: string | null) => setSelectedServices((current) => [...new Set([...current.filter((id) => id !== previousId), ...nextId ? [nextId] : []])]),
      resetCaptureForm: () => { setPatientData(initial); setSelectedServices(["kyn"]); },
      saveCapturedCard: saveMock,
    };
  },
}));

vi.mock("./AutocompletePatientSearch", () => ({
  default: ({ onPatientSelect }: any) => (
    <button type="button" onClick={() => onPatientSelect({ id: "existing-id", first_name: "Jane", last_name: "Existing", phone: "876-555-0000", patient_visits: [] })}>
      Select existing test patient
    </button>
  ),
}));

vi.mock("./PatientDetailsModalWithPermissions", () => ({
  default: ({ patient, isOpen, onClose }: any) => isOpen ? (
    <div role="dialog" aria-label="Saved patient record">
      <span>Saved patient id: {patient.id}</span>
      <button type="button" onClick={onClose}>Close saved patient</button>
    </div>
  ) : null,
}));

vi.mock("../patient/OriginalCardDialog", () => ({
  default: ({ cardImagePath }: any) => <button type="button">View original card: {cardImagePath}</button>,
}));

vi.mock("./forms/ServiceSelectionForm", () => ({
  ServiceSelectionForm: ({ selectedServices }: any) => <div>Selected services: {selectedServices.join(", ")}</div>,
}));

const extraction: CardExtraction = {
  registration_date: "2026-12-21",
  pap_prostate_choice: null,
  patient: {
    first_name: "John", last_name: "Brown", date_of_birth: "1985-12-03", gender: "male",
    phone: "876-974-1412", email: "patient@hospital.com", parish_name: null, town_name: null,
    emergency_contact_name: "Jane Brown", emergency_contact_phone: null, medications: "Panadol",
  },
  screening: {
    height_feet: 5, height_inches: 10, height_cm: null, weight_lbs: 161, weight_kg: null,
    blood_pressure_systolic: 160, blood_pressure_diastolic: 90, heart_rate: 120,
    blood_sugar: 9, cholesterol: 161, bmi: null, urine: "Cloudy",
  },
  checked_conditions: ["Diabetes"],
  checked_services: ["Vitals Check", "Doctors Visit"],
  uncertain_fields: [],
};

const service = (id: string, name: string): Tables<"services"> => ({
  id, name, description: null, duration_minutes: null, is_active: true, created_at: "", updated_at: "",
});

const renderCapture = () => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <CaptureDigitally
        selectedEvent={{ id: "event-id", name: "Test Event" }}
        services={[service("kyn", "Know Your Numbers"), service("general", "General Consultation"), service("pap", "Paps Smears"), service("prostate", "Prostate Screening")]}
        onRegistrationComplete={vi.fn()}
        onBackToRegistration={vi.fn()}
      />
    </QueryClientProvider>,
  );
};

const chooseNewCard = () => {
  const file = new File(["image"], "card.jpg", { type: "image/jpeg" });
  fireEvent.change(screen.getByLabelText("Scan image file"), { target: { files: [file] } });
  fireEvent.click(screen.getByLabelText(/New patient/));
  return file;
};

describe("Capture Digitally", () => {
  beforeEach(() => {
    vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
    Object.defineProperty(Element.prototype, "scrollIntoView", { writable: true, value: vi.fn() });
    invokeMock.mockReset();
    saveMock.mockReset();
    saveMock.mockResolvedValue({
      queueNumber: 42,
      imageSaved: true,
      cardImagePath: "event-id/visit-id/card.jpg",
      patient: { id: "saved-patient-id", first_name: "Jonathan", last_name: "Brown", patient_number: "P001327" },
    });
    Object.defineProperty(URL, "createObjectURL", { writable: true, value: () => "blob:card" });
    Object.defineProperty(URL, "revokeObjectURL", { writable: true, value: vi.fn() });
  });

  it("offers camera and scan choices without opening either by default", () => {
    renderCapture();
    expect(screen.getByRole("button", { name: "Use camera" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Import scan" })).toBeInTheDocument();
    expect(screen.getByLabelText("Scan image file")).not.toHaveAttribute("capture");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("reads a new patient card, allows corrections, saves, and can start another capture", async () => {
    invokeMock.mockResolvedValue({ data: { extraction }, error: null });
    renderCapture();
    const file = chooseNewCard();
    expect(screen.getByAltText("Original patient information card selected for capture")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Read card" }));
    expect(await screen.findByDisplayValue("John")).toBeInTheDocument();
    expect(screen.getByDisplayValue("177.8")).toBeInTheDocument();
    expect(screen.getByText(/Nothing has been saved yet/)).toBeInTheDocument();

    expect(screen.getByLabelText("Registration date")).toHaveValue("2026-12-21");
    fireEvent.change(screen.getByLabelText("Registration date"), { target: { value: "2026-12-20" } });
    fireEvent.change(screen.getByLabelText("First Name *"), { target: { value: "Jonathan" } });
    expect(screen.getByDisplayValue("Jonathan")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Review & Save" }));

    await waitFor(() => expect(saveMock).toHaveBeenCalledWith(expect.objectContaining({ existingPatient: null, cardFile: file, registrationDate: "2026-12-20" })));
    expect(await screen.findByText("42")).toBeInTheDocument();
    expect(screen.getByText("Jonathan Brown")).toBeInTheDocument();
    expect(screen.getByText("P001327")).toBeInTheDocument();
    expect(screen.getByText("Test Event")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "View patient record" }));
    expect(screen.getByRole("dialog", { name: "Saved patient record" })).toHaveTextContent("saved-patient-id");
    fireEvent.click(screen.getByRole("button", { name: "Close saved patient" }));
    expect(screen.getByRole("button", { name: "View original card: event-id/visit-id/card.jpg" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Capture another card" }));
    expect(screen.getByLabelText("Scan image file")).toBeInTheDocument();
  });

  it("updates the requested screening when gender is corrected and conflicting marks are reviewed", async () => {
    invokeMock.mockResolvedValue({ data: { extraction: { ...extraction, checked_services: ["PAP Smear/Prostate"], pap_prostate_choice: "prostate" } }, error: null });
    renderCapture();
    chooseNewCard();
    fireEvent.click(screen.getByRole("button", { name: "Read card" }));
    expect(await screen.findByText("Selected services: kyn, prostate")).toBeInTheDocument();
    const gender = screen.getByRole("combobox", { name: "Gender" });
    fireEvent.keyDown(gender, { key: "ArrowDown" });
    fireEvent.keyDown(screen.getByRole("option", { name: /^Female$/ }), { key: "Enter" });
    expect(await screen.findByText("Selected services: kyn")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Review & Save" }));
    expect(saveMock).not.toHaveBeenCalled();
    fireEvent.click(screen.getByLabelText("I reviewed the PAP smear/prostate choice against the patient's gender"));
    expect(await screen.findByText("Selected services: kyn, pap")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Review & Save" }));
    await waitFor(() => expect(saveMock).toHaveBeenCalledWith(expect.objectContaining({ papProstateRequested: true, papProstateReviewed: true })));
  });

  it("keeps the image and patient choice available after a failed read so retry works", async () => {
    invokeMock.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({ data: { extraction }, error: null });
    renderCapture();
    chooseNewCard();
    fireEvent.click(screen.getByRole("button", { name: "Read card" }));

    expect(await screen.findByText("Card not read")).toBeInTheDocument();
    expect(screen.getByAltText("Original patient information card selected for capture")).toBeInTheDocument();
    expect(screen.getByLabelText(/New patient/)).toBeChecked();

    fireEvent.click(screen.getByRole("button", { name: "Read card" }));
    expect(await screen.findByDisplayValue("John")).toBeInTheDocument();
    expect(invokeMock).toHaveBeenCalledTimes(2);
  });

  it("requires an existing-patient selection and preserves values missing from the card", async () => {
    const blankNameCard = {
      ...extraction,
      patient: { ...extraction.patient, first_name: null, last_name: null, phone: null },
    };
    invokeMock.mockResolvedValue({ data: { extraction: blankNameCard }, error: null });
    renderCapture();
    const file = new File(["image"], "existing.jpg", { type: "image/jpeg" });
    fireEvent.change(screen.getByLabelText("Scan image file"), { target: { files: [file] } });
    fireEvent.click(screen.getByLabelText(/Existing patient/));
    expect(screen.getByRole("button", { name: "Read card" })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Select existing test patient" }));
    fireEvent.click(screen.getByRole("button", { name: "Read card" }));
    expect(await screen.findByDisplayValue("Jane")).toBeInTheDocument();
    expect(screen.getByDisplayValue("Existing")).toBeInTheDocument();
    expect(screen.getByDisplayValue("876-555-0000")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Review & Save" }));
    await waitFor(() => expect(saveMock).toHaveBeenCalledWith(expect.objectContaining({
      existingPatient: expect.objectContaining({ id: "existing-id" }),
      cardFile: file,
    })));
  });
});
