import { assertEquals } from "jsr:@std/assert@1.0.0";
import { handleRequest } from "./index.ts";

const validExtraction = {
  patient: {
    first_name: "John", last_name: "Brown", date_of_birth: "1985-12-03", gender: "male",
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
