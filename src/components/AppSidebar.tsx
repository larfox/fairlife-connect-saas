import {
  Building,
  CalendarDays,
  ClipboardList,
  FileText,
  Heart,
  HelpCircle,
  LayoutDashboard,
  PenLine,
  UserCheck,
} from "lucide-react";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar";

export type AppView = "dashboard" | "foundation" | "patients" | "events" | "queue" | "reports" | "signing" | "help";

export type QueueServiceLink = {
  id: string;
  name: string;
};

type SubMenuItem = {
  id: string;
  label: string;
};

interface AppSidebarProps {
  currentView: AppView;
  activeSubTab?: string;
  isAdmin: boolean;
  canManagePatients: boolean;
  queueServices: QueueServiceLink[];
  selectedEventName?: string;
  onViewChange: (view: AppView) => void;
  onSubTabChange: (value: string) => void;
}

const reportSubItems: SubMenuItem[] = [
  { id: "location", label: "Location Reports" },
  { id: "service", label: "Service Reports" },
  { id: "parish", label: "Parish Reports" },
  { id: "demographics", label: "Demographics" },
  { id: "location-summary", label: "Location Summary" },
  { id: "registration", label: "Registration Reports" },
  { id: "import-export", label: "Import/Export" },
  { id: "analytics", label: "Analytics" },
];

const foundationSubItems: SubMenuItem[] = [
  { id: "locations", label: "Locations" },
  { id: "services", label: "Services" },
  { id: "doctors", label: "Doctors" },
  { id: "nurses", label: "Nurses" },
  { id: "registration", label: "Registration" },
  { id: "admin", label: "Admin" },
  { id: "security", label: "Security" },
];

const AppSidebar = ({
  currentView,
  activeSubTab,
  isAdmin,
  canManagePatients,
  queueServices,
  selectedEventName,
  onViewChange,
  onSubTabChange,
}: AppSidebarProps) => {
  const { isMobile, setOpenMobile } = useSidebar();

  const closeMobileMenu = () => {
    if (isMobile) setOpenMobile(false);
  };

  const selectView = (view: AppView) => {
    onViewChange(view);
    closeMobileMenu();
  };

  const selectSubTab = (value: string) => {
    onSubTabChange(value);
    closeMobileMenu();
  };

  const navigationItems = [
    { id: "dashboard" as const, label: "Dashboard", icon: LayoutDashboard, visible: true },
    { id: "queue" as const, label: "Queue System", icon: ClipboardList, visible: true },
    { id: "patients" as const, label: "Patient Management", icon: UserCheck, visible: canManagePatients },
    { id: "events" as const, label: "Events", icon: CalendarDays, visible: true },
    { id: "reports" as const, label: "Reports", icon: FileText, visible: true },
    { id: "signing" as const, label: "Document Signing", icon: PenLine, visible: true },
    { id: "foundation" as const, label: "Foundation Setup", icon: Building, visible: isAdmin },
    { id: "help" as const, label: "Help", icon: HelpCircle, visible: true },
  ];

  const getSubItems = (view: AppView): SubMenuItem[] => {
    if (view === "patients") {
      return [
        { id: "registry", label: "Patient Registry" },
        { id: "history", label: "Patient History" },
      ];
    }
    if (view === "reports") {
      return isAdmin ? [...reportSubItems, { id: "audit", label: "Audit Trail" }] : reportSubItems;
    }
    if (view === "foundation") return foundationSubItems;
    if (view === "queue" && selectedEventName) {
      return [
        { id: "registration", label: "Registration" },
        { id: "capture", label: "Capture Digitally" },
        ...queueServices.map((service) => ({ id: `search-${service.id}`, label: service.name })),
        { id: "services", label: "Service Queues" },
      ];
    }
    return [];
  };

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="border-b border-sidebar-border p-3">
        <div className="flex h-10 items-center gap-2 overflow-hidden">
          <div className="shrink-0 rounded-lg bg-gradient-primary p-2">
            <Heart className="h-5 w-5 text-primary-foreground" />
          </div>
          <div className="min-w-0 group-data-[collapsible=icon]:hidden">
            <p className="truncate text-sm font-bold text-sidebar-foreground">HealthFair Pro</p>
            <p className="truncate text-xs text-sidebar-foreground/70">Event Management</p>
          </div>
        </div>
      </SidebarHeader>

      <SidebarContent>
        <nav aria-label="Main navigation">
          <SidebarGroup>
            <SidebarGroupLabel>Workspace</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {navigationItems.filter((item) => item.visible).map((item) => {
                  const Icon = item.icon;
                  const subItems = currentView === item.id ? getSubItems(item.id) : [];
                  return (
                    <SidebarMenuItem key={item.id}>
                      <SidebarMenuButton
                        type="button"
                        size="lg"
                        isActive={currentView === item.id}
                        tooltip={item.label}
                        onClick={() => selectView(item.id)}
                        aria-current={currentView === item.id ? "page" : undefined}
                      >
                        <Icon />
                        <span>{item.label}</span>
                      </SidebarMenuButton>
                      {subItems.length > 0 && (
                        <SidebarMenuSub className="mb-2 mt-1">
                          {subItems.map((subItem) => (
                            <SidebarMenuSubItem key={subItem.id}>
                              <SidebarMenuSubButton asChild isActive={activeSubTab === subItem.id} size="sm">
                                <button
                                  type="button"
                                  onClick={() => selectSubTab(subItem.id)}
                                  aria-current={activeSubTab === subItem.id ? "page" : undefined}
                                >
                                  <span>{subItem.label}</span>
                                </button>
                              </SidebarMenuSubButton>
                            </SidebarMenuSubItem>
                          ))}
                        </SidebarMenuSub>
                      )}
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        </nav>
      </SidebarContent>

      {selectedEventName && (
        <SidebarFooter className="border-t border-sidebar-border group-data-[collapsible=icon]:hidden">
          <div className="rounded-md bg-sidebar-accent/60 p-2 text-xs">
            <p className="text-sidebar-foreground/70">Current event</p>
            <p className="mt-0.5 truncate font-medium text-sidebar-foreground" title={selectedEventName}>
              {selectedEventName}
            </p>
          </div>
        </SidebarFooter>
      )}
      <SidebarRail />
    </Sidebar>
  );
};

export default AppSidebar;
