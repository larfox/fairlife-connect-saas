import { useState, useEffect, useRef } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Search, User, Calendar, AlertTriangle, History, Edit, ChevronDown, Clock, CheckCircle, Activity } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import PatientDetailsModal from "./PatientDetailsModalWithPermissions";
import { PatientEditModal } from "./PatientEditModal";
import { PatientQueueItem } from "./PatientQueueItem";
import { StatusBadge } from "./StatusBadge";
import { updateServiceStatusInDB } from "@/services/serviceQueueService";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ServiceStatusFilter } from "./ServiceStatusFilter";
import { useQueueRefresh } from "@/hooks/useQueueRefresh";

interface ServicePatientSearchProps {
  selectedEvent: any;
  serviceId: string;
  serviceName: string;
}

interface PatientRecord {
  id: string;
  patient_number: string;
  first_name: string;
  last_name: string;
  phone: string | null;
  email: string | null;
  date_of_birth: string | null;
  allergies: string | null;
  medical_conditions: string | null;
  patient_visits: {
    id: string;
    queue_number: number;
    visit_date: string;
    status: string;
    event: {
      name: string;
    };
  }[];
}

const ServicePatientSearch = ({ selectedEvent, serviceId, serviceName }: ServicePatientSearchProps) => {
  const [searchTerm, setSearchTerm] = useState("");
  const [searchResults, setSearchResults] = useState<PatientRecord[]>([]);
  const [showDropdown, setShowDropdown] = useState(false);
  const [selectedPatient, setSelectedPatient] = useState<any>(null);
  const [editingPatient, setEditingPatient] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const [queueData, setQueueData] = useState<any[]>([]);
  const [filteredQueueData, setFilteredQueueData] = useState<any[]>([]);
  const [statusFilter, setStatusFilter] = useState("all");
  const [queueStats, setQueueStats] = useState({ waiting: 0, inProgress: 0, completed: 0, unavailable: 0 });
  const { toast } = useToast();
  const { refreshAllQueues } = useQueueRefresh();
  const dropdownRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Load queue data on mount and when service changes
  useEffect(() => {
    if (selectedEvent?.id && serviceId) {
      fetchQueueData();
    }
  }, [selectedEvent, serviceId]);

  // Debounced search
  useEffect(() => {
    const timer = setTimeout(() => {
      if (searchTerm.trim()) {
        handleSearch();
      } else {
        setSearchResults([]);
        setShowDropdown(false);
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [searchTerm]);

  // Click outside to close dropdown
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      // Pressing the page scroll bar reports the page itself as the target; keep the matches open then.
      if (event.target === document.documentElement) return;
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setShowDropdown(false);
        setHighlightedIndex(-1);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Keyboard navigation
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!showDropdown || searchResults.length === 0) return;

      switch (e.key) {
        case 'ArrowDown':
          e.preventDefault();
          setHighlightedIndex(prev => (prev < searchResults.length - 1 ? prev + 1 : 0));
          break;
        case 'ArrowUp':
          e.preventDefault();
          setHighlightedIndex(prev => (prev > 0 ? prev - 1 : searchResults.length - 1));
          break;
        case 'Enter':
          e.preventDefault();
          if (highlightedIndex >= 0 && highlightedIndex < searchResults.length) {
            selectPatient(searchResults[highlightedIndex]);
          }
          break;
        case 'Escape':
          setShowDropdown(false);
          setHighlightedIndex(-1);
          break;
      }
    };

    if (showDropdown) {
      document.addEventListener('keydown', handleKeyDown);
      return () => document.removeEventListener('keydown', handleKeyDown);
    }
  }, [showDropdown, searchResults, highlightedIndex]);

  const fetchQueueData = async () => {
    try {
      console.log('=== SERVICE PATIENT SEARCH - FETCHQUEUEDATA ===');
      console.log('Service ID:', serviceId);
      console.log('Service Name:', serviceName);
      console.log('Event ID:', selectedEvent.id);
      
      let fetchedData: any[] = [];
      
      // Check if this is "Know Your Numbers" service
      const isKnowYourNumbers = serviceName.toLowerCase().includes('know your numbers');
      console.log('Is Know Your Numbers service:', isKnowYourNumbers);
      
      if (isKnowYourNumbers) {
        // For "Know Your Numbers", fetch all patients normally
        const { data, error } = await supabase
          .from("service_queue")
          .select(`
            *,
            patient_visit:patient_visits!inner(
              *,
              patient:patients(*)
            ),
            service:services(*),
            doctor:doctors(*),
            nurse:nurses(*)
          `)
          .eq("service_id", serviceId)
          .eq("patient_visit.event_id", selectedEvent.id)
          .order("created_at", { ascending: true });

        if (error) throw error;
        console.log('KYN service queue data:', data);
        fetchedData = data || [];
      } else {
        // For other services, only show patients who have completed "Know Your Numbers"
        
        // First, get patient visit IDs for this event
        const { data: visitIds, error: visitsError } = await supabase
          .from('patient_visits')
          .select('id')
          .eq('event_id', selectedEvent.id);

        if (visitsError) throw visitsError;
        const visitIdList = visitIds?.map(v => v.id) || [];
        
        if (visitIdList.length === 0) {
          console.log('No patient visits for this event');
          setQueueData([]);
          setQueueStats({ waiting: 0, inProgress: 0, completed: 0, unavailable: 0 });
          setFilteredQueueData([]);
          return;
        }

        // Get completed "Know Your Numbers" patients
        const { data: completedKynData, error: kynError } = await supabase
          .from('service_queue')
          .select(`
            patient_visit_id,
            service:services!inner(name)
          `)
          .in('patient_visit_id', visitIdList)
          .ilike('service.name', '%know your numbers%')
          .eq('status', 'completed');

        if (kynError) throw kynError;
        
        const completedKynPatientVisits = new Set(
          completedKynData?.map(item => item.patient_visit_id) || []
        );
        
        console.log('Completed KYN patient visits:', Array.from(completedKynPatientVisits));

        if (completedKynPatientVisits.size === 0) {
          console.log('No patients have completed Know Your Numbers yet');
          setQueueData([]);
          setQueueStats({ waiting: 0, inProgress: 0, completed: 0, unavailable: 0 });
          setFilteredQueueData([]);
          return;
        }

        // Now get service queue data for this specific service, filtered by completed KYN
        const { data, error } = await supabase
          .from("service_queue")
          .select(`
            *,
            patient_visit:patient_visits!inner(
              *,
              patient:patients(*)
            ),
            service:services(*),
            doctor:doctors(*),
            nurse:nurses(*)
          `)
          .eq("service_id", serviceId)
          .in('patient_visit_id', Array.from(completedKynPatientVisits))
          .order("created_at", { ascending: true });

        if (error) throw error;
        console.log('Filtered service queue data:', data);
        fetchedData = data || [];
      }
      
      // Update queue data
      setQueueData(fetchedData);
      
      // Calculate stats including unavailable status
      const waiting = fetchedData.filter(q => q.status === 'waiting').length || 0;
      const inProgress = fetchedData.filter(q => q.status === 'in_progress').length || 0;
      const completed = fetchedData.filter(q => q.status === 'completed').length || 0;
      const unavailable = fetchedData.filter(q => q.status === 'unavailable').length || 0;
      
      setQueueStats({ waiting, inProgress, completed, unavailable });
      
      // Apply current filter
      applyStatusFilter(fetchedData, statusFilter);
    } catch (error) {
      console.error("Error fetching queue data:", error);
    }
  };

  const applyStatusFilter = (data: any[], filter: string) => {
    if (filter === "all") {
      setFilteredQueueData(data);
    } else {
      const filtered = data.filter(item => item.status === filter);
      setFilteredQueueData(filtered);
    }
  };

  const handleStatusFilterChange = (serviceId: string, status: string) => {
    setStatusFilter(status);
    applyStatusFilter(queueData, status);
  };

  const handleSearch = async () => {
    if (!searchTerm.trim()) return;

    console.log("=== SERVICE PATIENT SEARCH DEBUG ===");
    console.log("Search term:", searchTerm);
    console.log("Selected event:", selectedEvent);
    console.log("Service ID:", serviceId);
    console.log("Service name:", serviceName);

    setLoading(true);
    try {
      const { data, error } = await supabase
        .from("patients")
        .select(`
          id,
          patient_number,
          first_name,
          last_name,
          phone,
          email,
          date_of_birth,
          allergies,
          medical_conditions,
          patient_visits (
            id,
            queue_number,
            visit_date,
            status,
            events!patient_visits_event_id_fkey (
              name
            )
          )
        `)
        .or(`first_name.ilike.%${searchTerm}%,last_name.ilike.%${searchTerm}%,patient_number.ilike.%${searchTerm}%,phone.ilike.%${searchTerm}%,email.ilike.%${searchTerm}%`)
        .eq("is_active", true)
        .limit(10);

      console.log("Search query result:", data);
      console.log("Search query error:", error);

      if (error) throw error;

      const formattedResults = data?.map(patient => ({
        ...patient,
        patient_visits: patient.patient_visits.map(visit => ({
          ...visit,
          event: visit.events
        }))
      })) || [];

      console.log("Formatted search results:", formattedResults);
      console.log("Number of results:", formattedResults.length);

      setSearchResults(formattedResults);
      setShowDropdown(true);
      setHighlightedIndex(-1);
    } catch (error) {
      console.error("Search error:", error);
      toast({
        title: "Search failed",
        description: "Failed to search for patients.",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!showDropdown || searchResults.length === 0) return;

    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        setHighlightedIndex(prev => (prev < searchResults.length - 1 ? prev + 1 : 0));
        break;
      case 'ArrowUp':
        e.preventDefault();
        setHighlightedIndex(prev => (prev > 0 ? prev - 1 : searchResults.length - 1));
        break;
      case 'Enter':
        e.preventDefault();
        if (highlightedIndex >= 0 && highlightedIndex < searchResults.length) {
          selectPatient(searchResults[highlightedIndex]);
        }
        break;
      case 'Escape':
        setShowDropdown(false);
        setHighlightedIndex(-1);
        break;
    }
  };

  const selectPatient = (patient: PatientRecord) => {
    setSearchTerm(`${patient.first_name} ${patient.last_name} (${patient.patient_number})`);
    setShowDropdown(false);
    setHighlightedIndex(-1);
  };

  const addToCurrentEvent = async (patientId: string) => {
    try {
      // Check if patient already has a visit for this event
      const { data: existingVisit, error: visitCheckError } = await supabase
        .from("patient_visits")
        .select("id")
        .eq("patient_id", patientId)
        .eq("event_id", selectedEvent.id)
        .maybeSingle();

      if (visitCheckError) throw visitCheckError;

      if (existingVisit) {
        // Check if they already have the specific service in queue
        const { data: existingService, error: serviceCheckError } = await supabase
          .from("service_queue")
          .select("id")
          .eq("patient_visit_id", existingVisit.id)
          .eq("service_id", serviceId)
          .maybeSingle();

        if (serviceCheckError) throw serviceCheckError;

        if (existingService) {
          toast({
            title: "Already in queue",
            description: `Patient is already queued for ${serviceName}.`,
            variant: "destructive",
          });
          return;
        }

        // Add the service to existing visit
        const { error: queueError } = await supabase
          .from("service_queue")
          .insert({
            patient_visit_id: existingVisit.id,
            service_id: serviceId,
            status: 'waiting'
          });

        if (queueError) throw queueError;

        toast({
          title: "Added to service queue",
          description: `Patient added to ${serviceName} queue.`,
        });
        return;
      }

      // Get next queue number
      const { data: queueData, error: queueError } = await supabase
        .from("patient_visits")
        .select("queue_number")
        .eq("event_id", selectedEvent.id)
        .order("queue_number", { ascending: false })
        .limit(1);

      if (queueError) throw queueError;

      const nextQueueNumber = (queueData?.[0]?.queue_number || 0) + 1;

      // Create new visit
      const { data: newVisit, error: visitError } = await supabase
        .from("patient_visits")
        .insert({
          patient_id: patientId,
          event_id: selectedEvent.id,
          queue_number: nextQueueNumber,
          status: 'checked_in'
        })
        .select()
        .single();

      if (visitError) throw visitError;

      // Add to service queue
      const { error: serviceQueueError } = await supabase
        .from("service_queue")
        .insert({
          patient_visit_id: newVisit.id,
          service_id: serviceId,
          status: 'waiting'
        });

      if (serviceQueueError) throw serviceQueueError;

      toast({
        title: "Patient added",
        description: `Patient added to ${serviceName} queue with number #${nextQueueNumber}.`,
      });

      setSearchTerm("");
      setSearchResults([]);
      setShowDropdown(false);
      
      // Refresh queue data
      fetchQueueData();

    } catch (error) {
      console.error("Error adding patient:", error);
      toast({
        title: "Failed to add patient",
        description: "Could not add patient to the queue.",
        variant: "destructive",
      });
    }
  };

  const formatDate = (dateString: string | null) => {
    if (!dateString) return "N/A";
    return new Date(dateString).toLocaleDateString();
  };

  return (
    <div className="space-y-6">
      {/* Service Stats */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center space-x-3">
              <div className="bg-yellow-500/10 p-2 rounded-lg">
                <Clock className="h-5 w-5 text-yellow-600" />
              </div>
              <div>
                <p className="text-xl font-bold text-foreground">{queueStats.waiting}</p>
                <p className="text-sm text-muted-foreground">Waiting</p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center space-x-3">
              <div className="bg-blue-500/10 p-2 rounded-lg">
                <Activity className="h-5 w-5 text-blue-600" />
              </div>
              <div>
                <p className="text-xl font-bold text-foreground">{queueStats.inProgress}</p>
                <p className="text-sm text-muted-foreground">In Progress</p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center space-x-3">
              <div className="bg-gray-500/10 p-2 rounded-lg">
                <AlertTriangle className="h-5 w-5 text-gray-600" />
              </div>
              <div>
                <p className="text-xl font-bold text-foreground">{queueStats.unavailable}</p>
                <p className="text-sm text-muted-foreground">Unavailable</p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center space-x-3">
              <div className="bg-green-500/10 p-2 rounded-lg">
                <CheckCircle className="h-5 w-5 text-green-600" />
              </div>
              <div>
                <p className="text-xl font-bold text-foreground">{queueStats.completed}</p>
                <p className="text-sm text-muted-foreground">Completed</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Search className="h-5 w-5" />
            Search Patients for {serviceName}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="relative" ref={dropdownRef}>
            <div className="relative">
              <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
              <Input
                ref={inputRef}
                type="text"
                placeholder="Search by name, patient number, phone, or email..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                onKeyDown={handleKeyDown}
                className="pl-10"
              />
              {loading && (
                <div className="absolute right-3 top-3">
                  <div className="h-4 w-4 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                </div>
              )}
            </div>

            {/* Search Results Dropdown */}
            {showDropdown && (
              <div className="absolute top-full left-0 right-0 z-50 mt-1 max-h-[min(24rem,60dvh)] overflow-y-auto overscroll-contain bg-background border rounded-lg shadow-lg">
                {loading ? (
                  <div className="p-4 text-center text-muted-foreground">
                    Searching...
                  </div>
                ) : searchResults.length === 0 ? (
                  <div className="p-4 text-center text-muted-foreground">
                    No patients found matching your search.
                  </div>
                ) : (
                  <div className="py-2">
                    {searchResults.map((patient, index) => (
                      <div
                        key={patient.id}
                        className={`px-4 py-3 border-b last:border-b-0 transition-colors ${
                          index === highlightedIndex ? 'bg-accent' : 'hover:bg-muted/50'
                        }`}
                      >
                        <div className="flex items-start justify-between">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 mb-1">
                              <span className="font-medium">
                                {patient.first_name} {patient.last_name}
                              </span>
                              <Badge variant="outline" className="text-xs">
                                {patient.patient_number}
                              </Badge>
                              {patient.allergies && (
                                <AlertTriangle className="h-4 w-4 text-red-500 flex-shrink-0" />
                              )}
                            </div>
                            <div className="text-sm text-muted-foreground space-y-1">
                              {patient.phone && <div>📞 {patient.phone}</div>}
                              {patient.email && <div>✉️ {patient.email}</div>}
                              {patient.date_of_birth && <div>🎂 {formatDate(patient.date_of_birth)}</div>}
                              {patient.allergies && (
                                <div className="text-red-600">⚠️ Allergies: {patient.allergies}</div>
                              )}
                              {patient.medical_conditions && (
                                <div className="text-orange-600">🏥 Conditions: {patient.medical_conditions}</div>
                              )}
                            </div>

                            {/* Recent Visits */}
                            {patient.patient_visits.length > 0 && (
                              <div className="mt-2">
                                <div className="text-xs text-muted-foreground mb-1 flex items-center gap-1">
                                  <History className="h-3 w-3" />
                                  Recent visits:
                                </div>
                                <div className="space-y-1">
                                  {patient.patient_visits.slice(0, 3).map((visit) => (
                                    <div key={visit.id} className="text-xs bg-muted/50 rounded p-1">
                                      <span className="font-medium">#{visit.queue_number}</span> - {visit.event.name} 
                                      <span className="text-muted-foreground ml-1">
                                        ({formatDate(visit.visit_date)})
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>

                          <div className="flex flex-col gap-2 ml-4">
                            <Button
                              size="sm"
                              onClick={() => setSelectedPatient(patient)}
                              variant="outline"
                              className="gap-1 text-xs"
                            >
                              <User className="h-3 w-3" />
                              Details
                            </Button>
                            <Button
                              size="sm"
                              onClick={() => setEditingPatient(patient)}
                              variant="outline"
                              className="gap-1 text-xs"
                            >
                              <Edit className="h-3 w-3" />
                              Edit
                            </Button>
                            <Button
                              size="sm"
                              onClick={() => addToCurrentEvent(patient.id)}
                              className="gap-1 text-xs"
                            >
                              <Calendar className="h-3 w-3" />
                              Add to {serviceName}
                            </Button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Service Queue */}
      {queueData.length > 0 && (
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle className="flex items-center gap-2">
                <Activity className="h-5 w-5" />
                {serviceName} Queue
              </CardTitle>
              <ServiceStatusFilter
                serviceId={serviceId}
                currentFilter={statusFilter}
                patientCount={filteredQueueData.length}
                onFilterChange={handleStatusFilterChange}
              />
            </div>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              {filteredQueueData.map((queueItem, index) => (
                <PatientQueueItem
                  key={queueItem.id}
                  patient={queueItem}
                  index={index}
                  onViewDetails={(patient) => setSelectedPatient(patient)}
                   onUpdateStatus={async (queueItemId, newStatus) => {
                     console.log('=== ServicePatientSearch updateStatus CALLED ===');
                     console.log('Queue Item ID:', queueItemId);
                     console.log('New Status:', newStatus);
                     console.log('Service Name:', serviceName);
                     
                     try {
                       console.log('Calling updateServiceStatusInDB...');
                       await updateServiceStatusInDB(queueItemId, newStatus);
                       console.log('updateServiceStatusInDB completed, refreshing data...');
                       
                       // Refresh current queue data
                       fetchQueueData();
                       
                       // If this is "Know Your Numbers" and status is "completed", refresh all queues
                       const isKnowYourNumbers = serviceName.toLowerCase().includes('know your numbers');
                       if (isKnowYourNumbers && newStatus === 'completed') {
                         console.log('Know Your Numbers completed - triggering global queue refresh');
                         refreshAllQueues();
                       }
                       
                       toast({
                         title: "Status updated",
                         description: `Patient status updated to ${newStatus}. ${
                           isKnowYourNumbers && newStatus === 'completed' 
                             ? 'Patient is now eligible for other services.' 
                             : 'Cross-service updates applied.'
                         }`,
                       });
                     } catch (error) {
                       console.error("Error updating status:", error);
                       toast({
                         title: "Error",
                         description: "Failed to update patient status.",
                         variant: "destructive",
                       });
                     }
                   }}
                />
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Patient Details Modal */}
      {selectedPatient && (
        <PatientDetailsModal
          patient={selectedPatient}
          eventId={selectedEvent.id}
          isOpen={!!selectedPatient}
          onClose={() => setSelectedPatient(null)}
        />
      )}

      {/* Patient Edit Modal */}
      {editingPatient && (
        <PatientEditModal
          patient={editingPatient}
          selectedEvent={selectedEvent}
          isOpen={!!editingPatient}
          onClose={() => setEditingPatient(null)}
          onPatientUpdated={() => {
            setEditingPatient(null);
            // Refresh search if needed
            if (searchTerm.trim()) {
              handleSearch();
            }
          }}
        />
      )}
    </div>
  );
};

export default ServicePatientSearch;