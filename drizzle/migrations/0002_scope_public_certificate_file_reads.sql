CREATE OR REPLACE FUNCTION public.can_read_certificate_file(_file_path text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.certificates AS c
    WHERE c.public_display_data <> '{}'::jsonb
      AND c.verification_status <> 'revoked'
      AND (
        c.pdf_path = _file_path
        OR c.image_path = _file_path
        OR c.public_display_data ->> 'brandLogoPath' = _file_path
      )
  );
$function$;
REVOKE ALL ON FUNCTION public.can_read_certificate_file(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_read_certificate_file(text) TO anon, authenticated;
DROP POLICY IF EXISTS "Public can read issued certificate files" ON storage.objects;
CREATE POLICY "Public can read published certificate files"
  ON storage.objects FOR SELECT TO anon, authenticated
  USING (
    bucket_id = 'certificate-public-files'
    AND (
      public.has_role(auth.uid(), 'admin'::public.app_role)
      OR public.can_read_certificate_file(name)
    )
  );