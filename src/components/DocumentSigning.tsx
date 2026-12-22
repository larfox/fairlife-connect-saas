import { useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Check,
  ChevronsUpDown,
  FileSignature,
  Loader2,
  Plus,
  RotateCcw,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { logAudit } from "@/lib/audit";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Command, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import SignaturePad, { type SignaturePadHandle } from "@/components/SignaturePad";

const PAGE_SIZE = 1000;

type PersonKind = "patient" | "staff";

type SearchChoice = {
  id: string;
  label: string;
  kind?: PersonKind;
};

type SearchGroup = {
  label: string;
  choices: SearchChoice[];
};

interface SearchOrTypeProps {
  id: string;
  value: string;
  placeholder: string;
  searchPlaceholder: string;
  groups: SearchGroup[];
  emptyMessage: string;
  onChoose: (choice: SearchChoice | null, typedValue: string) => void;
}

interface DocumentSignature {
  id: string;
  signer_name: string;
  document_name: string;
  signed_for_date: string;
  signature_data: string;
  created_at: string;
}

const localDateValue = () => {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 10);
};

const displayDate = (value: string) =>
  new Date(`${value}T00:00:00`).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });

function SearchOrType({
  id,
  value,
  placeholder,
  searchPlaceholder,
  groups,
  emptyMessage,
  onChoose,
}: SearchOrTypeProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const typedValue = search.trim();

  const filteredGroups = useMemo(() => {
    const query = typedValue.toLocaleLowerCase();
    return groups
      .map((group) => ({
        ...group,
        choices: group.choices
          .filter((choice) => !query || choice.label.toLocaleLowerCase().includes(query))
          .slice(0, 8),
      }))
      .filter((group) => group.choices.length > 0);
  }, [groups, typedValue]);

  const choose = (choice: SearchChoice | null) => {
    onChoose(choice, choice?.label ?? typedValue);
    setSearch("");
    setOpen(false);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          className="w-full justify-between font-normal"
        >
          <span className={`truncate ${value ? "" : "text-muted-foreground"}`}>
            {value || placeholder}
          </span>
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-60" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[var(--radix-popover-trigger-width)] p-0">
        <Command shouldFilter={false}>
          <CommandInput
            value={search}
            onValueChange={setSearch}
            placeholder={searchPlaceholder}
            aria-label={searchPlaceholder}
          />
          <CommandList>
            {typedValue && (
              <CommandGroup heading="Use what you typed">
                <CommandItem value={`typed-${typedValue}`} onSelect={() => choose(null)}>
                  <Plus className="mr-2 h-4 w-4" />
                  Use “{typedValue}”
                </CommandItem>
              </CommandGroup>
            )}
            {filteredGroups.map((group) => (
              <CommandGroup key={group.label} heading={group.label}>
                {group.choices.map((choice) => (
                  <CommandItem
                    key={`${group.label}-${choice.id}`}
                    value={`${group.label}-${choice.id}-${choice.label}`}
                    onSelect={() => choose(choice)}
                  >
                    <Check
                      className={`mr-2 h-4 w-4 ${value === choice.label ? "opacity-100" : "opacity-0"}`}
                    />
                    {choice.label}
                  </CommandItem>
                ))}
              </CommandGroup>
            ))}
            {!typedValue && filteredGroups.length === 0 && (
              <p className="p-4 text-sm text-muted-foreground">{emptyMessage}</p>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

const fetchPeople = async (): Promise<SearchGroup[]> => {
  const fetchPatients = async () => {
    const rows: SearchChoice[] = [];
    for (let start = 0; ; start += PAGE_SIZE) {
      const { data, error } = await supabase
        .from("patients")
        .select("id, first_name, last_name")
        .eq("is_active", true)
        .order("last_name")
        .order("first_name")
        .range(start, start + PAGE_SIZE - 1);
      if (error) throw error;
      rows.push(
        ...(data ?? []).map((person) => ({
          id: person.id,
          label: `${person.first_name} ${person.last_name}`.trim(),
          kind: "patient" as const,
        })),
      );
      if (!data || data.length < PAGE_SIZE) return rows;
    }
  };

  const fetchStaff = async () => {
    const rows: SearchChoice[] = [];
    for (let start = 0; ; start += PAGE_SIZE) {
      const { data, error } = await supabase
        .from("staff")
        .select("id, first_name, last_name")
        .eq("is_active", true)
        .order("last_name")
        .order("first_name")
        .range(start, start + PAGE_SIZE - 1);
      if (error) throw error;
      rows.push(
        ...(data ?? []).map((person) => ({
          id: person.id,
          label: `${person.first_name} ${person.last_name}`.trim(),
          kind: "staff" as const,
        })),
      );
      if (!data || data.length < PAGE_SIZE) return rows;
    }
  };

  const [patients, staff] = await Promise.all([fetchPatients(), fetchStaff()]);
  return [
    { label: "Patients", choices: patients },
    { label: "Staff", choices: staff },
  ];
};

const fetchDocumentNames = async () => {
  const names = new Map<string, string>();
  for (let start = 0; ; start += PAGE_SIZE) {
    const { data, error } = await supabase
      .from("document_signatures")
      .select("document_name")
      .order("document_name")
      .range(start, start + PAGE_SIZE - 1);
    if (error) throw error;
    for (const row of data ?? []) {
      const key = row.document_name.trim().toLocaleLowerCase();
      if (!names.has(key)) names.set(key, row.document_name.trim());
    }
    if (!data || data.length < PAGE_SIZE) break;
  }
  return [...names.values()].sort((a, b) => a.localeCompare(b));
};

const fetchRecentSignatures = async (): Promise<DocumentSignature[]> => {
  const { data, error } = await supabase
    .from("document_signatures")
    .select("id, signer_name, document_name, signed_for_date, signature_data, created_at")
    .order("created_at", { ascending: false })
    .limit(12);
  if (error) throw error;
  return data ?? [];
};

const DocumentSigning = () => {
  const [signerName, setSignerName] = useState("");
  const [selectedPerson, setSelectedPerson] = useState<{ id: string; kind: PersonKind } | null>(null);
  const [documentName, setDocumentName] = useState("");
  const [signedForDate, setSignedForDate] = useState(localDateValue);
  const [hasSignature, setHasSignature] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const signaturePadRef = useRef<SignaturePadHandle>(null);
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const peopleQuery = useQuery({
    queryKey: ["document-signing-people"],
    queryFn: fetchPeople,
    staleTime: 60_000,
  });
  const documentNamesQuery = useQuery({
    queryKey: ["document-signing-document-names"],
    queryFn: fetchDocumentNames,
    staleTime: 30_000,
  });
  const recentQuery = useQuery({
    queryKey: ["document-signatures-recent"],
    queryFn: fetchRecentSignatures,
  });

  const documentGroups = useMemo<SearchGroup[]>(
    () => [
      {
        label: "Saved document names",
        choices: (documentNamesQuery.data ?? []).map((name) => ({ id: name, label: name })),
      },
    ],
    [documentNamesQuery.data],
  );

  const resetForm = () => {
    setSignerName("");
    setSelectedPerson(null);
    setDocumentName("");
    setSignedForDate(localDateValue());
    setFormError(null);
    signaturePadRef.current?.clear();
  };

  const saveMutation = useMutation({
    mutationFn: async (signatureData: string) => {
      const { data: userData, error: userError } = await supabase.auth.getUser();
      if (userError || !userData.user) {
        throw new Error("Your sign-in session is unavailable. Sign in again before accepting a signature.");
      }

      const payload = {
        signer_name: signerName.trim(),
        document_name: documentName.trim(),
        signed_for_date: signedForDate,
        signature_data: signatureData,
        patient_id: selectedPerson?.kind === "patient" ? selectedPerson.id : null,
        staff_id: selectedPerson?.kind === "staff" ? selectedPerson.id : null,
        recorded_by: userData.user.id,
      };

      const { data, error } = await supabase
        .from("document_signatures")
        .insert(payload)
        .select("id, signer_name, document_name, signed_for_date, signature_data, created_at")
        .single();
      if (error) throw error;

      await logAudit({
        action: "document_signature_accepted",
        entityType: "document_signature",
        entityId: data.id,
        description: `Accepted ${documentName.trim()} for ${signerName.trim()}`,
        metadata: {
          signerName: signerName.trim(),
          documentName: documentName.trim(),
          signedForDate,
        },
      });
      return data;
    },
    onSuccess: async () => {
      toast({
        title: "Signature accepted",
        description: `${documentName.trim()} for ${signerName.trim()} has been saved.`,
      });
      resetForm();
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["document-signatures-recent"] }),
        queryClient.invalidateQueries({ queryKey: ["document-signing-document-names"] }),
      ]);
    },
    onError: (error) => {
      const message = error instanceof Error ? error.message : "The signature could not be saved.";
      setFormError(message);
      toast({
        title: "Could not accept signature",
        description: message,
        variant: "destructive",
      });
    },
  });

  const acceptSignature = () => {
    setFormError(null);
    const missing: string[] = [];
    if (!signerName.trim()) missing.push("the person’s name");
    if (!documentName.trim()) missing.push("the document name");
    if (!signedForDate) missing.push("the signing date");
    if (!hasSignature) missing.push("a signature");
    if (missing.length > 0) {
      setFormError(`Please provide ${missing.join(", ")}.`);
      return;
    }

    const signatureData = signaturePadRef.current?.exportSignature();
    if (!signatureData) {
      setFormError("The signature space is empty. Please sign before accepting.");
      setHasSignature(false);
      return;
    }
    saveMutation.mutate(signatureData);
  };

  return (
    <div className="min-w-0 bg-background px-3 py-4 md:px-4">
      <div className="mb-4">
        <h1 className="flex items-center gap-2 text-2xl font-bold text-foreground">
          <FileSignature className="h-6 w-6 text-primary" />
          Document Signing
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Record who received a document and keep their accepted signature with the receipt.
        </p>
      </div>

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(20rem,0.75fr)]">
        <Card>
          <CardHeader>
            <CardTitle>New document receipt</CardTitle>
            <CardDescription>Choose an existing name or type one that is not listed.</CardDescription>
          </CardHeader>
          <CardContent>
            <form
              className="space-y-4"
              onSubmit={(event) => {
                event.preventDefault();
                acceptSignature();
              }}
            >
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="signer-name">Person’s name</Label>
                  <SearchOrType
                    id="signer-name"
                    value={signerName}
                    placeholder="Search patients or staff, or type a name"
                    searchPlaceholder="Search patients or staff"
                    groups={peopleQuery.data ?? []}
                    emptyMessage={
                      peopleQuery.isLoading
                        ? "Loading patients and staff…"
                        : "No saved names available. Type a name to continue."
                    }
                    onChoose={(choice, typedValue) => {
                      setSignerName(typedValue);
                      setSelectedPerson(
                        choice?.kind ? { id: choice.id, kind: choice.kind } : null,
                      );
                      setFormError(null);
                    }}
                  />
                  {selectedPerson && (
                    <p className="text-xs text-muted-foreground">
                      Linked to the selected {selectedPerson.kind} record.
                    </p>
                  )}
                  {peopleQuery.isError && (
                    <p className="text-xs text-muted-foreground">
                      Saved names could not be loaded. You can still type a name.
                    </p>
                  )}
                </div>

                <div className="space-y-2">
                  <Label htmlFor="document-name">Document name</Label>
                  <SearchOrType
                    id="document-name"
                    value={documentName}
                    placeholder="Choose a saved name or type a new one"
                    searchPlaceholder="Search or enter a document name"
                    groups={documentGroups}
                    emptyMessage={
                      documentNamesQuery.isLoading
                        ? "Loading saved document names…"
                        : "No saved document names yet. Type one to continue."
                    }
                    onChoose={(_choice, typedValue) => {
                      setDocumentName(typedValue);
                      setFormError(null);
                    }}
                  />
                </div>
              </div>

              <div className="max-w-xs space-y-2">
                <Label htmlFor="signed-for-date">Date signed</Label>
                <Input
                  id="signed-for-date"
                  type="date"
                  value={signedForDate}
                  onChange={(event) => {
                    setSignedForDate(event.target.value);
                    setFormError(null);
                  }}
                  required
                />
              </div>

              <div className="space-y-2">
                <Label>Signature</Label>
                <SignaturePad ref={signaturePadRef} onChange={setHasSignature} />
              </div>

              {formError && (
                <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
                  {formError}
                </p>
              )}

              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    signaturePadRef.current?.clear();
                    setFormError(null);
                  }}
                  disabled={!hasSignature || saveMutation.isPending}
                >
                  <RotateCcw className="h-4 w-4" />
                  Retry
                </Button>
                <Button type="submit" disabled={!hasSignature || saveMutation.isPending}>
                  {saveMutation.isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Check className="h-4 w-4" />
                  )}
                  {saveMutation.isPending ? "Saving…" : "Accept Signature"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Recent signatures</CardTitle>
            <CardDescription>The latest accepted document receipts.</CardDescription>
          </CardHeader>
          <CardContent>
            {recentQuery.isLoading ? (
              <p className="text-sm text-muted-foreground">Loading recent signatures…</p>
            ) : recentQuery.isError ? (
              <p role="alert" className="text-sm text-destructive">
                Recent signatures could not be loaded.
              </p>
            ) : (recentQuery.data ?? []).length === 0 ? (
              <p className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">
                Accepted signatures will appear here.
              </p>
            ) : (
              <ul className="space-y-3">
                {recentQuery.data?.map((record) => (
                  <li key={record.id} className="rounded-md border bg-card p-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate font-medium text-card-foreground">{record.document_name}</p>
                        <p className="truncate text-sm text-muted-foreground">{record.signer_name}</p>
                      </div>
                      <time dateTime={record.signed_for_date} className="shrink-0 text-xs text-muted-foreground">
                        {displayDate(record.signed_for_date)}
                      </time>
                    </div>
                    <img
                      src={record.signature_data}
                      alt={`Signature for ${record.signer_name}`}
                      className="mt-3 h-16 w-full rounded border bg-white object-contain object-left"
                    />
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
};

export default DocumentSigning;
