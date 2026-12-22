import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import AppSidebar, { type AppView } from "@/components/AppSidebar";
import { SidebarProvider } from "@/components/ui/sidebar";

const renderSidebar = ({
  currentView = "dashboard" as AppView,
  isAdmin = false,
  canManagePatients = false,
  activeSubTab,
  selectedEventName,
  queueServices = [] as { id: string; name: string }[],
} = {}) => {
  const onViewChange = vi.fn();
  const onSubTabChange = vi.fn();
  const view = render(
    <SidebarProvider>
      <AppSidebar
        currentView={currentView}
        activeSubTab={activeSubTab}
        isAdmin={isAdmin}
        canManagePatients={canManagePatients}
        queueServices={queueServices}
        selectedEventName={selectedEventName}
        onViewChange={onViewChange}
        onSubTabChange={onSubTabChange}
      />
    </SidebarProvider>
  );
  return { onViewChange, onSubTabChange, unmount: view.unmount };
};

describe("AppSidebar", () => {
  it("opens main sections and selects report subsections", () => {
    const { onViewChange, onSubTabChange } = renderSidebar({
      currentView: "reports",
      activeSubTab: "location",
      isAdmin: true,
    });

    fireEvent.click(screen.getByRole("button", { name: "Analytics" }));
    expect(onSubTabChange).toHaveBeenCalledWith("analytics");

    fireEvent.click(screen.getByRole("button", { name: "Events" }));
    expect(onViewChange).toHaveBeenCalledWith("events");
  });

  it("opens the document signing screen from the main menu", () => {
    const { onViewChange } = renderSidebar();

    fireEvent.click(screen.getByRole("button", { name: "Document Signing" }));
    expect(onViewChange).toHaveBeenCalledWith("signing");
  });

  it("keeps admin and patient management links behind their existing permissions", () => {
    const staffView = renderSidebar({ currentView: "reports", activeSubTab: "location" });
    expect(screen.queryByRole("button", { name: "Foundation Setup" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Patient Management" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Audit Trail" })).not.toBeInTheDocument();
    staffView.unmount();

    renderSidebar({ currentView: "reports", activeSubTab: "location", isAdmin: true, canManagePatients: true });
    expect(screen.getByRole("button", { name: "Foundation Setup" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Patient Management" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Audit Trail" })).toBeVisible();
  });

  it("lists the selected event's services as queue subsections", () => {
    const { onSubTabChange } = renderSidebar({
      currentView: "queue",
      activeSubTab: "registration",
      selectedEventName: "Shrewsbury Health Fair",
      queueServices: [{ id: "kyn", name: "Know Your Numbers" }],
    });

    fireEvent.click(screen.getByRole("button", { name: "Capture Digitally" }));
    expect(onSubTabChange).toHaveBeenCalledWith("capture");
    fireEvent.click(screen.getByRole("button", { name: "Know Your Numbers" }));
    expect(onSubTabChange).toHaveBeenCalledWith("search-kyn");
    expect(screen.getByRole("button", { name: "Service Queues" })).toBeVisible();
  });
});
