import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";

import type { Database, Json } from "@/integrations/supabase/types";

const lookupInput = z.object({ certificateId: z.string().trim().min(1).max(128) });

export function canExposeCertificateFiles(verificationStatus: string) {
  return verificationStatus !== "revoked";
}

export const lookupCertificate = createServerFn({ method: "GET" })
  .inputValidator((input) => lookupInput.parse(input))
  .handler(async ({ data }) => {
    const url = process.env["SUPABASE_URL"];
    const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
    if (!url || !key) throw new Error("Certificate verification is temporarily unavailable.");

    const publicClient = createClient<Database>(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        fetch: (input, init) => {
          const headers = new Headers(init?.headers);
          if (key.startsWith("sb_") && headers.get("Authorization") === `Bearer ${key}`) {
            headers.delete("Authorization");
          }
          headers.set("apikey", key);
          return fetch(input, { ...init, headers });
        },
      },
    });

    const { data: rows, error } = await publicClient.rpc("lookup_certificate", {
      _certificate_id: data.certificateId,
    });
    if (error) throw new Error("Certificate verification is temporarily unavailable.");
    const certificate = rows?.[0];
    if (!certificate) return null;

    const canExposeFiles = canExposeCertificateFiles(certificate.verification_status);
    const [pdfUrl, imageUrl, logoUrl, pdfDownloadUrl, imageDownloadUrl] = await Promise.all([
      signPublicFile(publicClient, canExposeFiles ? certificate.pdf_path : null),
      signPublicFile(publicClient, canExposeFiles ? certificate.image_path : null),
      signPublicFile(publicClient, canExposeFiles ? getJsonString(certificate.public_display_data, "brandLogoPath") : null),
      signPublicFile(publicClient, canExposeFiles ? certificate.pdf_path : null, `${certificate.certificate_id}.pdf`),
      signPublicFile(publicClient, canExposeFiles ? certificate.image_path : null, `${certificate.certificate_id}.jpg`),
    ]);

    return { ...certificate, pdfUrl, imageUrl, logoUrl, pdfDownloadUrl, imageDownloadUrl };
  });

function getJsonString(value: Json, key: string) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const entry = value[key];
  return typeof entry === "string" ? entry : null;
}

async function signPublicFile(client: ReturnType<typeof createClient<Database>>, path: string | null, downloadName?: string) {
  if (!path) return null;
  const { data, error } = await client.storage.from("certificate-public-files").createSignedUrl(
    path,
    3600,
    downloadName ? { download: downloadName } : undefined,
  );
  return error ? null : data.signedUrl;
}