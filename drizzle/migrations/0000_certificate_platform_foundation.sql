CREATE TYPE public.app_role AS ENUM ('admin');

CREATE TABLE public.user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.app_role NOT NULL DEFAULT 'admin',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, role)
);
GRANT SELECT ON public.user_roles TO authenticated;
GRANT ALL ON public.user_roles TO service_role;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id AND role = _role
  );
$$;
REVOKE ALL ON FUNCTION public.has_role(uuid, public.app_role) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.has_role(uuid, public.app_role) FROM anon;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated;

CREATE POLICY "Users can read own role or admins can read all roles"
  ON public.user_roles FOR SELECT TO authenticated
  USING (auth.uid() = user_id OR public.has_role(auth.uid(), 'admin'));

CREATE TABLE public.brands (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  logo_path text,
  description text,
  primary_color text NOT NULL DEFAULT '#176b66',
  secondary_color text NOT NULL DEFAULT '#b24f42',
  website_url text,
  contact_information text,
  certificate_footer text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.brands TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.brands TO authenticated;
GRANT ALL ON public.brands TO service_role;
ALTER TABLE public.brands ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Visitors can read active brands"
  ON public.brands FOR SELECT TO anon USING (is_active = true);
CREATE POLICY "Signed-in users can read active brands and admins can read all"
  ON public.brands FOR SELECT TO authenticated
  USING (is_active = true OR public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins can add brands"
  ON public.brands FOR INSERT TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins can edit brands"
  ON public.brands FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins can remove brands"
  ON public.brands FOR DELETE TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

CREATE TABLE public.certificate_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  brand_id uuid NOT NULL REFERENCES public.brands(id) ON DELETE RESTRICT,
  template_name text NOT NULL,
  background_file_path text,
  template_configuration jsonb NOT NULL DEFAULT '{}'::jsonb,
  page_width integer NOT NULL DEFAULT 1123,
  page_height integer NOT NULL DEFAULT 794,
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT certificate_templates_page_size_positive CHECK (page_width > 0 AND page_height > 0)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.certificate_templates TO authenticated;
GRANT ALL ON public.certificate_templates TO service_role;
ALTER TABLE public.certificate_templates ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins can manage certificate templates"
  ON public.certificate_templates FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE TABLE public.certificates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  certificate_id text NOT NULL UNIQUE,
  brand_id uuid NOT NULL REFERENCES public.brands(id) ON DELETE RESTRICT,
  template_id uuid REFERENCES public.certificate_templates(id) ON DELETE SET NULL,
  recipient_name text NOT NULL,
  certificate_title text NOT NULL,
  description text,
  course_name text,
  issue_date date NOT NULL DEFAULT CURRENT_DATE,
  expiry_date date,
  pdf_path text,
  image_path text,
  public_display_data jsonb NOT NULL DEFAULT '{}'::jsonb,
  verification_status text NOT NULL DEFAULT 'active' CHECK (verification_status IN ('active', 'revoked')),
  created_by uuid NOT NULL,
  revoked_at timestamptz,
  revoked_by uuid,
  revocation_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT certificates_expiry_after_issue CHECK (expiry_date IS NULL OR expiry_date >= issue_date)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.certificates TO authenticated;
GRANT ALL ON public.certificates TO service_role;
ALTER TABLE public.certificates ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins can manage certificates"
  ON public.certificates FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE TABLE public.certificate_signatures (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  certificate_uuid uuid NOT NULL REFERENCES public.certificates(id) ON DELETE CASCADE,
  signer_name text NOT NULL,
  designation text,
  signature_image_path text,
  display_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.certificate_signatures TO authenticated;
GRANT ALL ON public.certificate_signatures TO service_role;
ALTER TABLE public.certificate_signatures ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins can manage certificate signatures"
  ON public.certificate_signatures FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE TABLE public.certificate_activity_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  certificate_uuid uuid NOT NULL REFERENCES public.certificates(id) ON DELETE CASCADE,
  action text NOT NULL CHECK (action IN ('issued', 'revoked', 'reactivated')),
  performed_by uuid NOT NULL,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.certificate_activity_logs TO authenticated;
GRANT ALL ON public.certificate_activity_logs TO service_role;
ALTER TABLE public.certificate_activity_logs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins can manage certificate activity logs"
  ON public.certificate_activity_logs FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE INDEX certificate_templates_brand_idx ON public.certificate_templates(brand_id, is_active);
CREATE INDEX certificates_brand_created_idx ON public.certificates(brand_id, created_at DESC);
CREATE INDEX certificates_status_idx ON public.certificates(verification_status, issue_date DESC);
CREATE INDEX certificate_signatures_certificate_idx ON public.certificate_signatures(certificate_uuid, display_order);
CREATE INDEX certificate_activity_certificate_idx ON public.certificate_activity_logs(certificate_uuid, created_at DESC);

CREATE OR REPLACE FUNCTION public.assign_certificate_id()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  brand_code text;
BEGIN
  IF NEW.certificate_id IS NULL OR btrim(NEW.certificate_id) = '' THEN
    SELECT left(regexp_replace(upper(b.slug), '[^A-Z0-9]', '', 'g'), 12)
      INTO brand_code
      FROM public.brands AS b
      WHERE b.id = NEW.brand_id;
    IF brand_code IS NULL OR brand_code = '' THEN
      RAISE EXCEPTION 'A valid brand is required to create a certificate';
    END IF;
    NEW.certificate_id := 'CERT-' || brand_code || '-' || to_char(CURRENT_DATE, 'YYYY') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12));
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER assign_certificate_id_before_insert
  BEFORE INSERT ON public.certificates
  FOR EACH ROW EXECUTE FUNCTION public.assign_certificate_id();

CREATE OR REPLACE FUNCTION public.lookup_certificate(_certificate_id text)
RETURNS TABLE (
  certificate_id text,
  verification_status text,
  public_display_data jsonb,
  pdf_path text,
  image_path text,
  issue_date date,
  expiry_date date
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT
    c.certificate_id,
    CASE
      WHEN c.verification_status = 'revoked' THEN 'revoked'
      WHEN c.expiry_date IS NOT NULL AND c.expiry_date < CURRENT_DATE THEN 'expired'
      ELSE 'verified'
    END,
    c.public_display_data,
    c.pdf_path,
    c.image_path,
    c.issue_date,
    c.expiry_date
  FROM public.certificates AS c
  WHERE c.certificate_id = upper(btrim(_certificate_id))
    AND c.public_display_data <> '{}'::jsonb;
$$;
REVOKE ALL ON FUNCTION public.lookup_certificate(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.lookup_certificate(text) TO anon, authenticated;

CREATE POLICY "Public can read issued certificate files"
  ON storage.objects FOR SELECT TO anon, authenticated
  USING (bucket_id = 'certificate-public-files');
CREATE POLICY "Admins can upload issued certificate files"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'certificate-public-files' AND public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins can update issued certificate files"
  ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'certificate-public-files' AND public.has_role(auth.uid(), 'admin'))
  WITH CHECK (bucket_id = 'certificate-public-files' AND public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins can delete issued certificate files"
  ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'certificate-public-files' AND public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins can read private certificate assets"
  ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'certificate-admin-assets' AND public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins can upload private certificate assets"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'certificate-admin-assets' AND public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins can update private certificate assets"
  ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'certificate-admin-assets' AND public.has_role(auth.uid(), 'admin'))
  WITH CHECK (bucket_id = 'certificate-admin-assets' AND public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins can delete private certificate assets"
  ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'certificate-admin-assets' AND public.has_role(auth.uid(), 'admin'));