import { useState, type CSSProperties } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, BadgeCheck, Ban, CalendarDays, Copy, Download, FileQuestion, ShieldAlert, ShieldCheck, ZoomIn } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { lookupCertificate } from "@/lib/certificate-lookup.functions";
import type { Database, Json } from "@/integrations/supabase/types";

type LookupRow = Database["public"]["Functions"]["lookup_certificate"]["Returns"][number] & {
  pdfUrl: string | null;
  imageUrl: string | null;
  logoUrl: string | null;
  pdfDownloadUrl: string | null;
  imageDownloadUrl: string | null;
};

export const Route = createFileRoute("/verify/$certificateId")({
  loader: ({ params }) => lookupCertificate({ data: { certificateId: params.certificateId } }),
  head: ({ params }) => ({
    meta: [
      { title: `Certificate ${params.certificateId} | CertiVerify` },
      { name: "description", content: `Public verification record for certificate ${params.certificateId}.` },
      { property: "og:title", content: `Certificate ${params.certificateId} | CertiVerify` },
      { property: "og:description", content: "View the issuer, certificate details, and current verification status." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: CertificatePage,
});

function CertificatePage() {
  const certificate = Route.useLoaderData() as LookupRow | null;
  const [copied, setCopied] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);

  if (!certificate) {
    return (
      <PublicShell>
        <div className="mx-auto max-w-2xl py-16 text-center">
          <span className="mx-auto flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
            <FileQuestion className="size-6" aria-hidden="true" />
          </span>
          <h1 className="mt-5 font-serif text-3xl">Certificate not found</h1>
          <p className="mt-3 text-muted-foreground">Check the ID and try again. No record is available for this number.</p>
          <Button asChild className="mt-7"><Link to="/">Search another ID</Link></Button>
        </div>
      </PublicShell>
    );
  }

  const display = certificate.public_display_data;
  const brandName = getDisplayString(display, "brandName") ?? "Certificate issuer";
  const recipientName = getDisplayString(display, "recipientName") ?? "Recipient";
  const title = getDisplayString(display, "certificateTitle") ?? "Certificate";
  const courseName = getDisplayString(display, "courseName");
  const description = getDisplayString(display, "description");
  const footer = getDisplayString(display, "certificateFooter");
  const primaryColor = getDisplayString(display, "primaryColor");
  const secondaryColor = getDisplayString(display, "secondaryColor");
  const isReadyMadeCertificate = getDisplayString(display, "certificateSource") === "ready-made";
  const brandStyle: CSSProperties = {};
  if (primaryColor) brandStyle["--brand-primary" as keyof CSSProperties] = primaryColor as never;
  if (secondaryColor) brandStyle["--brand-secondary" as keyof CSSProperties] = secondaryColor as never;
  const statusLabel = certificate.verification_status === "verified" ? "Verified" : certificate.verification_status === "revoked" ? "Revoked" : "Expired";
  const statusClass = certificate.verification_status === "verified" ? "status-verified" : certificate.verification_status === "revoked" ? "status-revoked" : "status-expired";
  const StatusIcon = certificate.verification_status === "verified" ? BadgeCheck : certificate.verification_status === "revoked" ? Ban : ShieldAlert;

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <PublicShell>
      <div className="mx-auto max-w-5xl py-8 sm:py-12" style={brandStyle}>
        <Link to="/" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" aria-hidden="true" /> Back to lookup
        </Link>
        <div className="mt-7 flex flex-col gap-5 border-b border-border pb-6 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.1em] text-primary">Public verification record</p>
            <h1 className="mt-2 font-serif text-3xl sm:text-4xl">{brandName}</h1>
          </div>
          <span className={`inline-flex w-fit items-center gap-2 rounded-sm px-3 py-1.5 text-sm font-semibold ${statusClass}`}>
            <StatusIcon className="size-4" aria-hidden="true" /> {statusLabel}
          </span>
        </div>

        <div className="grid gap-8 py-8 lg:grid-cols-[1.1fr_0.9fr]">
          <section className={`certificate-sheet flex min-h-[390px] flex-col ${isReadyMadeCertificate && certificate.imageUrl ? "p-0" : "justify-between p-8 sm:p-12"}`} aria-label="Certificate details" style={brandStyle}>
            {isReadyMadeCertificate && certificate.imageUrl ? (
              <div className="relative flex min-h-[390px] flex-1 flex-col">
                <div className="relative flex items-center justify-between gap-4 border-b border-border bg-background px-5 py-4 sm:px-8" style={{ borderColor: "var(--brand-primary)" }}>
                  <div className="flex min-w-0 items-center gap-3">
                    {certificate.logoUrl ? <img src={certificate.logoUrl} alt={`${brandName} logo`} className="size-10 shrink-0 object-contain" /> : null}
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold uppercase tracking-[0.12em]" style={{ color: "var(--brand-primary)" }}>{brandName}</p>
                      <p className="mt-1 text-xs text-muted-foreground">Official certificate record</p>
                    </div>
                  </div>
                  <div className="flex shrink-0 gap-1.5" aria-label="Selected brand colors">
                    <span className="size-3 rounded-full" style={{ backgroundColor: primaryColor ?? "var(--primary)" }} />
                    <span className="size-3 rounded-full" style={{ backgroundColor: secondaryColor ?? "var(--secondary)" }} />
                  </div>
                </div>
                <div className="relative flex flex-1 items-center justify-center bg-background p-3 sm:p-5">
                  <Button
                    type="button"
                    variant="ghost"
                    aria-label={`Enlarge ${brandName} certificate preview`}
                    title="Enlarge certificate preview"
                    onClick={() => setPreviewOpen(true)}
                    className="group relative h-auto w-full cursor-zoom-in p-0 hover:bg-transparent"
                  >
                    <img src={certificate.imageUrl} alt={`${brandName} ready-made certificate`} className="max-h-[68vh] w-full object-contain" />
                    <span className="absolute right-3 top-3 flex size-9 items-center justify-center rounded-full border border-border bg-background/90 text-foreground shadow-sm">
                      <ZoomIn aria-hidden="true" />
                    </span>
                  </Button>
                </div>
                <div className="relative mt-auto flex flex-wrap items-end justify-between gap-4 border-t border-border px-5 py-4 text-xs sm:px-8" style={{ borderColor: "var(--brand-primary)" }}>
                  <div><p className="text-muted-foreground">Certificate ID</p><p className="mt-1 break-all font-mono text-foreground">{certificate.certificate_id}</p></div>
                  <p className="text-right text-muted-foreground">Issued {formatDate(certificate.issue_date)}</p>
                  {footer ? <p className="w-full text-muted-foreground">{footer}</p> : null}
                </div>
              </div>
            ) : (
              <>
                <div className="relative">
                  {certificate.logoUrl ? (
                    <img src={certificate.logoUrl} alt={`${brandName} logo`} className="mb-5 max-h-12 max-w-40 object-contain object-left" />
                  ) : null}
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">{brandName}</p>
                  <h2 className="mt-5 font-serif text-3xl leading-tight sm:text-4xl">{title}</h2>
                  <p className="mt-8 text-xs uppercase tracking-[0.12em] text-muted-foreground">Presented to</p>
                  <p className="mt-2 font-serif text-2xl sm:text-3xl">{recipientName}</p>
                  {courseName ? <p className="mt-3 text-sm text-muted-foreground">{courseName}</p> : null}
                  {description ? <p className="mt-5 max-w-lg text-sm leading-6 text-muted-foreground">{description}</p> : null}
                </div>
                <div className="relative mt-10 flex flex-wrap items-end justify-between gap-6 border-t border-border pt-5">
                  <div className="text-xs text-muted-foreground">
                    <p>Certificate ID</p>
                    <p className="mt-1 font-mono text-foreground">{certificate.certificate_id}</p>
                  </div>
                  <div className="text-right text-xs text-muted-foreground">
                    <p>Issued {formatDate(certificate.issue_date)}</p>
                    {certificate.expiry_date ? <p className="mt-1">Expires {formatDate(certificate.expiry_date)}</p> : null}
                  </div>
                </div>
                {footer ? <p className="relative mt-5 text-xs text-muted-foreground">{footer}</p> : null}
              </>
            )}
          </section>

          <aside className="space-y-6">
            <section className="border-b border-border pb-5">
              <h2 className="text-base font-semibold">Verification status</h2>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                {certificate.verification_status === "verified"
                  ? "The issuer confirms this certificate is active."
                  : certificate.verification_status === "revoked"
                    ? "The issuer has revoked this certificate."
                    : "This certificate has passed its expiry date."}
              </p>
            </section>
            <dl className="grid grid-cols-2 gap-x-5 gap-y-4 text-sm">
              <div><dt className="text-muted-foreground">Issued</dt><dd className="mt-1 font-medium">{formatDate(certificate.issue_date)}</dd></div>
              <div><dt className="text-muted-foreground">Expiry</dt><dd className="mt-1 font-medium">{certificate.expiry_date ? formatDate(certificate.expiry_date) : "No expiry"}</dd></div>
              <div className="col-span-2"><dt className="text-muted-foreground">Record number</dt><dd className="mt-1 break-all font-mono text-sm">{certificate.certificate_id}</dd></div>
            </dl>
            <div className="flex flex-wrap gap-2 border-t border-border pt-5">
              {certificate.pdfDownloadUrl ? (
                <Button asChild><a href={certificate.pdfDownloadUrl}><Download aria-hidden="true" /> Download PDF</a></Button>
              ) : null}
              {certificate.imageDownloadUrl ? (
                <Button asChild variant="outline"><a href={certificate.imageDownloadUrl}><Download aria-hidden="true" /> Download JPG</a></Button>
              ) : null}
              <Button type="button" variant="outline" onClick={() => void copyLink()}>
                <Copy aria-hidden="true" /> {copied ? "Copied" : "Copy verification link"}
              </Button>
            </div>
            {certificate.imageUrl && !isReadyMadeCertificate ? (
              <Button
                type="button"
                variant="ghost"
                aria-label={`Enlarge ${brandName} certificate preview`}
                title="Enlarge certificate preview"
                onClick={() => setPreviewOpen(true)}
                className="group relative h-auto w-full cursor-zoom-in p-0 hover:bg-transparent"
              >
                <img src={certificate.imageUrl} alt={`${brandName} certificate preview`} className="w-full rounded-sm border border-border" />
                <span className="absolute right-3 top-3 flex size-9 items-center justify-center rounded-full border border-border bg-background/90 text-foreground shadow-sm">
                  <ZoomIn aria-hidden="true" />
                </span>
              </Button>
            ) : null}
          </aside>
        </div>
        <div className="flex items-center gap-2 border-t border-border pt-4 text-xs text-muted-foreground">
          <CalendarDays className="size-4" aria-hidden="true" /> Status shown reflects the issuer’s latest record.
        </div>
      </div>
      {certificate.imageUrl ? (
        <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
          <DialogContent className="fixed inset-3 left-1/2 top-1/2 flex h-[calc(100dvh-1.5rem)] w-[calc(100vw-1.5rem)] max-w-none -translate-x-1/2 -translate-y-1/2 flex-col gap-4 overflow-hidden border-border bg-background p-4 sm:h-[calc(100dvh-3rem)] sm:w-[calc(100vw-3rem)] sm:p-6">
            <DialogHeader className="pr-10">
              <DialogTitle className="flex items-center gap-3">
                {certificate.logoUrl ? <img src={certificate.logoUrl} alt="" className="size-10 shrink-0 rounded-sm border border-border bg-background p-1 object-contain" /> : null}
                <span className="truncate">{brandName}</span>
              </DialogTitle>
              <DialogDescription>Certificate ID {certificate.certificate_id}</DialogDescription>
            </DialogHeader>
            <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto rounded-sm bg-muted p-2 sm:p-5">
              <img src={certificate.imageUrl} alt={`${brandName} certificate, ID ${certificate.certificate_id}`} className="max-h-full max-w-full object-contain" />
            </div>
          </DialogContent>
        </Dialog>
      ) : null}
    </PublicShell>
  );
}

function PublicShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5 sm:px-8">
          <Link to="/" className="flex items-center gap-3 font-semibold">
            <span className="flex size-9 items-center justify-center rounded-md bg-primary text-primary-foreground"><ShieldCheck className="size-5" /></span>
            CertiVerify
          </Link>
        </div>
      </header>
      <main className="page-enter px-5 sm:px-8">{children}</main>
    </div>
  );
}

function getDisplayString(value: Json, key: string) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const entry = value[key];
  return typeof entry === "string" ? entry : null;
}

function formatDate(value: string) {
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(date);
}