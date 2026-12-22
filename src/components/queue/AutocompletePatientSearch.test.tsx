import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AutocompletePatientSearch from "./AutocompletePatientSearch";

const searchState = vi.hoisted(() => ({ patientAvailable: true, patientCount: 1 }));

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
          const data = searchState.patientAvailable && isForwardFullName
            ? Array.from({ length: searchState.patientCount }, (_, index) => ({
              ...patient,
              id: `patient-${index}`,
              patient_number: index === 0 ? patient.patient_number : `P00132${index + 7}`,
            }))
            : [];
          return Promise.resolve({ data, error: null }).then(resolve);
        },
      };
      return query;
    },
  },
}));

const renderSearch = (onPatientSelect = vi.fn(), resultsPresentation?: "inline" | "dialog") => render(
  <AutocompletePatientSearch
    selectedEvent={{ id: "event-id", name: "Test Event" }}
    onPatientSelect={onPatientSelect}
    resultsPresentation={resultsPresentation}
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
    searchState.patientCount = 1;
    HTMLElement.prototype.scrollIntoView = vi.fn();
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

  it("selects the intended same-name patient by their explicit selection action", async () => {
    searchState.patientCount = 3;
    const onPatientSelect = vi.fn();
    renderSearch(onPatientSelect);
    enterSearch("John Brown");

    const select = await screen.findByRole("button", { name: "Select patient John Brown (P001329)" });
    fireEvent.click(select);

    expect(onPatientSelect).toHaveBeenCalledWith(expect.objectContaining({ id: "patient-2", patient_number: "P001329" }));
    expect(screen.queryByRole("region", { name: "Patient search results" })).not.toBeInTheDocument();
  });

  it("scrolls keyboard-highlighted results into view and selects with Enter", async () => {
    searchState.patientCount = 3;
    const onPatientSelect = vi.fn();
    renderSearch(onPatientSelect);
    enterSearch("John Brown");
    await screen.findByRole("button", { name: "Select patient John Brown (P001329)" });
    const search = screen.getByRole("textbox", { name: "Search patients" });
    fireEvent.keyDown(search, { key: "ArrowDown" });
    fireEvent.keyDown(search, { key: "ArrowDown" });
    fireEvent.keyDown(search, { key: "ArrowDown" });
    fireEvent.keyDown(search, { key: "ArrowUp" });
    expect(HTMLElement.prototype.scrollIntoView).toHaveBeenLastCalledWith({ block: "nearest", inline: "nearest" });
    fireEvent.keyDown(search, { key: "Enter" });
    expect(onPatientSelect).toHaveBeenCalledWith(expect.objectContaining({ id: "patient-1" }));
  });

  it("dismisses results with Escape without selecting a patient", async () => {
    const onPatientSelect = vi.fn();
    renderSearch(onPatientSelect);
    enterSearch("John Brown");
    await screen.findByRole("region", { name: "Patient search results" });
    fireEvent.keyDown(screen.getByRole("textbox", { name: "Search patients" }), { key: "Escape" });
    expect(screen.queryByRole("region", { name: "Patient search results" })).not.toBeInTheDocument();
    expect(onPatientSelect).not.toHaveBeenCalled();
  });

  it("keeps the matches open when the page outside the list is pressed", async () => {
    searchState.patientCount = 3;
    renderSearch();
    enterSearch("John Brown");
    await screen.findByRole("region", { name: "Patient search results" });

    fireEvent.mouseDown(document.documentElement);
    fireEvent.mouseDown(document.body);

    expect(screen.getByRole("region", { name: "Patient search results" })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /^Select patient John Brown/ })).toHaveLength(3);
  });

  it("lists every same-name patient in the Choose patient window and selects by patient number", async () => {
    searchState.patientCount = 3;
    const onPatientSelect = vi.fn();
    renderSearch(onPatientSelect, "dialog");
    enterSearch("John Brown");

    const chooser = await screen.findByRole("dialog", { name: "Choose patient" });
    expect(chooser).toHaveTextContent('3 patients found for "John Brown"');
    expect(screen.getAllByRole("button", { name: /^Select patient John Brown/ })).toHaveLength(3);
    expect(screen.queryByRole("button", { name: "Add" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Select patient John Brown (P001329)" }));

    expect(onPatientSelect).toHaveBeenCalledWith(expect.objectContaining({ patient_number: "P001329" }));
    expect(screen.queryByRole("dialog", { name: "Choose patient" })).not.toBeInTheDocument();
  });

  it("offers to show the matches again after the Choose patient window is closed", async () => {
    searchState.patientCount = 3;
    const onPatientSelect = vi.fn();
    renderSearch(onPatientSelect, "dialog");
    enterSearch("John Brown");
    await screen.findByRole("dialog", { name: "Choose patient" });

    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog", { name: "Choose patient" })).not.toBeInTheDocument();
    expect(onPatientSelect).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Show matches (3)" }));
    expect(await screen.findByRole("dialog", { name: "Choose patient" })).toBeInTheDocument();
  });
});
