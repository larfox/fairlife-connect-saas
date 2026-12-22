ALTER TABLE public.patient_visits
  ADD COLUMN IF NOT EXISTS card_image_path text;

COMMENT ON COLUMN public.patient_visits.card_image_path IS
  'Private storage path for the original patient information card image.';

CREATE POLICY "Active staff can view patient card images"
ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id = 'patient-cards'
  AND (SELECT public.is_active_staff())
);

CREATE POLICY "Active staff can upload patient card images"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'patient-cards'
  AND (SELECT public.is_active_staff())
);