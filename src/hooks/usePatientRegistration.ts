import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { logAudit } from "@/lib/audit";
import { mergeConditionLists, mergeNonBlank, type ScreeningDraft } from "@/lib/cardCapture";
import { saveCapturedRegistration, type CaptureSaveResult } from "@/lib/captureRegistration";

export interface PatientData {
  first_name: string;
  last_name: string;
  date_of_birth: string;
  gender: string;
  phone: string;
  email: string;
  parish_id: string;
  town_id: string;
  town_name: string;
  emergency_contact_name: string;
  emergency_contact_phone: string;
  medical_conditions: string;
  allergies: string;
  medications: string;
  insurance_provider: string;
  insurance_number: string;
}

export const usePatientRegistration = (selectedEvent: any, onRegistrationComplete: () => void) => {
  const [loading, setLoading] = useState(false);
  const [knowYourNumbersServiceId, setKnowYourNumbersServiceId] = useState<string>('');
  const [duplicatePatient, setDuplicatePatient] = useState<any>(null);
  const [showDuplicateDialog, setShowDuplicateDialog] = useState(false);
  const [isUpdateMode, setIsUpdateMode] = useState(false);
  const [existingPatientId, setExistingPatientId] = useState<string>('');
  const { toast } = useToast();

  const initialPatientData: PatientData = {
    first_name: "",
    last_name: "",
    date_of_birth: "",
    gender: "",
    phone: "",
    email: "",
    parish_id: "",
    town_id: "",
    town_name: "",
    emergency_contact_name: "",
    emergency_contact_phone: "",
    medical_conditions: "",
    allergies: "",
    medications: "",
    insurance_provider: "",
    insurance_number: ""
  };

  const [patientData, setPatientData] = useState<PatientData>(initialPatientData);
  const [selectedServices, setSelectedServices] = useState<string[]>([]);

  // Auto-select "Know Your Numbers" when services are available
  const initializeServices = async () => {
    try {
      const { data: knowYourNumbersService, error } = await supabase
        .from("services")
        .select("id")
        .ilike("name", "%know your numbers%")
        .single();

      if (!error && knowYourNumbersService) {
        setKnowYourNumbersServiceId(knowYourNumbersService.id);
        setSelectedServices([knowYourNumbersService.id]);
      }
    } catch (error) {
      console.error('Error fetching Know Your Numbers service:', error);
    }
  };

  // Initialize services on mount
  useEffect(() => {
    initializeServices();
  }, []);

  const updatePatientData = (field: string, value: any) => {
    setPatientData(prev => ({ ...prev, [field]: value }));
  };

  const handleServiceToggle = (serviceId: string) => {
    // Prevent deselecting "Know Your Numbers"
    if (serviceId === knowYourNumbersServiceId) {
      return;
    }
    
    setSelectedServices(prev => 
      prev.includes(serviceId) 
        ? prev.filter(id => id !== serviceId)
        : [...prev, serviceId]
    );
  };

  const checkDuplicatePatient = async () => {
    try {
      const { data: existingPatients, error } = await supabase
        .from("patients")
        .select("*")
        .ilike("first_name", patientData.first_name.trim())
        .ilike("last_name", patientData.last_name.trim())
        .eq("is_active", true);

      if (error) throw error;

      if (existingPatients && existingPatients.length > 0) {
        setDuplicatePatient(existingPatients[0]);
        setShowDuplicateDialog(true);
        return true;
      }
      return false;
    } catch (error) {
      console.error("Error checking for duplicate patient:", error);
      return false;
    }
  };

  const handleCustomTownSubmit = async (townName: string) => {
    if (!townName.trim() || !patientData.parish_id) return;

    try {
      // Check if town already exists
      const { data: existingTown, error: checkError } = await supabase
        .from("towns")
        .select("id")
        .eq("name", townName.trim())
        .eq("parish_id", patientData.parish_id)
        .maybeSingle();

      if (checkError) throw checkError;

      if (existingTown) {
        // Town exists, update selection
        updatePatientData("town_id", existingTown.id);
        updatePatientData("town_name", "");
        return;
      }

      // Create new town
      const { data: newTown, error: insertError } = await supabase
        .from("towns")
        .insert([{
          name: townName.trim(),
          parish_id: patientData.parish_id
        }])
        .select()
        .single();

      if (insertError) throw insertError;

      // Update selection to new town
      updatePatientData("town_id", newTown.id);
      updatePatientData("town_name", "");

      toast({
        title: "Town added",
        description: `${townName} has been added to the system.`,
      });
    } catch (error) {
      console.error("Error adding custom town:", error);
      toast({
        title: "Error",
        description: "Failed to add custom town. Please try again.",
        variant: "destructive",
      });
    }
  };

  const handleRegisterPatientForEvent = async (patientId: string) => {
    setLoading(true);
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
        toast({
          title: "Patient already registered",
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
      const { data: visit, error: visitError } = await supabase
        .from("patient_visits")
        .insert([{
          patient_id: patientId,
          event_id: selectedEvent.id,
          queue_number: nextQueueNumber,
          status: 'checked_in'
        }])
        .select()
        .single();

      if (visitError) throw visitError;

      // Get "Know Your Numbers" service ID
      const { data: knowYourNumbersService, error: serviceError } = await supabase
        .from("services")
        .select("id")
        .ilike("name", "%know your numbers%")
        .single();

      if (serviceError) throw serviceError;

      // Prepare service queue entries - always start with "Know Your Numbers"
      const serviceQueueEntries = [
        {
          patient_visit_id: visit.id,
          service_id: knowYourNumbersService.id,
          queue_position: 1,
          status: 'waiting'
        }
      ];

      // Add other selected services after "Know Your Numbers"
      if (selectedServices.length > 0) {
        const otherServiceEntries = selectedServices
          .filter(serviceId => serviceId !== knowYourNumbersService.id)
          .map((serviceId, index) => ({
            patient_visit_id: visit.id,
            service_id: serviceId,
            queue_position: index + 2,
            status: 'waiting'
          }));
        
        serviceQueueEntries.push(...otherServiceEntries);
      }

      const { error: queueError } = await supabase
        .from("service_queue")
        .insert(serviceQueueEntries);

      if (queueError) throw queueError;

      // Get patient name for success message
      const { data: patientData, error: patientError } = await supabase
        .from("patients")
        .select("first_name, last_name")
        .eq("id", patientId)
        .single();

      if (patientError) throw patientError;

      logAudit({
        action: "patient_created",
        entityType: "patient",
        entityId: patientId,
        description: `Registered ${patientData.first_name} ${patientData.last_name} (queue #${nextQueueNumber})`,
        metadata: { event_id: selectedEvent?.id, event_name: selectedEvent?.name },
      });

      toast({
        title: "Patient registered successfully",
        description: `${patientData.first_name} ${patientData.last_name} has been assigned queue number ${nextQueueNumber}.`,
      });

      // Reset form
      setPatientData(initialPatientData);
      setSelectedServices([knowYourNumbersServiceId]);
      setIsUpdateMode(false);
      setExistingPatientId('');
      setDuplicatePatient(null);
      onRegistrationComplete();

    } catch (error) {
      toast({
        title: "Registration failed",
        description: "Failed to register patient for this event. Please try again.",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const handleRegisterPatient = async () => {
    if (!patientData.first_name || !patientData.last_name) {
      toast({
        title: "Missing information",
        description: "Please provide at least first and last name.",
        variant: "destructive",
      });
      return;
    }

    // Check for duplicate patient only if not in update mode
    if (!isUpdateMode) {
      const isDuplicate = await checkDuplicatePatient();
      if (isDuplicate) {
        return;
      }
    }

    setLoading(true);
    try {
      // Handle custom town if present
      if (patientData.town_name && !patientData.town_id && patientData.parish_id) {
        await handleCustomTownSubmit(patientData.town_name);
        // Wait a bit for state to update
        await new Promise(resolve => setTimeout(resolve, 100));
      }
      let patient;
      
      if (isUpdateMode && existingPatientId) {
        // Update existing patient record
        const { data: updatedPatient, error: updateError } = await supabase
          .from("patients")
          .update({
            ...patientData,
            parish_id: patientData.parish_id || null,
            town_id: patientData.town_id || null,
            town_name: null, // Always clear custom town name after processing
          })
          .eq("id", existingPatientId)
          .select()
          .single();

        if (updateError) throw updateError;
        patient = updatedPatient;
        
        // After updating, register for the current event
        await handleRegisterPatientForEvent(patient.id);
        return;
      } else {
        // Create new patient record
        const { data: newPatient, error: patientError } = await supabase
          .from("patients")
          .insert([{
            ...patientData,
            parish_id: patientData.parish_id || null,
            town_id: patientData.town_id || null,
            town_name: null, // Always clear custom town name after processing
            event_id: selectedEvent.id
          }])
          .select()
          .single();

        if (patientError) throw patientError;
        patient = newPatient;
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
      const { data: visit, error: visitError } = await supabase
        .from("patient_visits")
        .insert([{
          patient_id: patient.id,
          event_id: selectedEvent.id,
          queue_number: nextQueueNumber,
          status: 'checked_in'
        }])
        .select()
        .single();

      if (visitError) throw visitError;

      // Get "Know Your Numbers" service ID
      const { data: knowYourNumbersService, error: serviceError } = await supabase
        .from("services")
        .select("id")
        .ilike("name", "%know your numbers%")
        .single();

      if (serviceError) throw serviceError;

      // Prepare service queue entries - always start with "Know Your Numbers"
      const serviceQueueEntries = [
        {
          patient_visit_id: visit.id,
          service_id: knowYourNumbersService.id,
          queue_position: 1,
          status: 'waiting'
        }
      ];

      // Add other selected services after "Know Your Numbers"
      if (selectedServices.length > 0) {
        const otherServiceEntries = selectedServices
          .filter(serviceId => serviceId !== knowYourNumbersService.id) // Avoid duplicates
          .map((serviceId, index) => ({
            patient_visit_id: visit.id,
            service_id: serviceId,
            queue_position: index + 2, // Start from position 2 since "Know Your Numbers" is position 1
            status: 'waiting'
          }));
        
        serviceQueueEntries.push(...otherServiceEntries);
      }

      const { error: queueError } = await supabase
        .from("service_queue")
        .insert(serviceQueueEntries);

      if (queueError) throw queueError;

      toast({
        title: isUpdateMode ? "Patient updated and registered successfully" : "Patient registered successfully",
        description: `${patient.first_name} ${patient.last_name} has been assigned queue number ${nextQueueNumber}.`,
      });

      // Reset form
      setPatientData(initialPatientData);
      setSelectedServices([knowYourNumbersServiceId]); // Keep "Know Your Numbers" selected
      setIsUpdateMode(false);
      setExistingPatientId('');
      setDuplicatePatient(null);
      onRegistrationComplete();

    } catch (error) {
      toast({
        title: "Registration failed",
        description: "Failed to register patient. Please try again.",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const handleUpdateExistingPatient = async () => {
    if (duplicatePatient) {
      console.log("Updating existing patient:", duplicatePatient);
      // Pre-populate form with existing patient data
      setPatientData({
        first_name: duplicatePatient.first_name || "",
        last_name: duplicatePatient.last_name || "",
        date_of_birth: duplicatePatient.date_of_birth || "",
        gender: duplicatePatient.gender || "",
        phone: duplicatePatient.phone || "",
        email: duplicatePatient.email || "",
        parish_id: duplicatePatient.parish_id || "",
        town_id: duplicatePatient.town_id || "",
        town_name: duplicatePatient.town_name || "",
        emergency_contact_name: duplicatePatient.emergency_contact_name || "",
        emergency_contact_phone: duplicatePatient.emergency_contact_phone || "",
        medical_conditions: duplicatePatient.medical_conditions || "",
        allergies: duplicatePatient.allergies || "",
        medications: duplicatePatient.medications || "",
        insurance_provider: duplicatePatient.insurance_provider || "",
        insurance_number: duplicatePatient.insurance_number || ""
      });
      setExistingPatientId(duplicatePatient.id);
      setIsUpdateMode(true);
      setShowDuplicateDialog(false);
      
      console.log("About to register patient for event:", duplicatePatient.id);
      // Automatically proceed with registration for the current event
      try {
        await handleRegisterPatientForEvent(duplicatePatient.id);
      } catch (error) {
        console.error("Error registering patient for event:", error);
      }
    }
  };

  const handleContinueRegistration = async () => {
    setShowDuplicateDialog(false);
    setDuplicatePatient(null);
    
    setLoading(true);
    try {
      // Handle custom town if present
      if (patientData.town_name && !patientData.town_id && patientData.parish_id) {
        await handleCustomTownSubmit(patientData.town_name);
        await new Promise(resolve => setTimeout(resolve, 100));
      }

      // Create patient record
      const { data: patient, error: patientError } = await supabase
        .from("patients")
        .insert([{
          ...patientData,
          parish_id: patientData.parish_id || null,
          town_id: patientData.town_id || null,
          town_name: null,
          event_id: selectedEvent.id
        }])
        .select()
        .single();

      if (patientError) throw patientError;

      // Continue with visit and queue creation...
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
      const { data: visit, error: visitError } = await supabase
        .from("patient_visits")
        .insert([{
          patient_id: patient.id,
          event_id: selectedEvent.id,
          queue_number: nextQueueNumber,
          status: 'checked_in'
        }])
        .select()
        .single();

      if (visitError) throw visitError;

      // Get "Know Your Numbers" service ID
      const { data: knowYourNumbersService, error: serviceError } = await supabase
        .from("services")
        .select("id")
        .ilike("name", "%know your numbers%")
        .single();

      if (serviceError) throw serviceError;

      // Prepare service queue entries
      const serviceQueueEntries = [
        {
          patient_visit_id: visit.id,
          service_id: knowYourNumbersService.id,
          queue_position: 1,
          status: 'waiting'
        }
      ];

      if (selectedServices.length > 0) {
        const otherServiceEntries = selectedServices
          .filter(serviceId => serviceId !== knowYourNumbersService.id)
          .map((serviceId, index) => ({
            patient_visit_id: visit.id,
            service_id: serviceId,
            queue_position: index + 2,
            status: 'waiting'
          }));
        
        serviceQueueEntries.push(...otherServiceEntries);
      }

      const { error: queueError } = await supabase
        .from("service_queue")
        .insert(serviceQueueEntries);

      if (queueError) throw queueError;

      toast({
        title: "Patient registered successfully",
        description: `${patient.first_name} ${patient.last_name} has been assigned queue number ${nextQueueNumber}.`,
      });

      // Reset form
      setPatientData(initialPatientData);
      setSelectedServices([knowYourNumbersServiceId]);
      onRegistrationComplete();

    } catch (error) {
      toast({
        title: "Registration failed",
        description: "Failed to register patient. Please try again.",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const populateFromExistingPatient = (patient: any) => {
    console.log("Populating form with existing patient:", patient);
    setPatientData({
      first_name: patient.first_name || "",
      last_name: patient.last_name || "",
      date_of_birth: patient.date_of_birth || "",
      gender: patient.gender || "",
      phone: patient.phone || "",
      email: patient.email || "",
      parish_id: patient.parish_id || "",
      town_id: patient.town_id || "",
      town_name: patient.town_name || "",
      emergency_contact_name: patient.emergency_contact_name || "",
      emergency_contact_phone: patient.emergency_contact_phone || "",
      medical_conditions: patient.medical_conditions || "",
      allergies: patient.allergies || "",
      medications: patient.medications || "",
      insurance_provider: patient.insurance_provider || "",
      insurance_number: patient.insurance_number || ""
    });
    setExistingPatientId(patient.id);
    setIsUpdateMode(true);

    // Restore services from most recent visit
    if (patient.patient_visits && patient.patient_visits.length > 0) {
      const sortedVisits = [...patient.patient_visits].sort(
        (a: any, b: any) => new Date(b.visit_date).getTime() - new Date(a.visit_date).getTime()
      );
      const mostRecentVisit = sortedVisits[0];
      
      if (mostRecentVisit.service_queue && mostRecentVisit.service_queue.length > 0) {
        const previousServices = mostRecentVisit.service_queue.map((sq: any) => sq.service_id);
        const uniqueServices = [...new Set([knowYourNumbersServiceId, ...previousServices].filter(Boolean))];
        setSelectedServices(uniqueServices);
      }
    }
  };

  const applyCapturedCard = (
    patch: Partial<PatientData>,
    serviceIds: string[],
    location: { parish_id?: string; town_id?: string },
  ) => {
    setPatientData((previous) => {
      const merged = mergeNonBlank(previous, patch);
      if (isUpdateMode && patch.medical_conditions) {
        merged.medical_conditions = mergeConditionLists(previous.medical_conditions, patch.medical_conditions);
      }
      return {
        ...merged,
        parish_id: location.parish_id || merged.parish_id,
        town_id: location.town_id || merged.town_id,
      };
    });
    setSelectedServices((previous) => [...new Set([knowYourNumbersServiceId, ...previous, ...serviceIds].filter(Boolean))]);
  };

  const resetCaptureForm = () => {
    setPatientData(initialPatientData);
    setSelectedServices([knowYourNumbersServiceId].filter(Boolean));
    setIsUpdateMode(false);
    setExistingPatientId("");
    setDuplicatePatient(null);
  };

  const saveCapturedCard = async (options: {
    existingPatient: any | null;
    screening: ScreeningDraft;
    cardFile: File;
    registrationDate?: string;
    papProstateRequested?: boolean;
    papProstateChoice?: "pap" | "prostate" | "unclear" | null;
    papProstateReviewed?: boolean;
  }): Promise<CaptureSaveResult | null> => {
    setLoading(true);
    try {
      const result = await saveCapturedRegistration({
        selectedEvent,
        patientData,
        selectedServices,
        knowYourNumbersServiceId,
        ...options,
      });
      toast({
        title: result.imageSaved ? "Card registration saved" : "Registration saved; card not attached",
        description: result.imageSaved
          ? `Queue number ${result.queueNumber}. The original card is privately attached to this visit.`
          : `Queue number ${result.queueNumber}. The details were saved, but the original image could not be attached. You can retry with this existing patient.`,
        variant: result.imageSaved ? "default" : "destructive",
      });
      resetCaptureForm();
      onRegistrationComplete();
      return result;
    } catch (error) {
      toast({
        title: "Card registration not saved",
        description: error instanceof Error ? error.message : "Please review the details and try again.",
        variant: "destructive",
      });
      return null;
    } finally {
      setLoading(false);
    }
  };

  return {
    patientData,
    selectedServices,
    loading,
    knowYourNumbersServiceId,
    duplicatePatient,
    showDuplicateDialog,
    isUpdateMode,
    updatePatientData,
    handleServiceToggle,
    handleRegisterPatient,
    handleUpdateExistingPatient,
    handleContinueRegistration,
    setShowDuplicateDialog,
    populateFromExistingPatient,
    applyCapturedCard,
    resetCaptureForm,
    saveCapturedCard,
    replaceCapturedGenderService: (previousId: string | null, nextId: string | null) => setSelectedServices((current) => {
      const kept = previousId ? current.filter((id) => id !== previousId) : current;
      return nextId ? [...new Set([...kept, nextId])] : kept;
    })
  };
};