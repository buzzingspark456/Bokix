-- Lagringens buckets och regler i produktionen, tagna 2026-12-02 med psql.
-- storage-schemat ägs av Supabase och kommer inte med i produktion.sql.

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types) VALUES ('blogimages', 'blogimages', t, 5242880, '{image/jpeg,image/png,image/webp}') ON CONFLICT (id) DO UPDATE SET public = EXCLUDED.public, file_size_limit = EXCLUDED.file_size_limit, allowed_mime_types = EXCLUDED.allowed_mime_types;
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types) VALUES ('bokix-arkiv', 'bokix-arkiv', f, NULL, NULL) ON CONFLICT (id) DO UPDATE SET public = EXCLUDED.public, file_size_limit = EXCLUDED.file_size_limit, allowed_mime_types = EXCLUDED.allowed_mime_types;
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types) VALUES ('bokix-uploads', 'bokix-uploads', f, 10485760, '{image/jpeg,image/png,image/webp,application/pdf}') ON CONFLICT (id) DO UPDATE SET public = EXCLUDED.public, file_size_limit = EXCLUDED.file_size_limit, allowed_mime_types = EXCLUDED.allowed_mime_types;
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types) VALUES ('companylogo', 'companylogo', t, 3145728, '{image/jpeg,image/png}') ON CONFLICT (id) DO UPDATE SET public = EXCLUDED.public, file_size_limit = EXCLUDED.file_size_limit, allowed_mime_types = EXCLUDED.allowed_mime_types;
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types) VALUES ('profile', 'profile', t, 3145728, '{image/jpeg,image/png}') ON CONFLICT (id) DO UPDATE SET public = EXCLUDED.public, file_size_limit = EXCLUDED.file_size_limit, allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "Egen läsning i bokix-uploads" ON storage.objects;
CREATE POLICY "Egen läsning i bokix-uploads" ON storage.objects AS PERMISSIVE FOR SELECT TO authenticated USING (((bucket_id = 'bokix-uploads'::text) AND ((storage.foldername(name))[1] = ( SELECT (auth.uid())::text AS uid))));

DROP POLICY IF EXISTS "Egen läsning i companylogo" ON storage.objects;
CREATE POLICY "Egen läsning i companylogo" ON storage.objects AS PERMISSIVE FOR SELECT TO authenticated USING (((bucket_id = 'companylogo'::text) AND ((storage.foldername(name))[1] = ( SELECT (auth.uid())::text AS uid))));

DROP POLICY IF EXISTS "Egen läsning i profile" ON storage.objects;
CREATE POLICY "Egen läsning i profile" ON storage.objects AS PERMISSIVE FOR SELECT TO authenticated USING (((bucket_id = 'profile'::text) AND ((storage.foldername(name))[1] = ( SELECT (auth.uid())::text AS uid))));

DROP POLICY IF EXISTS "Egen radering i bokix-uploads" ON storage.objects;
CREATE POLICY "Egen radering i bokix-uploads" ON storage.objects AS PERMISSIVE FOR DELETE TO authenticated USING (((bucket_id = 'bokix-uploads'::text) AND ((storage.foldername(name))[1] = ( SELECT (auth.uid())::text AS uid))));

DROP POLICY IF EXISTS "Egen radering i companylogo" ON storage.objects;
CREATE POLICY "Egen radering i companylogo" ON storage.objects AS PERMISSIVE FOR DELETE TO authenticated USING (((bucket_id = 'companylogo'::text) AND ((storage.foldername(name))[1] = ( SELECT (auth.uid())::text AS uid))));

DROP POLICY IF EXISTS "Egen radering i profile" ON storage.objects;
CREATE POLICY "Egen radering i profile" ON storage.objects AS PERMISSIVE FOR DELETE TO authenticated USING (((bucket_id = 'profile'::text) AND ((storage.foldername(name))[1] = ( SELECT (auth.uid())::text AS uid))));

DROP POLICY IF EXISTS "Egen uppdatering i bokix-uploads" ON storage.objects;
CREATE POLICY "Egen uppdatering i bokix-uploads" ON storage.objects AS PERMISSIVE FOR UPDATE TO authenticated USING (((bucket_id = 'bokix-uploads'::text) AND ((storage.foldername(name))[1] = ( SELECT (auth.uid())::text AS uid)))) WITH CHECK (((bucket_id = 'bokix-uploads'::text) AND ((storage.foldername(name))[1] = ( SELECT (auth.uid())::text AS uid))));

DROP POLICY IF EXISTS "Egen uppdatering i companylogo" ON storage.objects;
CREATE POLICY "Egen uppdatering i companylogo" ON storage.objects AS PERMISSIVE FOR UPDATE TO authenticated USING (((bucket_id = 'companylogo'::text) AND ((storage.foldername(name))[1] = ( SELECT (auth.uid())::text AS uid)))) WITH CHECK (((bucket_id = 'companylogo'::text) AND ((storage.foldername(name))[1] = ( SELECT (auth.uid())::text AS uid))));

DROP POLICY IF EXISTS "Egen uppdatering i profile" ON storage.objects;
CREATE POLICY "Egen uppdatering i profile" ON storage.objects AS PERMISSIVE FOR UPDATE TO authenticated USING (((bucket_id = 'profile'::text) AND ((storage.foldername(name))[1] = ( SELECT (auth.uid())::text AS uid)))) WITH CHECK (((bucket_id = 'profile'::text) AND ((storage.foldername(name))[1] = ( SELECT (auth.uid())::text AS uid))));

DROP POLICY IF EXISTS "Egen uppladdning i bokix-uploads" ON storage.objects;
CREATE POLICY "Egen uppladdning i bokix-uploads" ON storage.objects AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'bokix-uploads'::text) AND ((storage.foldername(name))[1] = ( SELECT (auth.uid())::text AS uid))));

DROP POLICY IF EXISTS "Egen uppladdning i companylogo" ON storage.objects;
CREATE POLICY "Egen uppladdning i companylogo" ON storage.objects AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'companylogo'::text) AND ((storage.foldername(name))[1] = ( SELECT (auth.uid())::text AS uid))));

DROP POLICY IF EXISTS "Egen uppladdning i profile" ON storage.objects;
CREATE POLICY "Egen uppladdning i profile" ON storage.objects AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'profile'::text) AND ((storage.foldername(name))[1] = ( SELECT (auth.uid())::text AS uid))));

DROP POLICY IF EXISTS "Tvåfaktor krävs för bokix-uploads" ON storage.objects;
CREATE POLICY "Tvåfaktor krävs för bokix-uploads" ON storage.objects AS RESTRICTIVE FOR ALL TO authenticated USING (((bucket_id <> 'bokix-uploads'::text) OR ( SELECT private.mfa_ok() AS mfa_ok))) WITH CHECK (((bucket_id <> 'bokix-uploads'::text) OR ( SELECT private.mfa_ok() AS mfa_ok)));

DROP POLICY IF EXISTS "Users upload their own company logo" ON storage.objects;
CREATE POLICY "Users upload their own company logo" ON storage.objects AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'companylogo'::text) AND ((storage.foldername(name))[1] = ( SELECT (auth.uid())::text AS uid))));

DROP POLICY IF EXISTS "Users upload their own profile logo" ON storage.objects;
CREATE POLICY "Users upload their own profile logo" ON storage.objects AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'profile'::text) AND ((storage.foldername(name))[1] = ( SELECT (auth.uid())::text AS uid))));

-- Schemalagda jobb i databasen (pg_cron):
--   (pg_cron används inte)
