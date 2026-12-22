export interface PatientSearchFields {
  first_name?: string | null;
  last_name?: string | null;
  patient_number?: string | null;
  phone?: string | null;
  email?: string | null;
}

export interface PatientNameSearchVariant {
  firstName: string;
  lastName: string;
}

const normalize = (value?: string | null) => (value || "").trim().toLowerCase().replace(/\s+/g, " ");

export function patientMatchesSearch(patient: PatientSearchFields, searchTerm: string) {
  const needle = normalize(searchTerm);
  if (!needle) return true;

  const firstName = patient.first_name || "";
  const lastName = patient.last_name || "";
  const searchableValues = [
    `${firstName} ${lastName}`,
    `${lastName} ${firstName}`,
    firstName,
    lastName,
    patient.patient_number,
    patient.phone,
    patient.email,
  ];

  return searchableValues.some((value) => normalize(value).includes(needle));
}

export function patientNameSearchVariants(searchTerm: string): PatientNameSearchVariant[] {
  const parts = normalize(searchTerm).split(" ").filter(Boolean);
  if (parts.length < 2) return [];

  const firstName = parts[0];
  const lastName = parts.slice(1).join(" ");
  const variants = [{ firstName, lastName }];
  if (firstName !== lastName) variants.push({ firstName: lastName, lastName: firstName });
  return variants;
}
