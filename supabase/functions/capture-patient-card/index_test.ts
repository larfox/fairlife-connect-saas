import { assertEquals } from "jsr:@std/assert@1.0.0";
import { normalizeCardExtraction } from "./schema.ts";
import { handleRequest } from "./index.ts";

const validExtraction = {
  registration_date: "2026-12-21",
  gender_crossed_out: "female" as const,
  pap_prostate_choice: null,
  patient: {
    first_name: "John", last_name: "Brown", date_of_birth: "1985-12-03", gender: "male" as const,
    phone: null, email: null, parish_name: null, town_name: null,
    emergency_contact_name: null, emergency_contact_phone: null, medications: null,
  },
  screening: {
    height_feet: null, height_inches: null, height_cm: null, weight_lbs: null, weight_kg: null,
    blood_pressure_systolic: null, blood_pressure_diastolic: null, heart_rate: null,
    blood_sugar: null, cholesterol: null, bmi: null, urine: null,
  },
  checked_conditions: [],
  checked_services: [],
  uncertain_fields: [],
};

const request = (body: unknown) => new Request("https://example.test/capture-patient-card", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

const validBody = { imageBase64: "aGVsbG8=", mimeType: "image/jpeg" };

Deno.test("rejects an unauthenticated caller without reading the image", async () => {
  let extracted = false;
  const response = await handleRequest(request(validBody), {
    authenticate: () => Promise.resolve(false),
    extract: () => { extracted = true; return Promise.resolve(validExtraction); },
  });
  assertEquals(response.status, 401);
  assertEquals(extracted, false);
});

Deno.test("returns field errors for an invalid image request", async () => {
  const response = await handleRequest(request({ imageBase64: "", mimeType: "image/gif" }), {
    authenticate: () => Promise.resolve(true),
    extract: () => Promise.resolve(validExtraction),
  });
  assertEquals(response.status, 400);
  const body = await response.json();
  assertEquals(Boolean(body.fields.imageBase64), true);
  assertEquals(Boolean(body.fields.mimeType), true);
});

Deno.test("rejects malformed model output instead of saving a partial draft", async () => {
  const response = await handleRequest(request(validBody), {
    authenticate: () => Promise.resolve(true),
    extract: () => Promise.resolve({ patient: { first_name: "John" } }),
  });
  assertEquals(response.status, 422);
});

Deno.test("returns a validated structured draft for staff review", async () => {
  const response = await handleRequest(request(validBody), {
    authenticate: () => Promise.resolve(true),
    extract: () => Promise.resolve(validExtraction),
  });
  assertEquals(response.status, 200);
  const body = await response.json();
  assertEquals(body.extraction.patient.first_name, "John");
  assertEquals(body.extraction.checked_services, []);
});

Deno.test("answers cross-origin preflight requests", async () => {
  const response = await handleRequest(new Request("https://example.test/capture-patient-card", { method: "OPTIONS" }));
  assertEquals(response.status, 200);
  assertEquals(response.headers.get("access-control-allow-origin"), "*");
});

Deno.test("crossed-out Male is excluded and leaves Female", () => {
  assertEquals(normalizeCardExtraction({ ...validExtraction, gender_crossed_out: "male" }).patient.gender, "female");
});
Deno.test("crossed-out Female is excluded and leaves Male", () => {
  assertEquals(normalizeCardExtraction(validExtraction).patient.gender, "male");
});
Deno.test("ambiguous gender marks require review", () => {
  for (const mark of ["both", "neither", "unclear"] as const) {
    const card = normalizeCardExtraction({ ...validExtraction, gender_crossed_out: mark });
    assertEquals(card.patient.gender, null);
    assertEquals(card.uncertain_fields.includes("gender"), true);
  }
});
Deno.test("registration date and DOB are distinct and invalid dates are flagged", () => {
  const card = normalizeCardExtraction(validExtraction);
  assertEquals(card.registration_date, "2026-12-21");
  assertEquals(card.patient.date_of_birth, "1985-12-03");
  const invalid = normalizeCardExtraction({ ...validExtraction, registration_date: "2026-02-30", patient: { ...validExtraction.patient, date_of_birth: null } });
  assertEquals(invalid.registration_date, null);
  assertEquals(invalid.patient.date_of_birth, null);
  assertEquals(invalid.uncertain_fields.includes("registration_date"), true);
  assertEquals(invalid.uncertain_fields.includes("date_of_birth"), true);
});
