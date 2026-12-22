import { useState, useEffect } from "react";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CalendarDays, MapPin, User } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { useUser } from "@/contexts/UserContext";
import PatientRegistration from "./PatientRegistration";
import CaptureDigitally from "./CaptureDigitally";
import { ServiceSummary } from "./ServiceSummary";
import ServicePatientSearch from "./ServicePatientSearch";
import { QueueRefreshContext } from "@/hooks/useQueueRefresh";

interface QueueManagementProps {
  selectedEvent: any | null;
  events: any[];
  eventsLoading?: boolean;
  onEventChange: (event: any) => void;
  onOpenEvents: () => void;
  activeTab?: string;
  onTabChange?: (value: string) => void;
  onServicesChange?: (services: { id: string; name: string }[]) => void;
}

export const formatQueueEventDate = (date?: string) => {
  if (!date) return "Date not set";
  return new Date(`${date}T12:00:00`).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
};

const QueueManagement = ({
  selectedEvent,
  events,
  eventsLoading = false,
  onEventChange,
  onOpenEvents,
  activeTab: controlledActiveTab,
  onTabChange,
  onServicesChange,
}: QueueManagementProps) => {
  const { user: currentUser } = useUser();
  const [internalActiveTab, setInternalActiveTab] = useState("registration");
  const activeTab = controlledActiveTab ?? internalActiveTab;
  const setActiveTab = (value: string) => {
    if (onTabChange) onTabChange(value);
    else setInternalActiveTab(value);
  };
  const [queueStats, setQueueStats] = useState({
    totalPatients: 0,
    waiting: 0,
    inProgress: 0,
    completed: 0
  });
  const [services, setServices] = useState<any[]>([]);
  const [currentUserName, setCurrentUserName] = useState<string>("");
  const [refreshCounter, setRefreshCounter] = useState(0);
  const { toast } = useToast();

  useEffect(() => {
    const fetchUserName = async () => {
      if (currentUser?.email) {
        // Fetch user's name from staff table
        const { data: staff } = await supabase
          .from('staff')
          .select('first_name, last_name')
          .eq('email', currentUser.email)
          .single();
        
        if (staff) {
          setCurrentUserName(`${staff.first_name} ${staff.last_name}`);
        } else {
          setCurrentUserName(currentUser.email);
        }
      }
    };
    fetchUserName();
  }, [currentUser]);

  useEffect(() => {
    setQueueStats({ totalPatients: 0, waiting: 0, inProgress: 0, completed: 0 });
    setServices([]);
    if (selectedEvent?.id) {
      fetchQueueStats();
      fetchServices();
    }
  }, [selectedEvent?.id]);

  // Update active tab when services are loaded to default to first service if coming from search
  useEffect(() => {
    if (services.length > 0 && activeTab === "search") {
      setActiveTab(`search-${services[0].id}`);
    }
  }, [services]);

  useEffect(() => {
    onServicesChange?.(services.map((service) => ({ id: service.id, name: service.name })));
  }, [services, onServicesChange]);

  const fetchServices = async () => {
    try {
      console.log("=== FETCHING SERVICES DEBUG ===");
      console.log("Selected event:", selectedEvent);
      console.log("Event ID:", selectedEvent?.id);
      console.log("Event name:", selectedEvent?.name);
      
      if (!selectedEvent?.id) {
        console.log("No event selected, cannot fetch services");
        setServices([]);
        return;
      }
      
      // First, let's try a simple query to see what services exist for this event
      const { data: eventServicesData, error: eventServicesError } = await supabase
        .from("event_services")
        .select("*")
        .eq("event_id", selectedEvent.id);
        
      console.log("Event services raw data:", eventServicesData);
      console.log("Event services error:", eventServicesError);
      
      if (eventServicesError) {
        console.error("Error fetching event services:", eventServicesError);
        throw eventServicesError;
      }
      
      if (!eventServicesData || eventServicesData.length === 0) {
        console.log("No services found for this event, falling back to all services");
        // Fallback: fetch all active services if no event-specific services
        const { data: allServices, error: allServicesError } = await supabase
          .from("services")
          .select("*")
          .eq("is_active", true)
          .order("name");
          
        if (allServicesError) throw allServicesError;
        
        const sortedServices = (allServices || []).sort((a, b) => {
          if (a.name.toLowerCase().includes('know your numbers')) return -1;
          if (b.name.toLowerCase().includes('know your numbers')) return 1;
          return a.name.localeCompare(b.name);
        });
        
        console.log("Using all services as fallback:", sortedServices);
        setServices(sortedServices);
        return;
      }
      
      // Now fetch the actual service details
      const serviceIds = eventServicesData.map(es => es.service_id);
      const { data: servicesData, error: servicesError } = await supabase
        .from("services")
        .select("*")
        .in("id", serviceIds)
        .eq("is_active", true);
        
      console.log("Services data:", servicesData);
      console.log("Services error:", servicesError);
      
      if (servicesError) throw servicesError;
      
      // Sort services to put "Know Your Numbers" first
      const sortedServices = (servicesData || []).sort((a, b) => {
        if (a.name.toLowerCase().includes('know your numbers')) return -1;
        if (b.name.toLowerCase().includes('know your numbers')) return 1;
        return a.name.localeCompare(b.name);
      });
      
      console.log("Final sorted services:", sortedServices);
      setServices(sortedServices);
      
    } catch (error) {
      console.error("Error in fetchServices:", error);
      toast({
        title: "Error fetching services",
        description: "Failed to load services for this event.",
        variant: "destructive",
      });
    }
  };

  const fetchQueueStats = async () => {
    if (!selectedEvent?.id) return;
    try {
      // Get total patients in queue for this event
      const { data: visits, error: visitsError } = await supabase
        .from("patient_visits")
        .select("*")
        .eq("event_id", selectedEvent.id);

      if (visitsError) throw visitsError;

      // Get service queue stats
      const { data: serviceQueue, error: queueError } = await supabase
        .from("service_queue")
        .select(`
          *,
          patient_visits!inner(event_id)
        `)
        .eq("patient_visits.event_id", selectedEvent.id);

      if (queueError) throw queueError;

      const waiting = serviceQueue?.filter(q => q.status === 'waiting').length || 0;
      const inProgress = serviceQueue?.filter(q => q.status === 'in_progress').length || 0;
      const completed = serviceQueue?.filter(q => q.status === 'completed').length || 0;

      setQueueStats({
        totalPatients: visits?.length || 0,
        waiting,
        inProgress,
        completed
      });
    } catch (error) {
      toast({
        title: "Error fetching queue stats",
        description: "Failed to load queue statistics.",
        variant: "destructive",
      });
    }
  };

  // Function to refresh all service queues - used when Know Your Numbers is completed
  const refreshAllQueues = () => {
    console.log('Refreshing all service queues...');
    // Increment refresh counter to force re-render of all service components
    setRefreshCounter(prev => prev + 1);
    fetchQueueStats();
  };

  const selectEvent = (eventId: string) => {
    const event = events.find((item) => item.id === eventId);
    if (event && event.id !== selectedEvent?.id) onEventChange(event);
  };

  return (
    <QueueRefreshContext.Provider value={{ refreshAllQueues }}>
      <div className="bg-background">
        <div className="w-full px-3 py-4 md:px-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-2xl font-bold text-foreground">Queue Management</h1>
              <p className="mt-1 text-sm text-muted-foreground">Choose an event, then register patients and manage its queues.</p>
            </div>
            {currentUser && currentUserName && (
              <div className="flex items-center gap-2 rounded-lg border bg-card px-4 py-2">
                <User className="h-4 w-4 text-muted-foreground" />
                <span className="text-sm font-medium">{currentUserName}</span>
              </div>
            )}
          </div>

          <div className="mb-3 space-y-2">
            <Label htmlFor="queue-event-selector">Active event and location</Label>
            <Select
              value={selectedEvent?.id ?? ""}
              onValueChange={selectEvent}
              disabled={eventsLoading || events.length === 0}
            >
              <SelectTrigger id="queue-event-selector" aria-label="Active event and location" className="bg-card">
                <SelectValue placeholder={eventsLoading ? "Loading open events…" : events.length ? "Select an event and location" : "No open events available"} />
              </SelectTrigger>
              <SelectContent className="max-w-[calc(100vw-2rem)]">
                {events.map((event) => (
                  <SelectItem key={event.id} value={event.id}>
                    {event.name} — {event.locations?.name || "Location not set"} — {formatQueueEventDate(event.event_date)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {selectedEvent ? (
            <>
              <section aria-label="Current active event" aria-live="polite" className="mb-4 rounded-lg border border-primary/30 bg-primary/5 p-3">
                <div className="flex items-start gap-3">
                  <CalendarDays className="mt-1 h-5 w-5 shrink-0 text-primary" />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold uppercase tracking-wide text-primary">Active event — registration and queues</p>
                    <h2 className="mt-0.5 text-xl font-bold text-foreground">{selectedEvent.name}</h2>
                    <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
                      <span className="flex items-center gap-1.5">
                        <MapPin className="h-4 w-4 text-primary" />
                        {selectedEvent.locations?.name || "Location not set"}
                      </span>
                      <span>{formatQueueEventDate(selectedEvent.event_date)}</span>
                    </div>
                  </div>
                </div>
              </section>

              <Tabs key={selectedEvent.id} value={activeTab} onValueChange={setActiveTab} className="w-full">
                <TabsContent value="registration" className="mt-0 space-y-4">
                  <PatientRegistration
                    selectedEvent={selectedEvent}
                    onRegistrationComplete={fetchQueueStats}
                  />
                </TabsContent>

                <TabsContent value="capture" className="mt-0 space-y-4">
                  <CaptureDigitally
                    selectedEvent={selectedEvent}
                    services={services}
                    onRegistrationComplete={fetchQueueStats}
                    onBackToRegistration={() => setActiveTab("registration")}
                  />
                </TabsContent>

                {services.map((service) => (
                  <TabsContent key={service.id} value={`search-${service.id}`} className="mt-0 space-y-4">
                    <ServicePatientSearch
                      key={`${service.id}-${refreshCounter}`}
                      selectedEvent={selectedEvent}
                      serviceId={service.id}
                      serviceName={service.name}
                    />
                  </TabsContent>
                ))}

                <TabsContent value="services" className="mt-0 space-y-4">
                  <ServiceSummary
                    selectedEvent={selectedEvent}
                    onStatsUpdate={fetchQueueStats}
                  />
                </TabsContent>
              </Tabs>
            </>
          ) : (
            <div className="rounded-lg border border-dashed bg-card p-6 text-center">
              <CalendarDays className="mx-auto mb-3 h-8 w-8 text-primary" />
              <h2 className="text-lg font-semibold">{eventsLoading ? "Loading open events…" : events.length ? "Select an event to begin" : "No open events available"}</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                {events.length ? "Use the event and location selector above." : "Create or reopen an event before registering patients."}
              </p>
              {!eventsLoading && (
                <Button variant="outline" className="mt-4" onClick={onOpenEvents}>Go to Events</Button>
              )}
            </div>
          )}
        </div>
      </div>
    </QueueRefreshContext.Provider>
  );
};

export default QueueManagement;