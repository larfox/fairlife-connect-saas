import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import QueueManagement from "./QueueManagement";

vi.mock("@/contexts/UserContext", () => ({ useUser: () => ({ user: null }) }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => {
      const result = { data: [], error: null };
      const builder: any = {
        select: () => builder,
        eq: () => builder,
        order: () => Promise.resolve(result),
        then: (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve),
      };
      return builder;
    },
  },
}));

vi.mock("./PatientRegistration", () => ({
  default: ({ selectedEvent }: any) => {
    const [draft, setDraft] = React.useState("");
    return (
      <div>
        <p>Registration event: {selectedEvent.id}</p>
        <input aria-label="Unfinished registration draft" value={draft} onChange={(event) => setDraft(event.target.value)} />
      </div>
    );
  },
}));
vi.mock("./CaptureDigitally", () => ({
  default: ({ selectedEvent }: any) => <p>Capture event: {selectedEvent.id}</p>,
}));
vi.mock("./ServiceSummary", () => ({
  ServiceSummary: ({ selectedEvent }: any) => <p>Service summary event: {selectedEvent.id}</p>,
}));
vi.mock("./ServicePatientSearch", () => ({
  default: ({ selectedEvent, serviceId }: any) => <p>Service search: {selectedEvent.id} {serviceId}</p>,
}));

const events = [
  { id: "event-a", name: "Shrewsbury Health Fair", event_date: "2026-12-21", locations: { name: "Shrewsbury" } },
  { id: "event-b", name: "Port Maria Health Fair", event_date: "2026-12-22", locations: { name: "Port Maria" } },
];

function QueueHarness({ initialEvent = events[0] as any | null, initialTab = "registration" }) {
  const [selectedEvent, setSelectedEvent] = React.useState<any | null>(initialEvent);
  const [activeTab, setActiveTab] = React.useState(initialTab);
  return (
    <QueueManagement
      key={selectedEvent?.id ?? "no-event"}
      selectedEvent={selectedEvent}
      events={events}
      onEventChange={(event) => {
        setSelectedEvent(event);
        setActiveTab("registration");
      }}
      onOpenEvents={vi.fn()}
      activeTab={activeTab}
      onTabChange={setActiveTab}
    />
  );
}

const chooseEvent = async (location: string) => {
  const selector = screen.getByRole("combobox", { name: "Active event and location" });
  await act(async () => { fireEvent.keyDown(selector, { key: "ArrowDown" }); });
  const option = await screen.findByRole("option", { name: new RegExp(location) });
  await act(async () => { fireEvent.keyDown(option, { key: "Enter" }); });
};

describe("QueueManagement event selection", () => {
  beforeEach(() => {
    Object.defineProperty(Element.prototype, "scrollIntoView", { writable: true, value: vi.fn() });
  });

  it("switches the active event and clears an unfinished registration draft", async () => {
    render(<QueueHarness />);

    expect(screen.getByText("Registration event: event-a")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Shrewsbury Health Fair" })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Unfinished registration draft"), { target: { value: "Unsaved patient" } });

    await chooseEvent("Port Maria");

    expect(await screen.findByText("Registration event: event-b")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Port Maria Health Fair" })).toBeInTheDocument();
    expect(screen.getByLabelText("Unfinished registration draft")).toHaveValue("");
    expect(screen.queryByText("Registration event: event-a")).not.toBeInTheDocument();
  });

  it("opens directly without an event and allows the first event to be chosen", async () => {
    render(<QueueHarness initialEvent={null} />);

    expect(screen.getByText("Select an event to begin")).toBeInTheDocument();
    await chooseEvent("Shrewsbury");

    expect(await screen.findByText("Registration event: event-a")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Shrewsbury Health Fair" })).toBeInTheDocument();
  });

  it("uses the selected event for digital capture and service queues", async () => {
    const capture = render(<QueueHarness initialEvent={events[1]} initialTab="capture" />);
    expect(screen.getByText("Capture event: event-b")).toBeInTheDocument();
    await act(async () => {});
    capture.unmount();

    render(<QueueHarness initialEvent={events[1]} initialTab="services" />);
    expect(screen.getByText("Service summary event: event-b")).toBeInTheDocument();
    await act(async () => {});
  });
});
