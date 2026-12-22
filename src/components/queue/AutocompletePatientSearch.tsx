import { useState, useEffect, useRef } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Search, User, Calendar, AlertTriangle, History, Edit, ChevronDown } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import PatientDetailsModal from "./PatientDetailsModalWithPermissions";
import { PatientEditModal } from "./PatientEditModal";
import { patientMatchesSearch, patientNameSearchVariants } from "@/lib/patientSearch";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

interface AutocompletePatientSearchProps {
  selectedEvent: any;
  onPatientSelect?: (patient: PatientRecord) => void;
  /** "dialog" shows matches in a window over the page, so they never depend on page scrolling. */
  resultsPresentation?: "inline" | "dialog";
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
    service_queue?: {
      service_id: string;
      status: string;
    }[];
  }[];
}

const AutocompletePatientSearch = ({ selectedEvent, onPatientSelect, resultsPresentation = "inline" }: AutocompletePatientSearchProps) => {
  const inDialog = resultsPresentation === "dialog";
  const [searchTerm, setSearchTerm] = useState("");
  const [searchResults, setSearchResults] = useState<PatientRecord[]>([]);
  const [showDropdown, setShowDropdown] = useState(false);
  const [selectedPatient, setSelectedPatient] = useState<any>(null);
  const [editingPatient, setEditingPatient] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const { toast } = useToast();
  const dropdownRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const selectedSearchTermRef = useRef("");
  const resultRefs = useRef<(HTMLDivElement | null)[]>([]);
  const dialogListRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (showDropdown && highlightedIndex >= 0) {
      resultRefs.current[highlightedIndex]?.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
  }, [highlightedIndex, showDropdown]);

  // Debounced search
  useEffect(() => {
    const timeoutId = setTimeout(() => {
      if (searchTerm === selectedSearchTermRef.current) {
        setSearchResults([]);
        setShowDropdown(false);
      } else if (searchTerm.trim().length >= 2) {
        handleSearch();
      } else {
        setSearchResults([]);
        setShowDropdown(false);
      }
    }, 300);

    return () => clearTimeout(timeoutId);
  }, [searchTerm]);

  const handleSearch = async () => {
    if (!searchTerm.trim() || searchTerm.trim().length < 2) {
      return;
    }

    setLoading(true);
    try {
      const trimmedSearch = searchTerm.trim();
      const baseQuery = () => supabase
        .from("patients")
        .select(`
          *,
          patient_visits (
            id,
            event_id,
            queue_number,
            visit_date,
            status,
            events (
              name
            ),
            service_queue (
              service_id,
              status
            )
          )
        `)
        .order("last_name")
        .limit(10);

      const responses = await Promise.all([
        baseQuery().or(`first_name.ilike.%${trimmedSearch}%,last_name.ilike.%${trimmedSearch}%,patient_number.ilike.%${trimmedSearch}%,phone.ilike.%${trimmedSearch}%,email.ilike.%${trimmedSearch}%`),
        ...patientNameSearchVariants(trimmedSearch).map(({ firstName, lastName }) =>
          baseQuery().ilike("first_name", `%${firstName}%`).ilike("last_name", `%${lastName}%`)
        ),
      ]);

      const failedResponse = responses.find((response) => response.error);
      if (failedResponse?.error) throw failedResponse.error;

      const uniquePatients = [...new Map(
        responses.flatMap((response) => response.data || []).map((patient) => [patient.id, patient])
      ).values()];
      const formattedResults = uniquePatients
        .filter((patient) => patientMatchesSearch(patient, trimmedSearch))
        .slice(0, 10)
        .map(patient => ({
          ...patient,
          patient_visits: patient.patient_visits.map((visit: any) => ({
            ...visit,
            event: visit.events
          }))
        }));

      setSearchResults(formattedResults);
      setShowDropdown(true);
      setHighlightedIndex(-1);

    } catch (error) {
      console.error("Search error:", error);
      toast({
        title: "Search failed",
        description: "Failed to search patients. Please try again.",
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
        setHighlightedIndex(prev => 
          prev < searchResults.length - 1 ? prev + 1 : prev
        );
        break;
      case 'ArrowUp':
        e.preventDefault();
        setHighlightedIndex(prev => prev > 0 ? prev - 1 : prev);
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
        inputRef.current?.blur();
        break;
    }
  };

  const selectPatient = (patient: PatientRecord) => {
    selectedSearchTermRef.current = `${patient.first_name} ${patient.last_name} (${patient.patient_number})`;
    setSearchTerm(selectedSearchTermRef.current);
    setShowDropdown(false);
    setHighlightedIndex(-1);
    // Notify parent component to populate form
    onPatientSelect?.(patient);
  };

  const addToCurrentEvent = async (patientId: string) => {
    try {
      // Check if patient is already registered for this event
      const { data: existingVisit, error: checkError } = await supabase
        .from("patient_visits")
        .select("*")
        .eq("patient_id", patientId)
        .eq("event_id", selectedEvent.id)
        .maybeSingle();

      if (checkError && checkError.code !== 'PGRST116') {
        throw checkError;
      }

      if (existingVisit) {
        toast({
          title: "Already registered",
          description: "This patient is already registered for this event.",
          variant: "destructive",
        });
        return;
      }

      // Get next queue number
      const { data: existingVisits, error: visitsError } = await supabase
        .from("patient_visits")
        .select("queue_number")
        .eq("event_id", selectedEvent.id)
        .order("queue_number", { ascending: false })
        .limit(1);

      if (visitsError) throw visitsError;

      const nextQueueNumber = (existingVisits?.[0]?.queue_number || 0) + 1;

      // Create patient visit record
      const { error: visitError } = await supabase
        .from("patient_visits")
        .insert([{
          patient_id: patientId,
          event_id: selectedEvent.id,
          queue_number: nextQueueNumber,
          status: 'checked_in'
        }]);

      if (visitError) throw visitError;

      toast({
        title: "Patient added to event",
        description: `Patient has been assigned queue number ${nextQueueNumber}.`,
      });

      // Refresh search results
      handleSearch();

    } catch (error) {
      console.error("Error adding patient:", error);
      toast({
        title: "Failed to add patient",
        description: "Could not add patient to the current event.",
        variant: "destructive",
      });
    }
  };

  const resultRows = searchResults.map((patient, index) => {
                  const currentEventVisit = patient.patient_visits.find(
                    visit => visit.event?.name === selectedEvent.name
                  );
                  
                  return (
                    <div
                      key={patient.id}
                      ref={(element) => { resultRefs.current[index] = element; }}
                      className={`p-3 border-b last:border-b-0 cursor-pointer transition-colors ${
                        index === highlightedIndex 
                          ? 'bg-accent' 
                          : 'hover:bg-muted/50'
                      }`}
                      onClick={() => selectPatient(patient)}
                    >
                      <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2 mb-1">
                            <p className="font-medium">
                              {patient.first_name} {patient.last_name}
                            </p>
                            <Badge variant="outline" className="text-xs">
                              {patient.patient_number}
                            </Badge>
                            {currentEventVisit && (
                              <Badge variant="default" className="text-xs">
                                Queue #{currentEventVisit.queue_number}
                              </Badge>
                            )}
                          </div>
                          
                          <div className="break-words text-sm text-muted-foreground">
                            {patient.phone && <span>📞 {patient.phone}</span>}
                            {patient.phone && patient.email && <span> • </span>}
                            {patient.email && <span>✉️ {patient.email}</span>}
                            {patient.date_of_birth && (
                              <span> • DOB: {new Date(patient.date_of_birth).toLocaleDateString()}</span>
                            )}
                          </div>
                          
                          <div className="flex flex-wrap items-center gap-1 mt-1">
                            <History className="h-3 w-3" />
                            <span className="text-xs text-muted-foreground">
                              {patient.patient_visits.length} visits
                            </span>
                            {patient.allergies && (
                              <Badge variant="destructive" className="text-xs ml-2">
                                <AlertTriangle className="h-3 w-3 mr-1" />
                                Allergies
                              </Badge>
                            )}
                            {patient.medical_conditions && (
                              <Badge variant="outline" className="text-xs ml-1">
                                <AlertTriangle className="h-3 w-3 mr-1" />
                                Conditions
                              </Badge>
                            )}
                          </div>
                        </div>
                        
                        <div className="flex flex-wrap gap-2">
                          <Button
                            type="button"
                            size={inDialog ? "default" : "sm"}
                            aria-label={`Select patient ${patient.first_name} ${patient.last_name} (${patient.patient_number})`}
                            onClick={(e) => {
                              e.stopPropagation();
                              selectPatient(patient);
                            }}
                          >
                            Select patient
                          </Button>
                          {!inDialog && (<>
                          <Button 
                            size="sm" 
                            variant="outline"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedPatient(patient);
                              setShowDropdown(false);
                            }}
                            className="gap-1"
                          >
                            <User className="h-3 w-3" />
                            Details
                          </Button>
                          <Button 
                            size="sm" 
                            variant="outline"
                            onClick={(e) => {
                              e.stopPropagation();
                              setEditingPatient(patient);
                              setShowDropdown(false);
                            }}
                            className="gap-1"
                          >
                            <Edit className="h-3 w-3" />
                            Edit
                          </Button>
                          </>)}
                          {!inDialog && !currentEventVisit && (
                            <Button 
                              size="sm"
                              onClick={(e) => {
                                e.stopPropagation();
                                addToCurrentEvent(patient.id);
                                setShowDropdown(false);
                              }}
                              className="gap-1"
                            >
                              <Calendar className="h-3 w-3" />
                              Add
                            </Button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
  });

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Search className="h-5 w-5" />
            Search & Recall Patient
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="relative" ref={dropdownRef}>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Input
                  ref={inputRef}
                  aria-label="Search patients"
                  placeholder="Type patient name, number, phone, or email (min 2 characters)..."
                  value={searchTerm}
                  onChange={(e) => {
                    selectedSearchTermRef.current = "";
                    setSearchTerm(e.target.value);
                  }}
                  onKeyDown={handleKeyDown}
                  onFocus={() => {
                    if (!inDialog && searchResults.length > 0) {
                      setShowDropdown(true);
                    }
                  }}
                  className="pr-10"
                />
                <ChevronDown className="absolute right-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              </div>
            </div>

            {/* Dropdown Results */}
            {!inDialog && showDropdown && searchResults.length > 0 && (
              <div
                role="region"
                aria-label="Patient search results"
                tabIndex={0}
                className="mt-2 max-h-[min(24rem,60dvh)] overflow-y-auto rounded-md border bg-card shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {resultRows}
              </div>
            )}

            {inDialog && !showDropdown && searchResults.length > 0 && (
              <Button type="button" variant="outline" className="mt-2" onClick={() => setShowDropdown(true)}>
                Show matches ({searchResults.length})
              </Button>
            )}

            {/* Loading state */}
            {loading && searchTerm.length >= 2 && (
              <div role="status" className="mt-2 bg-card border rounded-md p-4 text-center text-muted-foreground">
                Searching...
              </div>
            )}

            {/* No results state */}
            {!loading && searchTerm.length >= 2 && searchResults.length === 0 && showDropdown && (
              <div role="status" className="mt-2 bg-card border rounded-md p-4 text-center text-muted-foreground">
                No patients found matching "{searchTerm}"
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {inDialog && (
        <Dialog
          open={showDropdown && searchResults.length > 0}
          onOpenChange={(open) => {
            if (!open) {
              setShowDropdown(false);
              setHighlightedIndex(-1);
            }
          }}
        >
          <DialogContent
            className="flex max-h-[85dvh] max-w-2xl flex-col gap-3 overflow-hidden p-4 sm:p-6"
            onOpenAutoFocus={(event) => {
              // On touch screens, focus the list so the on-screen keyboard does not cover the matches.
              if (window.matchMedia?.("(pointer: coarse)").matches) {
                event.preventDefault();
                dialogListRef.current?.focus();
              }
            }}
          >
            <DialogHeader>
              <DialogTitle>Choose patient</DialogTitle>
              <DialogDescription>
                {searchResults.length} {searchResults.length === 1 ? "patient" : "patients"} found for "{searchTerm.trim()}". Check the patient number, then press Select patient.
              </DialogDescription>
            </DialogHeader>
            <Input
              aria-label="Search patients"
              placeholder="Refine the name, number, phone, or email..."
              value={searchTerm}
              onChange={(e) => {
                selectedSearchTermRef.current = "";
                setSearchTerm(e.target.value);
              }}
              onKeyDown={handleKeyDown}
            />
            <div
              ref={dialogListRef}
              role="region"
              aria-label="Patient search results"
              tabIndex={0}
              className="min-h-0 flex-1 overflow-y-auto overscroll-contain rounded-md border bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {resultRows}
            </div>
          </DialogContent>
        </Dialog>
      )}

      {selectedPatient && (
        <PatientDetailsModal 
          patient={selectedPatient}
          eventId={selectedEvent.id}
          isOpen={!!selectedPatient}
          onClose={() => setSelectedPatient(null)}
        />
      )}

      {editingPatient && (
        <PatientEditModal 
          patient={editingPatient}
          isOpen={!!editingPatient}
          onClose={() => setEditingPatient(null)}
          onPatientUpdated={() => {
            handleSearch(); // Refresh search results
            setEditingPatient(null);
          }}
          selectedEvent={selectedEvent}
        />
      )}
    </div>
  );
};

export default AutocompletePatientSearch;