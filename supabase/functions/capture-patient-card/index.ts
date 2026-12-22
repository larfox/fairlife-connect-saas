import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { createClient } from "npm:@supabase/supabase-js@2";
import { GatewayError, streamResponse } from "npm:@lovable.dev/ai-gateway@0.3.8";
import { z } from "npm:zod@3.23.8";
import type {} from "../_shared/ai-gateway/models.d.ts";
import { captureRequestSchema, cardExtractionSchema, normalizeCardExtraction } from "./schema.ts";

const jsonHeaders = { ...corsHeaders, "Content-Type": "application/json" };

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: jsonHeaders });

async function authenticateStaff(req: Request): Promise<boolean> {
  const authorization = req.headers.get("Authorization");
  if (!authorization) return false;

  const client = createClient(
    Deno.env.get("SUPABASE_URL") ?? "",
    Deno.env.get("SUPABASE_ANON_KEY") ?? "",
    { global: { headers: { Authorization: authorization } } },
  );
  const { data: { user }, error } = await client.auth.getUser();
  if (error || !user) return false;

  const { data: activeStaff, error: staffError } = await client.rpc("is_active_staff");
  return !staffError && activeStaff === true;
}

const nullableString = { type: ["string", "null"] };
const nullableNumber = { type: ["number", "null"] };

const extractionJsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["registration_date", "gender_crossed_out", "pap_prostate_choice", "patient", "screening", "checked_conditions", "checked_services", "uncertain_fields"],
  properties: {
    registration_date: nullableString,
    gender_crossed_out: { type: "string", enum: ["male", "female", "both", "neither", "unclear"] },
    pap_prostate_choice: { type: ["string", "null"], enum: ["pap", "prostate", "unclear", null] },
    patient: {
      type: "object",
      additionalProperties: false,
      required: ["first_name", "last_name", "date_of_birth", "gender", "phone", "email", "parish_name", "town_name", "emergency_contact_name", "emergency_contact_phone", "medications"],
      properties: {
        first_name: nullableString,
        last_name: nullableString,
        date_of_birth: nullableString,
        gender: { type: ["string", "null"], enum: ["male", "female", null] },
        phone: nullableString,
        email: nullableString,
        parish_name: nullableString,
        town_name: nullableString,
        emergency_contact_name: nullableString,
        emergency_contact_phone: nullableString,
        medications: nullableString,
      },
    },
    screening: {
      type: "object",
      additionalProperties: false,
      required: ["height_feet", "height_inches", "height_cm", "weight_lbs", "weight_kg", "blood_pressure_systolic", "blood_pressure_diastolic", "heart_rate", "blood_sugar", "cholesterol", "bmi", "urine"],
      properties: {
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
      },
    },
    checked_conditions: { type: "array", items: { type: "string", enum: ["Diabetes", "HIV", "TB", "Sickle", "Hypertension"] } },
    checked_services: { type: "array", items: { type: "string", enum: ["Vitals Check", "Doctors Visit", "General Medical Review", "PAP Smear/Prostate", "Dental", "Optical", "Back to School", "Emergency", "HIV"] } },
    uncertain_fields: { type: "array", items: { type: "string" } },
  },
};

export async function extractCard(imageBase64: string, mimeType: string): Promise<unknown> {
  const stream = await streamResponse({
    model: "openai/gpt-6-astra",
    reasoning: { effort: "low" },
    max_output_tokens: 4000,
    input: [{
      role: "user",
      content: [
        {
          type: "input_text",
          text: `Read this patient information card and return JSON only. Transcribe handwriting literally; do not invent missing details. Use null for blank or unreadable fields. Read registration_date ONLY from the top right corner. Read patient.date_of_birth ONLY beside D.O.B.; these dates are different and must never be substituted for each other. Convert unambiguous dates to YYYY-MM-DD; if day/month order is ambiguous, return null and flag the field. Read the Male/Female choices immediately below the registration date. A crossed-out word is EXCLUDED, not selected: Female crossed out means male; Male crossed out means female. Set gender_crossed_out to the excluded word, or both/neither/unclear as appropriate. If both, neither, or unclear, return null gender and flag gender for review. Split full names into first and last names. Use only the supplied gender values. Include a condition or service only when its checkbox is visibly ticked; unchecked boxes are not diagnoses or requests. For height such as 5'10, set height_feet=5 and height_inches=10 and leave height_cm null. For weight in lb, set weight_lbs and leave weight_kg null. Split BP into systolic and diastolic. Put unclear field names in uncertain_fields. The PAP Smear/Prostate entry has one option crossed out, meaning excluded. Set pap_prostate_choice to the remaining word (pap or prostate), unclear for ambiguous marks, or null if not requested. Include PAP Smear/Prostate in checked_services ONLY if the service checkbox is visibly selected; crossed-out wording alone is not a service request. For a requested service, male means Prostate and female means PAP smear. If the remaining service word conflicts with the patient's gender, flag pap_prostate_choice for review; do not silently resolve the conflict.`,
        },
        { type: "input_image", image_url: `data:${mimeType};base64,${imageBase64}`, detail: "high" },
      ],
    }],
    text: {
      format: {
        type: "json_schema",
        name: "patient_card_extraction",
        strict: true,
        schema: extractionJsonSchema,
      },
    },
  });

  let output = "";
  let refusal = "";
  let completed = false;
  for await (const event of stream) {
    if (event.type === "response.output_text.delta") output += event.delta;
    if (event.type === "response.refusal.delta") refusal += event.delta;
    if (event.type === "response.completed") completed = event.response.status === "completed";
    if (event.type === "response.incomplete") {
      throw new Error("Card reading did not complete");
    }
  }
  if (refusal) throw new Error("Card reading was refused");
  if (!completed || !output) throw new Error("Card reading returned no completed result");
  return JSON.parse(output);
}

interface Dependencies {
  authenticate: (req: Request) => Promise<boolean>;
  extract: (imageBase64: string, mimeType: string) => Promise<unknown>;
}

export async function handleRequest(
  req: Request,
  dependencies: Dependencies = { authenticate: authenticateStaff, extract: extractCard },
): Promise<Response> {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return jsonResponse({ error: "Method not allowed" }, 405);

  try {
    if (!await dependencies.authenticate(req)) {
      return jsonResponse({ error: "Active staff sign-in is required" }, 401);
    }

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return jsonResponse({ error: "A valid JSON request is required" }, 400);
    }
    const parsedRequest = captureRequestSchema.safeParse(body);
    if (!parsedRequest.success) {
      return jsonResponse({ error: "Choose a JPEG, PNG, or WebP image smaller than 10 MB", fields: parsedRequest.error.flatten().fieldErrors }, 400);
    }

    const extracted = await dependencies.extract(parsedRequest.data.imageBase64, parsedRequest.data.mimeType);
    const parsedExtraction = cardExtractionSchema.safeParse(extracted);
    if (!parsedExtraction.success) {
      console.error("Card reader returned an invalid structure", parsedExtraction.error.flatten());
      return jsonResponse({ error: "The card could not be read reliably. Please retake the photo or enter the details manually." }, 422);
    }
    return jsonResponse({ extraction: normalizeCardExtraction(parsedExtraction.data) });
  } catch (error) {
    if (error instanceof GatewayError) {
      console.error("Card reader gateway failure", { code: error.code, httpStatus: error.httpStatus, outcome: error.outcome, ids: error.ids });
    } else {
      console.error("Card reader failure", error instanceof Error ? error.message : "Unknown error");
    }
    return jsonResponse({ error: "The card could not be read. Your image is still here; please try again or enter the details manually." }, 500);
  }
}

if (import.meta.main) Deno.serve((req) => handleRequest(req));
