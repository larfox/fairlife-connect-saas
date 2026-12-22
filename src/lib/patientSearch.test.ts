import { describe, expect, it } from "vitest";
import { patientMatchesSearch, patientNameSearchVariants } from "./patientSearch";

const patient = {
  first_name: "John",
  last_name: "Brown",
  patient_number: "P001327",
  phone: "876-974-1412",
  email: "patient@hospital.com",
};

describe("patient search", () => {
  it("matches a complete name stored as separate first and last names", () => {
    expect(patientMatchesSearch(patient, "John Brown")).toBe(true);
    expect(patientMatchesSearch(patient, "  john   brown  ")).toBe(true);
    expect(patientMatchesSearch(patient, "Brown John")).toBe(true);
  });

  it("keeps partial-name, patient-number, phone, and email matching", () => {
    expect(patientMatchesSearch(patient, "john")).toBe(true);
    expect(patientMatchesSearch(patient, "brown")).toBe(true);
    expect(patientMatchesSearch(patient, "P001327")).toBe(true);
    expect(patientMatchesSearch(patient, "974-1412")).toBe(true);
    expect(patientMatchesSearch(patient, "PATIENT@HOSPITAL.COM")).toBe(true);
    expect(patientMatchesSearch(patient, "Jane Brown")).toBe(false);
  });

  it("builds first/last and reversed database lookups for complete names", () => {
    expect(patientNameSearchVariants("John Brown")).toEqual([
      { firstName: "john", lastName: "brown" },
      { firstName: "brown", lastName: "john" },
    ]);
    expect(patientNameSearchVariants("John")).toEqual([]);
  });
});
