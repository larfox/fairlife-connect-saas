import { z } from "npm:zod@3.23.8";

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

const nullableString = z.union([z.string(), z.null()]);
const nullableNumber = z.union([z.number().finite(), z.null()]);

export const cardExtractionSchema = z.object({
  registration_date: nullableString,
  gender_crossed_out: z.enum(["male", "female", "both", "neither", "unclear"]),
  pap_prostate_choice: z.union([z.enum(["pap", "prostate", "unclear"]), z.null()]),
  patient: z.object({
    first_name: nullableString,
    last_name: nullableString,
    date_of_birth: nullableString,
    gender: z.union([z.enum(["male", "female"]), z.null()]),
    phone: nullableString,
    email: nullableString,
    parish_name: nullableString,
    town_name: nullableString,
    emergency_contact_name: nullableString,
    emergency_contact_phone: nullableString,
    medications: nullableString,
  }).strict(),
  screening: z.object({
    height_feet: nullableNumber,
    height_inches: nullableNumber,
    height_cm: nullableNumber,
    weight_lbs: nullableNumber,
    weight_kg: nullableNumber,
    blood_pressure_systolic: nullableNumber,
    blood_pressure_diastolic: nullableNumber,
    heart_rate: nullableNumber,
    blood_sugar: nullableNumber,
    cholesterol: nullableNumber,
    bmi: nullableNumber,
    urine: nullableString,
  }).strict(),
  checked_conditions: z.array(z.enum(CARD_CONDITIONS)),
  checked_services: z.array(z.enum(CARD_SERVICES)),
  uncertain_fields: z.array(z.string()),
}).strict();

export const captureRequestSchema = z.object({
  imageBase64: z.string().min(1).max(14_000_000).regex(/^[A-Za-z0-9+/=\r\n]+$/),
  mimeType: z.enum(["image/jpeg", "image/png", "image/webp"]),
}).strict();

export type CardExtraction = z.infer<typeof cardExtractionSchema>;

export function normalizeCardExtraction(card: CardExtraction): CardExtraction {
  const result = { ...card, patient: { ...card.patient }, uncertain_fields: [...card.uncertain_fields] };
  result.patient.gender = card.gender_crossed_out === "male" ? "female" : card.gender_crossed_out === "female" ? "male" : null;
  if (!result.patient.gender) result.uncertain_fields.push("gender");
  for (const field of ["registration_date", "date_of_birth"] as const) {
    const value = field === "registration_date" ? result.registration_date : result.patient.date_of_birth;
    const date = new Date(`${value}T00:00:00Z`);
    const valid = value && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
    if (!valid) {
      if (field === "registration_date") result.registration_date = null;
      else result.patient.date_of_birth = null;
      result.uncertain_fields.push(field);
    }
  }
  result.uncertain_fields = [...new Set(result.uncertain_fields)];
  return result;
}
