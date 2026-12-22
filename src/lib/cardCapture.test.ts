import { describe, expect, it } from "vitest";
import {
  emptyScreeningDraft,
  extractionToPatientPatch,
  extractionToScreeningDraft,
  mapCardServices,
  isCalendarDate,
  mergeConditionLists,
  mergeNonBlank,
  mergeScreeningDraft,
  locationNameKey,
  type CardExtraction,
} from "./cardCapture";
import { getMissingServiceIds } from "./captureRegistration";

const sampleCard: CardExtraction = {
  patient: {
    first_name: "John",
    last_name: "Brown",
    date_of_birth: "1985-12-03",
    gender: "male",
    phone: "876-974-1412",
    email: "patient@hospital.com",
    parish_name: "St Mary",
    town_name: "Boscobel",
    emergency_contact_name: "Jane Brown",
    emergency_contact_phone: "876-974-1412",
    medications: "Panadol, aspirin, catamol",
  },
  screening: {
    height_feet: 5,
    height_inches: 10,
    height_cm: null,
    weight_lbs: 161,
    weight_kg: null,
    blood_pressure_systolic: 160,
    blood_pressure_diastolic: 90,
    heart_rate: 120,
    blood_sugar: 9,
    cholesterol: 161,
    bmi: null,
    urine: "Cloudy",
  },
  checked_conditions: ["Diabetes"],
  checked_services: ["Vitals Check", "Doctors Visit", "General Medical Review", "Back to School"],
  uncertain_fields: [],
};

describe("patient card mapping", () => {
  it("maps the supplied sample card and converts height, weight, BMI, and blood pressure", () => {
    expect(extractionToPatientPatch(sampleCard)).toMatchObject({
      first_name: "John",
      last_name: "Brown",
      date_of_birth: "1985-12-03",
      gender: "male",
      emergency_contact_name: "Jane Brown",
      medical_conditions: "Diabetes",
    });
    expect(extractionToScreeningDraft(sampleCard)).toEqual({
      height: "177.8",
      weight: "73",
      bmi: "23.1",
      blood_pressure_systolic: "160",
      blood_pressure_diastolic: "90",
      heart_rate: "120",
      blood_sugar: "9",
      cholesterol: "161",
      urine: "Cloudy",
    });
  });

  it("matches parish spelling variations without creating a new location", () => {
    expect(locationNameKey("St Mary")).toBe(locationNameKey("St. Mary"));
    expect(locationNameKey("Saint Mary")).toBe(locationNameKey("St. Mary"));
    expect(locationNameKey("Boscobel")).not.toBe(locationNameKey("271 Sunrise Close, Boscobel"));
  });

  it("never replaces existing patient values with blank or unreadable card fields", () => {
    const existing = { first_name: "Existing", phone: "876-111-2222", medications: "Existing medicine" };
    expect(mergeNonBlank(existing, { first_name: "", phone: "", medications: "New medicine" })).toEqual({
      first_name: "Existing",
      phone: "876-111-2222",
      medications: "New medicine",
    });
  });

  it("preserves existing conditions and adds only conditions actually checked on the card", () => {
    expect(mergeConditionLists("Hypertension", extractionToPatientPatch(sampleCard).medical_conditions))
      .toBe("Hypertension, Diabetes");
    expect(sampleCard.checked_conditions).not.toContain("HIV");
  });

  it("keeps existing screening values when the card has no replacement", () => {
    const existing = { ...emptyScreeningDraft, weight: "80", cholesterol: "180" };
    const captured = { ...emptyScreeningDraft, height: "177.8" };
    expect(mergeScreeningDraft(existing, captured)).toMatchObject({ height: "177.8", weight: "80", cholesterol: "180" });
  });

  it("maps duplicate consultation labels once and leaves ambiguous or unknown services for review", () => {
    const services = [
      { id: "kyn", name: "Know Your Numbers" },
      { id: "general", name: "General Consultation" },
      { id: "school", name: "Back to School" },
      { id: "pap", name: "Paps Smears" },
    ];
    expect(mapCardServices([...sampleCard.checked_services, "PAP Smear/Prostate", "Emergency"], services)).toEqual({
      serviceIds: ["kyn", "general", "school"],
      unmatched: ["Emergency"],
      papProstateNeedsReview: true,
    });
  });

  it("keeps registration date separate from date of birth", () => {
    const card = { ...sampleCard, registration_date: "2026-12-21" };
    expect(extractionToPatientPatch(card).date_of_birth).toBe("1985-12-03");
    expect(card.registration_date).toBe("2026-12-21");
  });

  it("validates calendar dates without timezone conversion", () => {
    expect(isCalendarDate("2024-02-29")).toBe(true);
    expect(isCalendarDate("2026-02-29")).toBe(false);
    expect(isCalendarDate("2026-13-01")).toBe(false);
    expect(isCalendarDate("12/03/1985")).toBe(false);
    expect(isCalendarDate("")).toBe(false);
  });

  const genderServices = [{ id: "pap", name: "Paps Smears" }, { id: "prostate", name: "Prostate Screening" }];
  it("chooses prostate for a requested male screening", () => {
    expect(mapCardServices(["PAP Smear/Prostate"], genderServices, "male", "prostate").serviceIds).toEqual(["prostate"]);
  });
  it("chooses PAP smear for a requested female screening", () => {
    expect(mapCardServices(["PAP Smear/Prostate"], genderServices, "female", "pap").serviceIds).toEqual(["pap"]);
  });
  it("does not request screening from crossed-out wording alone", () => {
    expect(mapCardServices([], genderServices, "male", "prostate").serviceIds).toEqual([]);
  });
  it("requires review for unknown gender, conflicting marks, or unavailable screening", () => {
    expect(mapCardServices(["PAP Smear/Prostate"], genderServices, "", "prostate").papProstateNeedsReview).toBe(true);
    expect(mapCardServices(["PAP Smear/Prostate"], genderServices, "male", "pap").papProstateNeedsReview).toBe(true);
    expect(mapCardServices(["PAP Smear/Prostate"], genderServices, "male", "unclear").papProstateNeedsReview).toBe(true);
    expect(mapCardServices(["PAP Smear/Prostate"], [], "female").papProstateNeedsReview).toBe(true);
  });
  it("uses corrected gender after staff review of conflicting marks", () => {
    expect(mapCardServices(["PAP Smear/Prostate"], genderServices, "female", null).serviceIds).toEqual(["pap"]);
  });

  it("adds only missing services and never duplicates existing queue entries", () => {
    expect(getMissingServiceIds(["kyn", "general"], ["general", "dental", "dental"], "kyn"))
      .toEqual(["dental"]);
  });
});
