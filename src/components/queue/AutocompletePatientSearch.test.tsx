import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AutocompletePatientSearch from "./AutocompletePatientSearch";

const searchState = vi.hoisted(() => ({ patientAvailable: true }));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => {
      const ilikeFilters: { field: string; value: string }[] = [];
      const query: any = {
        select: () => query,
        or: () => query,
        ilike: (field: string, value: string) => {
          ilikeFilters.push({ field, value });
          return query;
        },
        order: () => query,
        limit: () => query,
        then: (resolve: (value: unknown) => unknown) => {
          const firstName = ilikeFilters.find((filter) => filter.field === "first_name")?.value;
          const lastName = ilikeFilters.find((filter) => filter.field === "last_name")?.value;
          const isForwardFullName = firstName === "%john%" && lastName === "%brown%";
          const patient = {
            id: "patient-id",
            patient_number: "P001327",
            first_name: "John",
            last_name: "Brown",
            phone: "876-974-1412",
            email: "patient@hospital.com",
            date_of_birth: "1985-12-03",
            allergies: null,
            medical_conditions: null,
            patient_visits: [],
          };
          const data = searchState.patientAvailable && isForwardFullName ? [patient] : [];
          return Promise.resolve({ data, error: null }).then(resolve);
        },
      };
      return query;
    },
  },
}));

const renderSearch = () => render(
  <AutocompletePatientSearch
    selectedEvent={{ id: "event-id", name: "Test Event" }}
    onPatientSelect={vi.fn()}
  />,
);

const enterSearch = (value: string) => {
  fireEvent.change(
    screen.getByPlaceholderText("Type patient name, number, phone, or email (min 2 characters)..."),
    { target: { value } },
  );
};

describe("AutocompletePatientSearch", () => {
  beforeEach(() => {
    searchState.patientAvailable = true;
  });

  it("shows a patient suggestion when the complete name is entered", async () => {
    renderSearch();
    enterSearch("John Brown");

    expect(await screen.findByText("John Brown")).toBeInTheDocument();
    expect(screen.getByText("P001327")).toBeInTheDocument();
  });

  it("visibly reports when a completed search has no matches", async () => {
    searchState.patientAvailable = false;
    renderSearch();
    enterSearch("Nobody Here");

    expect(await screen.findByText('No patients found matching "Nobody Here"')).toBeInTheDocument();
  });
});
