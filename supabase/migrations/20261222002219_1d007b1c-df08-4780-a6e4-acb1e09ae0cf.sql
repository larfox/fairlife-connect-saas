CREATE TABLE public.document_signatures (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  signer_name text NOT NULL,
  document_name text NOT NULL,
  signed_for_date date NOT NULL DEFAULT current_date,
  signature_data text NOT NULL,
  patient_id uuid REFERENCES public.patients(id) ON DELETE SET NULL,
  staff_id uuid REFERENCES public.staff(id) ON DELETE SET NULL,
  recorded_by uuid NOT NULL,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT document_signatures_signer_name_not_blank CHECK (btrim(signer_name) <> ''),
  CONSTRAINT document_signatures_document_name_not_blank CHECK (btrim(document_name) <> '')
);

CREATE INDEX document_signatures_patient_id_idx ON public.document_signatures (patient_id);
CREATE INDEX document_signatures_staff_id_idx ON public.document_signatures (staff_id);
CREATE INDEX document_signatures_recorded_by_idx ON public.document_signatures (recorded_by);
CREATE INDEX document_signatures_created_at_idx ON public.document_signatures (created_at DESC);
CREATE INDEX document_signatures_document_name_idx ON public.document_signatures (document_name);

GRANT SELECT, INSERT ON public.document_signatures TO authenticated;
GRANT ALL ON public.document_signatures TO service_role;

ALTER TABLE public.document_signatures ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Active staff can view document signatures"
ON public.document_signatures
FOR SELECT
TO authenticated
USING (public.is_active_staff());

CREATE POLICY "Active staff can create their own document signatures"
ON public.document_signatures
FOR INSERT
TO authenticated
WITH CHECK (public.is_active_staff() AND recorded_by = auth.uid());

CREATE TRIGGER update_document_signatures_updated_at
BEFORE UPDATE ON public.document_signatures
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();