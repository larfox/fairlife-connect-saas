import { supabase } from "@/integrations/supabase/client";
import { logAudit } from "@/lib/audit";
import { mergeNonBlank, isCalendarDate, mapCardServices, type ScreeningDraft } from "@/lib/cardCapture";
import type { PatientData } from "@/hooks/usePatientRegistration";

interface SaveCapturedRegistrationInput {
  selectedEvent: { id: string; name?: string };
  patientData: PatientData;
  selectedServices: string[];
  knowYourNumbersServiceId: string;
  existingPatient: any | null;
  screening: ScreeningDraft;
  cardFile: File;
  registrationDate?: string;
  papProstateRequested?: boolean;
  papProstateChoice?: "pap" | "prostate" | "unclear" | null;
  papProstateReviewed?: boolean;
}

export interface CaptureSaveResult {
  patientId: string;
  visitId: string;
  queueNumber: number;
  imageSaved: boolean;
  isExistingPatient: boolean;
  cardImagePath: string | null;
  patient: {
    id: string;
    patient_number: string | null;
    first_name: string;
    last_name: string;
    [key: string]: unknown;
  };
}

const emptyToNull = (value: string) => value.trim() || null;
const optionalNumber = (value: string) => value.trim() ? Number(value) : null;
const optionalInteger = (value: string) => value.trim() ? Number.parseInt(value, 10) : null;

async function resolveTownId(patientData: PatientData): Promise<string | null> {
  if (patientData.town_id) return patientData.town_id;
  const townName = patientData.town_name.trim();
  if (!townName || !patientData.parish_id) return null;

  const { data: existingTown, error: lookupError } = await supabase
    .from("towns")
    .select("id")
    .eq("name", townName)
    .eq("parish_id", patientData.parish_id)
    .maybeSingle();
  if (lookupError) throw lookupError;
  if (existingTown) return existingTown.id;

  const { data: newTown, error: insertError } = await supabase
    .from("towns")
    .insert({ name: townName, parish_id: patientData.parish_id })
    .select("id")
    .single();
  if (insertError) throw insertError;
  return newTown.id;
}

async function assertNoDuplicate(patientData: PatientData) {
  const { data, error } = await supabase
    .from("patients")
    .select("id, first_name, last_name, patient_number")
    .ilike("first_name", patientData.first_name.trim())
    .ilike("last_name", patientData.last_name.trim())
    .eq("is_active", true)
    .limit(1);
  if (error) throw error;
  if (data?.length) {
    throw new Error("A patient with this name already exists. Go back, choose Existing patient, and select the matching record.");
  }
}

async function saveScreening(visitId: string, draft: ScreeningDraft) {
  if (!Object.values(draft).some((value) => value.trim())) return;

  const { data: existing, error: lookupError } = await supabase
    .from("basic_screening")
    .select("*")
    .eq("patient_visit_id", visitId)
    .maybeSingle();
  if (lookupError) throw lookupError;

  const payload = {
    patient_visit_id: visitId,
    height: optionalNumber(draft.height) ?? existing?.height ?? null,
    weight: optionalNumber(draft.weight) ?? existing?.weight ?? null,
    bmi: optionalNumber(draft.bmi) ?? existing?.bmi ?? null,
    blood_pressure_systolic: optionalInteger(draft.blood_pressure_systolic) ?? existing?.blood_pressure_systolic ?? null,
    blood_pressure_diastolic: optionalInteger(draft.blood_pressure_diastolic) ?? existing?.blood_pressure_diastolic ?? null,
    heart_rate: optionalInteger(draft.heart_rate) ?? existing?.heart_rate ?? null,
    blood_sugar: optionalInteger(draft.blood_sugar) ?? existing?.blood_sugar ?? null,
    cholesterol: optionalInteger(draft.cholesterol) ?? existing?.cholesterol ?? null,
    urine: emptyToNull(draft.urine) ?? existing?.urine ?? null,
  };

  const { error } = existing
    ? await supabase.from("basic_screening").update(payload).eq("id", existing.id)
    : await supabase.from("basic_screening").insert(payload);
  if (error) throw error;
}

export function getMissingServiceIds(existingIds: string[], selectedServices: string[], knowYourNumbersServiceId: string) {
  const requested = [...new Set([knowYourNumbersServiceId, ...selectedServices].filter(Boolean))];
  const existing = new Set(existingIds);
  return requested.filter((serviceId) => !existing.has(serviceId));
}

async function mergeServices(visitId: string, selectedServices: string[], knowYourNumbersServiceId: string) {
  let kynId = knowYourNumbersServiceId;
  if (!kynId) {
    const { data, error } = await supabase
      .from("services")
      .select("id")
      .ilike("name", "%know your numbers%")
      .single();
    if (error) throw error;
    kynId = data.id;
  }

  const { data: existing, error: lookupError } = await supabase
    .from("service_queue")
    .select("service_id, queue_position")
    .eq("patient_visit_id", visitId);
  if (lookupError) throw lookupError;

  const missingServiceIds = getMissingServiceIds((existing || []).map((row) => row.service_id), selectedServices, kynId);
  let nextPosition = Math.max(0, ...(existing || []).map((row) => row.queue_position || 0)) + 1;
  const entries = missingServiceIds
    .map((serviceId) => ({
      patient_visit_id: visitId,
      service_id: serviceId,
      queue_position: serviceId === kynId && !existing?.length ? 1 : nextPosition++,
      status: "waiting",
    }));

  if (entries.length) {
    const { error } = await supabase.from("service_queue").insert(entries);
    if (error) throw error;
  }
}

async function saveOriginalCard(eventId: string, visitId: string, cardFile: File): Promise<string | null> {
  try {
    const extension = cardFile.type === "image/png" ? "png" : cardFile.type === "image/webp" ? "webp" : "jpg";
    const path = `${eventId}/${visitId}/${crypto.randomUUID()}.${extension}`;
    const { error: uploadError } = await supabase.storage
      .from("patient-cards")
      .upload(path, cardFile, { contentType: cardFile.type, upsert: false });
    if (uploadError) throw uploadError;

    const { error: visitError } = await supabase
      .from("patient_visits")
      .update({ card_image_path: path })
      .eq("id", visitId);
    if (visitError) throw visitError;
    return path;
  } catch (error) {
    console.error("The registration was saved but the original card was not attached", error);
    return null;
  }
}

export async function saveCapturedRegistration({
  selectedEvent,
  patientData,
  selectedServices,
  knowYourNumbersServiceId,
  existingPatient,
  screening,
  cardFile,
  registrationDate,
  papProstateRequested,
  papProstateChoice,
  papProstateReviewed,
}: SaveCapturedRegistrationInput): Promise<CaptureSaveResult> {
  if (!navigator.onLine) throw new Error("Card reading and image upload need an internet connection. Your draft is still here; reconnect and try again.");
  if (!patientData.first_name.trim() || !patientData.last_name.trim()) {
    throw new Error("Enter at least the patient's first and last name.");
  }
  if (!cardFile) throw new Error("Choose the original card image before saving.");
  if (registrationDate && !isCalendarDate(registrationDate)) throw new Error("Enter a valid registration date.");
  if (papProstateRequested) {
    const { data: services, error } = await supabase.from("services").select("id, name").eq("is_active", true);
    if (error) throw error;
    const mapping = mapCardServices(["PAP Smear/Prostate"], services || [], patientData.gender, papProstateReviewed ? null : papProstateChoice);
    if (mapping.papProstateNeedsReview) throw new Error("Review the patient's gender and PAP smear/prostate choice before saving.");
    const relatedIds = new Set((services || []).filter((service) => /pap|smear|prostate/i.test(service.name)).map((service) => service.id));
    selectedServices = [...selectedServices.filter((id) => !relatedIds.has(id)), ...mapping.serviceIds];
  }
  if (!existingPatient) await assertNoDuplicate(patientData);

  const townId = await resolveTownId(patientData);
  const reviewedData = existingPatient
    ? mergeNonBlank(existingPatient, patientData)
    : patientData;
  const patientPayload = {
    first_name: reviewedData.first_name.trim(),
    last_name: reviewedData.last_name.trim(),
    date_of_birth: emptyToNull(reviewedData.date_of_birth || ""),
    gender: emptyToNull(reviewedData.gender || ""),
    phone: emptyToNull(reviewedData.phone || ""),
    email: emptyToNull(reviewedData.email || ""),
    parish_id: reviewedData.parish_id || null,
    town_id: townId || reviewedData.town_id || null,
    town_name: null,
    emergency_contact_name: emptyToNull(reviewedData.emergency_contact_name || ""),
    emergency_contact_phone: emptyToNull(reviewedData.emergency_contact_phone || ""),
    medical_conditions: emptyToNull(reviewedData.medical_conditions || ""),
    allergies: emptyToNull(reviewedData.allergies || ""),
    medications: emptyToNull(reviewedData.medications || ""),
    insurance_provider: emptyToNull(reviewedData.insurance_provider || ""),
    insurance_number: emptyToNull(reviewedData.insurance_number || ""),
  };

  let patientId = existingPatient?.id as string | undefined;
  let patientNumber = (existingPatient?.patient_number || null) as string | null;
  if (patientId) {
    const { error } = await supabase.from("patients").update(patientPayload).eq("id", patientId);
    if (error) throw error;
  } else {
    const { data, error } = await supabase
      .from("patients")
      .insert({ ...patientPayload, event_id: selectedEvent.id })
      .select("id, patient_number")
      .single();
    if (error) throw error;
    patientId = data.id;
    patientNumber = data.patient_number;
  }

  const { data: currentVisit, error: visitLookupError } = await supabase
    .from("patient_visits")
    .select("id, queue_number, visit_date")
    .eq("patient_id", patientId)
    .eq("event_id", selectedEvent.id)
    .maybeSingle();
  if (visitLookupError) throw visitLookupError;

  let visitId = currentVisit?.id as string | undefined;
  let queueNumber = currentVisit?.queue_number as number | undefined;
  if (!visitId) {
    const { data: latestVisits, error: latestError } = await supabase
      .from("patient_visits")
      .select("queue_number")
      .eq("event_id", selectedEvent.id)
      .order("queue_number", { ascending: false })
      .limit(1);
    if (latestError) throw latestError;
    queueNumber = (latestVisits?.[0]?.queue_number || 0) + 1;

    const { data: newVisit, error: visitError } = await supabase
      .from("patient_visits")
      .insert({
        patient_id: patientId,
        event_id: selectedEvent.id,
        queue_number: queueNumber,
        status: "checked_in",
        ...(registrationDate ? { visit_date: registrationDate } : {}),
      })
      .select("id")
      .single();
    if (visitError) throw visitError;
    visitId = newVisit.id;
  }

  if (currentVisit && registrationDate) {
    const { error } = await supabase.from("patient_visits").update({ visit_date: registrationDate }).eq("id", visitId).eq("event_id", selectedEvent.id);
    if (error) throw error;
  }

  await saveScreening(visitId, screening);
  await mergeServices(visitId, selectedServices, knowYourNumbersServiceId);
  const cardImagePath = await saveOriginalCard(selectedEvent.id, visitId, cardFile);
  const imageSaved = Boolean(cardImagePath);

  await logAudit({
    action: "patient_card_captured",
    entityType: "patient_visit",
    entityId: visitId,
    description: `${existingPatient ? "Updated" : "Created"} ${reviewedData.first_name} ${reviewedData.last_name} from an information card (queue #${queueNumber})`,
    metadata: {
      patient_id: patientId,
      event_id: selectedEvent.id,
      event_name: selectedEvent.name,
      patient_kind: existingPatient ? "existing" : "new",
      original_card_saved: imageSaved,
    },
  });

  return {
    patientId,
    visitId,
    queueNumber: queueNumber!,
    imageSaved,
    isExistingPatient: Boolean(existingPatient),
    cardImagePath,
    patient: {
      ...patientPayload,
      id: patientId,
      patient_number: patientNumber,
    },
  };
}
