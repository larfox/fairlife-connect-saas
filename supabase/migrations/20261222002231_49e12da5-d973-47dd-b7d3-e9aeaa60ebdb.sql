DROP POLICY "Active staff can create their own document signatures" ON public.document_signatures;

CREATE POLICY "Active staff can create their own document signatures"
ON public.document_signatures
FOR INSERT
TO authenticated
WITH CHECK (public.is_active_staff() AND recorded_by = (select auth.uid()));