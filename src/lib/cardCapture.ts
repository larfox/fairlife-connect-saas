export const CARD_CONDITIONS = ["Diabetes", "HIV", "TB", "Sickle", "Hypertension"] as const;
export const CARD_SERVICES = [
  "Vitals Check",
  "Doctors Visit",
  "General Medical Review",
  "PAP Smear/Prostate",
  "Dental",
  "Optical",
  "Back to School",
  "Emergency",
  "HIV",
] as const;

export interface CardExtraction {
  registration_date?: string | null;
  gender_crossed_out?: "male" | "female" | "both" | "neither" | "unclear";
  pap_prostate_choice?: "pap" | "prostate" | "unclear" | null;
  patient: {
    first_name: string | null;
    last_name: string | null;
    date_of_birth: string | null;
    gender: "male" | "female" | null;
    phone: string | null;
    email: string | null;
    parish_name: string | null;
    town_name: string | null;
    emergency_contact_name: string | null;
    emergency_contact_phone: string | null;
    medications: string | null;
  };
  screening: {
    height_feet: number | null;
    height_inches: number | null;
    height_cm: number | null;
    weight_lbs: number | null;
    weight_kg: number | null;
    blood_pressure_systolic: number | null;
    blood_pressure_diastolic: number | null;
    heart_rate: number | null;
    blood_sugar: number | null;
    cholesterol: number | null;
    bmi: number | null;
    urine: string | null;
  };
  checked_conditions: string[];
  checked_services: string[];
  uncertain_fields: string[];
}

export interface ScreeningDraft {
  height: string;
  weight: string;
  bmi: string;
  blood_pressure_systolic: string;
  blood_pressure_diastolic: string;
  heart_rate: string;
  blood_sugar: string;
  cholesterol: string;
  urine: string;
}

export const emptyScreeningDraft: ScreeningDraft = {
  height: "",
  weight: "",
  bmi: "",
  blood_pressure_systolic: "",
  blood_pressure_diastolic: "",
  heart_rate: "",
  blood_sugar: "",
  cholesterol: "",
  urine: "",
};

const clean = (value: string | null) => value?.trim() || "";

export const locationNameKey = (value: string) => value
  .toLowerCase()
  .replace(/\bsaint\b/g, "st")
  .replace(/[^a-z0-9]/g, "");
const numberText = (value: number | null, digits = 1) =>
  value === null ? "" : String(Number(value.toFixed(digits)));

export function convertHeightToCm(feet: number | null, inches: number | null): number | null {
  if (feet === null && inches === null) return null;
  return ((feet || 0) * 12 + (inches || 0)) * 2.54;
}

export function convertWeightToKg(pounds: number | null): number | null {
  return pounds === null ? null : pounds * 0.453592;
}

export function calculateBmi(weightKg: number | null, heightCm: number | null): number | null {
  if (!weightKg || !heightCm) return null;
  return weightKg / ((heightCm / 100) ** 2);
}

export function extractionToPatientPatch(extraction: CardExtraction) {
  return {
    first_name: clean(extraction.patient.first_name),
    last_name: clean(extraction.patient.last_name),
    date_of_birth: clean(extraction.patient.date_of_birth),
    gender: extraction.patient.gender || "",
    phone: clean(extraction.patient.phone),
    email: clean(extraction.patient.email),
    emergency_contact_name: clean(extraction.patient.emergency_contact_name),
    emergency_contact_phone: clean(extraction.patient.emergency_contact_phone),
    medical_conditions: extraction.checked_conditions.join(", "),
    medications: clean(extraction.patient.medications),
  };
}

export function mergeNonBlank<T extends object>(current: T, incoming: Partial<T>): T {
  const merged = { ...current };
  Object.entries(incoming).forEach(([key, value]) => {
    if (typeof value === "string" ? value.trim().length > 0 : value !== null && value !== undefined) {
      (merged as Record<string, unknown>)[key] = value;
    }
  });
  return merged;
}

export function mergeConditionLists(existing: string, captured: string): string {
  const conditions = [...existing.split(","), ...captured.split(",")]
    .map((item) => item.trim())
    .filter(Boolean);
  return [...new Set(conditions)].join(", ");
}

export function extractionToScreeningDraft(extraction: CardExtraction): ScreeningDraft {
  const value = extraction.screening;
  const heightCm = value.height_cm ?? convertHeightToCm(value.height_feet, value.height_inches);
  const weightKg = value.weight_kg ?? convertWeightToKg(value.weight_lbs);
  const bmi = calculateBmi(weightKg, heightCm) ?? value.bmi;

  return {
    height: numberText(heightCm),
    weight: numberText(weightKg),
    bmi: numberText(bmi),
    blood_pressure_systolic: numberText(value.blood_pressure_systolic, 0),
    blood_pressure_diastolic: numberText(value.blood_pressure_diastolic, 0),
    heart_rate: numberText(value.heart_rate, 0),
    blood_sugar: numberText(value.blood_sugar),
    cholesterol: numberText(value.cholesterol),
    urine: clean(value.urine),
  };
}

export function mergeScreeningDraft(current: ScreeningDraft, captured: ScreeningDraft): ScreeningDraft {
  return mergeNonBlank(current, captured);
}

interface ServiceRecord {
  id: string;
  name: string;
}

const serviceMatchers: Record<string, RegExp> = {
  "Vitals Check": /know your numbers/i,
  "Doctors Visit": /general consultation/i,
  "General Medical Review": /general consultation/i,
  Dental: /dental/i,
  Optical: /optical|optician/i,
  "Back to School": /back to school/i,
  HIV: /hiv/i,
};

export function mapCardServices(labels: string[], services: ServiceRecord[], gender?: string, choice?: CardExtraction["pap_prostate_choice"]) {
  const serviceIds = new Set<string>();
  const unmatched: string[] = [];
  let papProstateNeedsReview = false;

  labels.forEach((label) => {
    if (label === "PAP Smear/Prostate") {
      const expected = gender === "male" ? "prostate" : gender === "female" ? "pap" : null;
      const conflict = choice === "unclear" || (choice && choice !== expected);
      const service = expected && !conflict && services.find((item) => expected === "prostate" ? /prostate/i.test(item.name) : /pap|smear/i.test(item.name));
      if (service) serviceIds.add(service.id);
      else papProstateNeedsReview = true;
      return;
    }
    const matcher = serviceMatchers[label];
    const service = matcher && services.find((item) => matcher.test(item.name));
    if (service) serviceIds.add(service.id);
    else unmatched.push(label);
  });

  return { serviceIds: [...serviceIds], unmatched, papProstateNeedsReview };
}

export function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  return year > 0 && date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export function localToday(): string {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
