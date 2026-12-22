import { useEffect, useRef, useState } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { useToast } from "@/hooks/use-toast";
import { useQuery } from "@tanstack/react-query";
import type { Tables } from "@/integrations/supabase/types";
import { usePatientRegistration } from "@/hooks/usePatientRegistration";
import { supabase } from "@/integrations/supabase/client";
import {
  emptyScreeningDraft,
  extractionToPatientPatch,
  extractionToScreeningDraft,
  mapCardServices,
  isCalendarDate,
  localToday,
  mergeScreeningDraft,
  locationNameKey,
  type CardExtraction,
  type ScreeningDraft,
} from "@/lib/cardCapture";
import AutocompletePatientSearch from "./AutocompletePatientSearch";
import CardCameraDialog from "./CardCameraDialog";
import PatientDetailsModal from "./PatientDetailsModalWithPermissions";
import OriginalCardDialog from "../patient/OriginalCardDialog";
import type { CaptureSaveResult } from "@/lib/captureRegistration";
import { PatientBasicInfoForm } from "./forms/PatientBasicInfoForm";
import { PatientMedicalInfoForm } from "./forms/PatientMedicalInfoForm";
import { ServiceSelectionForm } from "./forms/ServiceSelectionForm";
import { AlertCircle, Camera, CheckCircle2, FileImage, Loader2, RotateCcw, Save, ScanLine, Upload } from "lucide-react";

interface CaptureDigitallyProps {
  selectedEvent: any;
  services: Tables<"services">[];
  onRegistrationComplete: () => void;
  onBackToRegistration: () => void;
}

type PatientKind = "new" | "existing";

const fileToBase64 = (file: File): Promise<string> => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => {
    const result = String(reader.result || "");
    resolve(result.slice(result.indexOf(",") + 1));
  };
  reader.onerror = () => reject(new Error("The image could not be opened. Choose it again."));
  reader.readAsDataURL(file);
});

const screeningText = (value: unknown) => value === null || value === undefined ? "" : String(value);

const CaptureDigitally = ({ selectedEvent, services, onRegistrationComplete, onBackToRegistration }: CaptureDigitallyProps) => {
  const [cardFile, setCardFile] = useState<File | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [previewUrl, setPreviewUrl] = useState("");
  const [patientKind, setPatientKind] = useState<PatientKind | "">("");
  const [existingPatient, setExistingPatient] = useState<any | null>(null);
  const [registrationDate, setRegistrationDate] = useState("");
  const [papProstateReviewed, setPapProstateReviewed] = useState(false);
  const managedServiceRef = useRef<string | null>(null);
  const [extraction, setExtraction] = useState<CardExtraction | null>(null);
  const [screening, setScreening] = useState<ScreeningDraft>(emptyScreeningDraft);
  const [reading, setReading] = useState(false);
  const [readError, setReadError] = useState("");
  const [reviewNotes, setReviewNotes] = useState<string[]>([]);
  const [savedResult, setSavedResult] = useState<CaptureSaveResult | null>(null);
  const [viewSavedPatient, setViewSavedPatient] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const existingSearchRef = useRef<HTMLDivElement>(null);
  const { toast } = useToast();
  const registration = usePatientRegistration(selectedEvent, onRegistrationComplete);
  const { data: parishes = [] } = useQuery({
    queryKey: ["capture-digitally-parishes"],
    queryFn: async () => {
      const { data, error } = await supabase.from("parishes").select("*").order("name");
      if (error) throw error;
      return data;
    },
  });

  useEffect(() => {
    if (!cardFile) {
      setPreviewUrl("");
      return;
    }
    const url = URL.createObjectURL(cardFile);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [cardFile]);

  // Bring the patient search to the top of the screen instead of leaving it under the card picture.
  useEffect(() => {
    if (patientKind === "existing" && !existingPatient) {
      existingSearchRef.current?.scrollIntoView?.({ block: "start" });
    }
  }, [patientKind, existingPatient]);

  const clearReview = () => {
    setExtraction(null);
    setRegistrationDate("");
    setPapProstateReviewed(false);
    if (managedServiceRef.current) registration.replaceCapturedGenderService(managedServiceRef.current, null);
    managedServiceRef.current = null;
    setScreening(emptyScreeningDraft);
    setReviewNotes([]);
    setReadError("");
    setSavedResult(null);
  };

  const chooseFile = (file?: File) => {
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      toast({ title: "Unsupported image", description: "Choose a JPEG, PNG, or WebP image.", variant: "destructive" });
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      toast({ title: "Image is too large", description: "Choose an image smaller than 10 MB.", variant: "destructive" });
      return;
    }
    setCardFile(file);
    clearReview();
  };

  const changePatientKind = (kind: PatientKind) => {
    setPatientKind(kind);
    setExistingPatient(null);
    registration.resetCaptureForm();
    clearReview();
  };

  const selectExistingPatient = async (patient: any) => {
    setExistingPatient(patient);
    registration.populateFromExistingPatient(patient);
    clearReview();

    const currentVisit = patient.patient_visits?.find((visit: any) => visit.event_id === selectedEvent.id);
    if (!currentVisit) return;
    setRegistrationDate(currentVisit.visit_date || "");
    const { data, error } = await supabase
      .from("basic_screening")
      .select("*")
      .eq("patient_visit_id", currentVisit.id)
      .maybeSingle();
    if (error) {
      toast({ title: "Screening could not be loaded", description: "Existing screening values will remain unchanged unless you enter replacements.", variant: "destructive" });
      return;
    }
    if (data) {
      setScreening({
        height: screeningText(data.height),
        weight: screeningText(data.weight),
        bmi: screeningText(data.bmi),
        blood_pressure_systolic: screeningText(data.blood_pressure_systolic),
        blood_pressure_diastolic: screeningText(data.blood_pressure_diastolic),
        heart_rate: screeningText(data.heart_rate),
        blood_sugar: screeningText(data.blood_sugar),
        cholesterol: screeningText(data.cholesterol),
        urine: data.urine || "",
      });
    }
  };

  const matchLocation = async (card: CardExtraction) => {
    const notes: string[] = [];
    let parishId = "";
    let townId = "";
    const parishName = card.patient.parish_name?.trim();
    const townName = card.patient.town_name?.trim();

    if (parishName) {
      const { data: parishes, error } = await supabase.from("parishes").select("id, name");
      if (error) throw error;
      const parish = parishes?.find((item) => locationNameKey(item.name) === locationNameKey(parishName));
      if (parish) {
        parishId = parish.id;
        if (townName) {
          const { data: towns, error: townError } = await supabase
            .from("towns")
            .select("id, name")
            .eq("parish_id", parishId);
          if (townError) throw townError;
          const town = towns?.find((item) => locationNameKey(item.name) === locationNameKey(townName));
          if (town) townId = town.id;
          else notes.push(`Card town “${townName}” did not match ${parish.name}. Select it below or enter it as a custom town; nothing was created automatically.`);
        }
      } else {
        notes.push(`Card parish “${parishName}” did not match the parish list. Select the correct parish and town below.`);
      }
    }
    return { parishId, townId, notes };
  };

  const readCard = async () => {
    if (!cardFile || !patientKind) return;
    if (patientKind === "existing" && !existingPatient) {
      setReadError("Select the existing patient before reading the card.");
      return;
    }
    if (!navigator.onLine) {
      setReadError("Card reading needs an internet connection. Your image and choices are still here; reconnect and retry.");
      return;
    }

    setReading(true);
    setReadError("");
    try {
      const imageBase64 = await fileToBase64(cardFile);
      const { data, error } = await supabase.functions.invoke("capture-patient-card", {
        body: { imageBase64, mimeType: cardFile.type },
      });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      const card = data?.extraction as CardExtraction | undefined;
      if (!card) throw new Error("No card details were returned");

      const location = await matchLocation(card);
      registration.applyCapturedCard(
        extractionToPatientPatch(card),
        mapCardServices(card.checked_services.filter((label) => label !== "PAP Smear/Prostate"), services).serviceIds,
        { parish_id: location.parishId, town_id: location.townId },
      );
      setScreening((current) => patientKind === "existing"
        ? mergeScreeningDraft(current, extractionToScreeningDraft(card))
        : extractionToScreeningDraft(card));

      const cardDate = card.registration_date || "";
      const currentVisit = existingPatient?.patient_visits?.find((visit: any) => visit.event_id === selectedEvent.id);
      setRegistrationDate(isCalendarDate(cardDate) ? cardDate : currentVisit?.visit_date || (patientKind === "new" ? localToday() : ""));
      setPapProstateReviewed(false);
      const serviceMapping = mapCardServices(card.checked_services, services, card.patient.gender, card.pap_prostate_choice);
      const notes = [...location.notes];
      if (serviceMapping.unmatched.length) {
        notes.push(`No service was selected automatically for: ${serviceMapping.unmatched.join(", ")}. Choose the appropriate service below if needed.`);
      }
      if (!isCalendarDate(cardDate)) notes.push("The card's top-right registration date was blank or unclear. Check Registration date below; the existing visit date is kept, or today's date is used for a new patient.");
      if (card.uncertain_fields.length) {
        notes.push(`Check these handwritten or unclear fields against the image: ${card.uncertain_fields.join(", ")}.`);
      }
      notes.push("Review every lifted value. Nothing has been saved yet.");
      setReviewNotes(notes);
      setExtraction(card);
    } catch (error) {
      console.error("Card capture failed", error);
      setReadError("The card could not be read. Your image is still here. Retake it for a clearer picture, retry, or use Registration to enter the details manually.");
    } finally {
      setReading(false);
    }
  };

  const papProstateRequested = extraction?.checked_services.includes("PAP Smear/Prostate") || false;
  const papMapping = mapCardServices(papProstateRequested ? ["PAP Smear/Prostate"] : [], services, registration.patientData.gender, papProstateReviewed ? null : extraction?.pap_prostate_choice);
  const rawPapMapping = mapCardServices(papProstateRequested ? ["PAP Smear/Prostate"] : [], services, registration.patientData.gender, extraction?.pap_prostate_choice);

  useEffect(() => {
    const nextId = papMapping.serviceIds[0] || null;
    if (managedServiceRef.current !== nextId) {
      registration.replaceCapturedGenderService(managedServiceRef.current, nextId);
      managedServiceRef.current = nextId;
    }
  }, [extraction, registration.patientData.gender, papProstateReviewed, services]);

  const updateScreening = (field: keyof ScreeningDraft, value: string) => {
    setScreening((current) => {
      const next = { ...current, [field]: value };
      if (field === "height" || field === "weight") {
        const height = Number(next.height);
        const weight = Number(next.weight);
        next.bmi = height > 0 && weight > 0 ? (weight / ((height / 100) ** 2)).toFixed(1) : next.bmi;
      }
      return next;
    });
  };

  const save = async () => {
    if (!cardFile) return;
    if (registrationDate && !isCalendarDate(registrationDate)) {
      toast({ title: "Check registration date", description: "Enter a valid calendar date.", variant: "destructive" });
      return;
    }
    if (papMapping.papProstateNeedsReview) {
      toast({ title: "Review PAP smear/prostate", description: "Correct the gender and confirm conflicting card marks before saving.", variant: "destructive" });
      return;
    }
    const result = await registration.saveCapturedCard({ existingPatient, screening, cardFile, registrationDate, papProstateRequested, papProstateChoice: extraction?.pap_prostate_choice, papProstateReviewed });
    if (result) setSavedResult(result);
  };

  const captureAnother = () => {
    setCardFile(null);
    setPatientKind("");
    setExistingPatient(null);
    setViewSavedPatient(false);
    registration.resetCaptureForm();
    clearReview();
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  if (savedResult) {
    return (
      <>
        <Card>
          <CardContent className="flex flex-col items-center gap-4 py-10 text-center">
            <CheckCircle2 className="h-12 w-12 text-secondary" />
            <div>
              <h2 className="text-2xl font-bold">Card registration saved</h2>
              <p className="mt-3 text-lg font-semibold">
                {savedResult.patient.first_name} {savedResult.patient.last_name}
              </p>
              {savedResult.patient.patient_number && (
                <p className="mt-1 text-sm text-muted-foreground">Patient number <strong className="text-foreground">{savedResult.patient.patient_number}</strong></p>
              )}
              <p className="mt-2 text-muted-foreground">Queue number <strong className="text-foreground">{savedResult.queueNumber}</strong></p>
              <p className="mt-1 text-sm text-muted-foreground">Saved to <strong className="text-foreground">{selectedEvent.name}</strong></p>
              <p className="mt-2 text-sm text-muted-foreground">
                {savedResult.imageSaved ? "The original card is privately attached to this visit." : "The details were saved, but the original card could not be attached."}
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-2">
              <Button onClick={() => setViewSavedPatient(true)}>View patient record</Button>
              {savedResult.cardImagePath && <OriginalCardDialog cardImagePath={savedResult.cardImagePath} />}
              <Button variant="outline" onClick={onBackToRegistration}>Back to Registration</Button>
              <Button variant="outline" onClick={captureAnother}>Capture another card</Button>
            </div>
          </CardContent>
        </Card>
        {viewSavedPatient && (
          <PatientDetailsModal
            patient={savedResult.patient}
            eventId={selectedEvent.id}
            isOpen={viewSavedPatient}
            onClose={() => setViewSavedPatient(false)}
          />
        )}
      </>
    );
  }

  const screeningFields: { key: keyof ScreeningDraft; label: string; type?: string; step?: string }[] = [
    { key: "height", label: "Height (cm)", type: "number", step: "0.1" },
    { key: "weight", label: "Weight (kg)", type: "number", step: "0.1" },
    { key: "bmi", label: "BMI", type: "number", step: "0.1" },
    { key: "blood_pressure_systolic", label: "BP Systolic (mmHg)", type: "number", step: "1" },
    { key: "blood_pressure_diastolic", label: "BP Diastolic (mmHg)", type: "number", step: "1" },
    { key: "heart_rate", label: "Pulse (bpm)", type: "number", step: "1" },
    { key: "blood_sugar", label: "Blood Sugar (mg/dL)", type: "number", step: "1" },
    { key: "cholesterol", label: "Cholesterol (mg/dL)", type: "number", step: "1" },
  ];

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><ScanLine className="h-5 w-5" /> Capture Digitally</CardTitle>
          <CardDescription>Take a photo or upload a scan. Staff review every detail before anything is saved.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <input
            ref={fileInputRef}
            id="patient-card-image"
            type="file"
            aria-label="Scan image file"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            onChange={(event) => { chooseFile(event.target.files?.[0]); event.target.value = ""; }}
          />
          <div className="flex flex-wrap gap-2">
            <Button type="button" onClick={() => setCameraOpen(true)}><Camera className="mr-2 h-4 w-4" />Use camera</Button>
            <Button type="button" variant="outline" onClick={() => fileInputRef.current?.click()}><Upload className="mr-2 h-4 w-4" />Import scan</Button>
            {cardFile && <Badge variant="outline" className="px-3 py-2"><FileImage className="mr-1 h-4 w-4" />{cardFile.name}</Badge>}
          </div>
          {previewUrl && (
            <div className="max-w-2xl overflow-hidden rounded-lg border bg-card">
              <img src={previewUrl} alt="Original patient information card selected for capture" className="max-h-[32rem] w-full object-contain" />
            </div>
          )}
          <p className="text-xs text-muted-foreground">JPEG, PNG, or WebP up to 10 MB. Reading and saving the original image require an internet connection.</p>
          {cameraOpen && <CardCameraDialog
            onClose={() => setCameraOpen(false)}
            onAccept={(file) => { chooseFile(file); setCameraOpen(false); }}
            onImport={() => { setCameraOpen(false); fileInputRef.current?.click(); }}
          />}
        </CardContent>
      </Card>

      {cardFile && (
        <Card>
          <CardHeader>
            <CardTitle>Is this a new or existing patient?</CardTitle>
            <CardDescription>Existing details are kept when the card leaves a field blank or unreadable.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <RadioGroup value={patientKind} onValueChange={(value) => changePatientKind(value as PatientKind)} className="grid gap-3 sm:grid-cols-2">
              <Label htmlFor="patient-new" className="flex cursor-pointer items-center gap-3 rounded-lg border bg-card p-4">
                <RadioGroupItem id="patient-new" value="new" /> New patient — create a record
              </Label>
              <Label htmlFor="patient-existing" className="flex cursor-pointer items-center gap-3 rounded-lg border bg-card p-4">
                <RadioGroupItem id="patient-existing" value="existing" /> Existing patient — update a record
              </Label>
            </RadioGroup>
            {patientKind === "existing" && !existingPatient && (
              <div ref={existingSearchRef} className="scroll-mt-16">
                <AutocompletePatientSearch onPatientSelect={selectExistingPatient} selectedEvent={selectedEvent} resultsPresentation="dialog" />
              </div>
            )}
            {existingPatient && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted p-3">
                <p className="text-sm">Updating <strong>{existingPatient.first_name} {existingPatient.last_name}</strong>{existingPatient.patient_number ? ` (${existingPatient.patient_number})` : ""}</p>
                <Button type="button" variant="outline" size="sm" onClick={() => changePatientKind("existing")}>Change patient</Button>
              </div>
            )}
            {readError && (
              <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertTitle>Card not read</AlertTitle>
                <AlertDescription>{readError}</AlertDescription>
              </Alert>
            )}
            <Button
              type="button"
              onClick={readCard}
              disabled={reading || !patientKind || (patientKind === "existing" && !existingPatient)}
            >
              {reading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : extraction ? <RotateCcw className="mr-2 h-4 w-4" /> : <Upload className="mr-2 h-4 w-4" />}
              {reading ? "Reading card…" : extraction ? "Read card again" : "Read card"}
            </Button>
            <p className="text-xs text-muted-foreground" aria-live="polite">The image and any entered choices stay here if reading fails.</p>
          </CardContent>
        </Card>
      )}

      {extraction && (
        <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); void save(); }}>
          <Alert>
            <AlertCircle className="h-4 w-4" />
            <AlertTitle>Review required — this is only a draft</AlertTitle>
            <AlertDescription>
              <ul className="list-disc space-y-1 pl-5">
                {reviewNotes.map((note) => <li key={note}>{note}</li>)}
              </ul>
            </AlertDescription>
          </Alert>

          <Card>
            <CardHeader><CardTitle>Basic information</CardTitle><CardDescription>Correct any lifted details against the original image above.</CardDescription></CardHeader>
            <CardContent className="space-y-4">
              <div className="max-w-sm space-y-2">
                <Label htmlFor="capture-registration-date">Registration date</Label>
                <Input id="capture-registration-date" type="date" value={registrationDate} onChange={(event) => setRegistrationDate(event.target.value)} />
                <p className="text-xs text-muted-foreground">From the top-right corner of the card. Saved with this event's visit, not as date of birth. Leave blank to keep the existing visit date or use today's date for a new visit.</p>
              </div>
              <PatientBasicInfoForm patientData={registration.patientData} parishes={parishes} onChange={registration.updatePatientData} />
              <PatientMedicalInfoForm patientData={registration.patientData} onChange={registration.updatePatientData} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Screening information</CardTitle><CardDescription>Height and weight are shown in cm and kg. Blank values will not erase an existing screening.</CardDescription></CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {screeningFields.map((field) => (
                <div key={field.key} className="space-y-2">
                  <Label htmlFor={`capture-${field.key}`}>{field.label}</Label>
                  <Input
                    id={`capture-${field.key}`}
                    type={field.type}
                    step={field.step}
                    value={screening[field.key]}
                    onChange={(event) => updateScreening(field.key, event.target.value)}
                  />
                </div>
              ))}
              <div className="space-y-2">
                <Label htmlFor="capture-urine">Urine</Label>
                <Input id="capture-urine" value={screening.urine} onChange={(event) => updateScreening("urine", event.target.value)} />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Services</CardTitle><CardDescription>Know Your Numbers remains required. Existing services are kept; unchecked card boxes do not remove them.</CardDescription></CardHeader>
            <CardContent className="space-y-4">
              {papProstateRequested && (
                <Alert>
                  <AlertTitle>PAP smear/prostate requested</AlertTitle>
                  <AlertDescription>
                    <p>Male patients: Prostate Screening. Female patients: Paps Smears. The selection follows the reviewed gender.</p>
                    {rawPapMapping.papProstateNeedsReview && <div className="mt-2 space-y-2">
                      <p>The gender, card marks, or available service needs review. Correct the gender and check the original card.</p>
                      <div className="flex items-center gap-2">
                        <Checkbox id="capture-pap-reviewed" checked={papProstateReviewed} onCheckedChange={(checked) => setPapProstateReviewed(checked === true)} />
                        <Label htmlFor="capture-pap-reviewed">I reviewed the PAP smear/prostate choice against the patient's gender</Label>
                      </div>
                    </div>}
                    {papMapping.papProstateNeedsReview && <p className="mt-2 font-medium">Resolve this choice before saving. Both services will not be selected automatically.</p>}
                  </AlertDescription>
                </Alert>
              )}
              <ServiceSelectionForm
                services={services}
                selectedServices={registration.selectedServices}
                onServiceToggle={registration.handleServiceToggle}
                knowYourNumbersServiceId={registration.knowYourNumbersServiceId}
                patientGender={registration.patientData.gender}
              />
            </CardContent>
          </Card>

          <div className="sticky bottom-3 z-10 flex flex-wrap items-center justify-end gap-2 rounded-lg border bg-card p-3 shadow-lg">
            <p className="mr-auto text-sm text-muted-foreground">Saving to <strong className="text-foreground">{selectedEvent.name}</strong></p>
            <Button type="button" variant="outline" onClick={onBackToRegistration}>Cancel</Button>
            <Button type="submit" disabled={registration.loading}>
              {registration.loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
              {registration.loading ? "Saving…" : "Review & Save"}
            </Button>
          </div>
        </form>
      )}
    </div>
  );
};

export default CaptureDigitally;
