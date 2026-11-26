import { useEffect, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ArrowRight, Award, Camera, FileCheck2, Fingerprint, ShieldCheck } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Verify a certificate | CertiVerify" },
      { name: "description", content: "Look up a professional certificate by its unique ID or scan its QR code." },
      { property: "og:title", content: "Verify a certificate | CertiVerify" },
      { property: "og:description", content: "Check certificate details and current verification status." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Index,
});

function Index() {
  const navigate = useNavigate();
  const [certificateId, setCertificateId] = useState("");
  const [scanOpen, setScanOpen] = useState(false);
  const [scanMessage, setScanMessage] = useState("");

  useEffect(() => {
    if (!scanOpen) return;
    let scanner: import("html5-qrcode").Html5Qrcode | null = null;
    let cancelled = false;

    void import("html5-qrcode")
      .then(async ({ Html5Qrcode }) => {
        if (cancelled) return;
        scanner = new Html5Qrcode("certificate-qr-reader");
        await scanner.start(
          { facingMode: "environment" },
          { fps: 10, qrbox: { width: 220, height: 220 } },
          (decodedText) => {
            const scannedId = extractCertificateId(decodedText);
            if (!scannedId) {
              setScanMessage("This QR code does not contain a certificate link or ID.");
              return;
            }
            const activeScanner = scanner;
            if (activeScanner) void activeScanner.stop().catch(() => undefined);
            setScanOpen(false);
            void navigate({ to: "/verify/$certificateId", params: { certificateId: scannedId } });
          },
          () => undefined,
        );
      })
      .catch(() => {
        setScanMessage("Camera access is unavailable. Enter the certificate ID instead.");
      });

    return () => {
      cancelled = true;
      const activeScanner = scanner;
      if (activeScanner) {
        void activeScanner.stop().catch(() => undefined).finally(() => activeScanner.clear());
      }
    };
  }, [navigate, scanOpen]);

  const submitLookup = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const value = certificateId.trim();
    if (!value) return;
    void navigate({ to: "/verify/$certificateId", params: { certificateId: value } });
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border bg-background">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5 sm:px-8">
          <Link to="/" className="flex items-center gap-3 text-foreground" aria-label="CertiVerify home">
            <span className="flex size-9 items-center justify-center rounded-md bg-primary text-primary-foreground">
              <ShieldCheck className="size-5" aria-hidden="true" />
            </span>
            <span className="text-base font-semibold">CertiVerify</span>
          </Link>
          <Button asChild variant="ghost" size="sm">
            <Link to="/auth">Administrator access <ArrowRight aria-hidden="true" /></Link>
          </Button>
        </div>
      </header>

      <main className="page-enter mx-auto grid min-h-[calc(100vh-9rem)] max-w-6xl items-center gap-12 px-5 py-14 sm:px-8 lg:grid-cols-[1.1fr_0.9fr] lg:gap-20 lg:py-20">
        <section className="max-w-2xl">
          <p className="mb-5 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.12em] text-primary">
            <Fingerprint className="size-4" aria-hidden="true" /> Public record lookup
          </p>
          <h1 className="max-w-xl font-serif text-4xl leading-tight text-foreground sm:text-5xl">
            Verify a certificate
          </h1>
          <p className="mt-4 max-w-lg text-base leading-7 text-muted-foreground">
            Confirm a professional credential using the Certificate ID printed on the document.
          </p>

          <form onSubmit={submitLookup} className="mt-9 max-w-xl">
            <label htmlFor="certificate-id" className="mb-2 block text-sm font-medium text-foreground">
              Certificate ID
            </label>
            <div className="flex flex-col gap-3 sm:flex-row">
              <Input
                id="certificate-id"
                value={certificateId}
                onChange={(event) => setCertificateId(event.target.value)}
                placeholder="CERT-ORG-2026-…"
                autoComplete="off"
                className="h-12 min-w-0 flex-1 font-mono text-sm"
              />
              <Button type="submit" size="lg" className="h-12 shrink-0 px-5">
                <FileCheck2 aria-hidden="true" /> Verify record
              </Button>
            </div>
          </form>

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Button type="button" variant="outline" onClick={() => { setScanMessage(""); setScanOpen(true); }}>
              <Camera aria-hidden="true" /> Scan QR code
            </Button>
            <span className="text-sm text-muted-foreground">No account required</span>
          </div>

          <div className="mt-12 flex flex-wrap gap-x-8 gap-y-3 border-t border-border pt-5 text-sm text-muted-foreground">
            <span className="inline-flex items-center gap-2"><ShieldCheck className="size-4 text-primary" /> Current verification status</span>
            <span className="inline-flex items-center gap-2"><Award className="size-4 text-primary" /> Issuer branding and details</span>
          </div>
        </section>

        <aside className="hidden lg:block" aria-label="Certificate document preview">
          <div className="certificate-sheet mx-auto aspect-[1.42] w-full max-w-[440px] p-10 text-center">
            <div className="relative flex h-full flex-col items-center justify-center">
              <div className="mb-5 flex size-11 items-center justify-center rounded-full border border-primary/30 text-primary">
                <Award className="size-5" aria-hidden="true" />
              </div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-primary">Professional record</p>
              <p className="mt-3 font-serif text-3xl text-foreground">Certificate</p>
              <div className="mt-6 h-px w-2/3 bg-border" />
              <div className="mt-6 h-2 w-1/2 rounded-full bg-muted" />
              <div className="mt-3 h-2 w-2/3 rounded-full bg-muted" />
              <div className="mt-7 flex w-full items-end justify-between px-4">
                <div className="w-1/3">
                  <div className="h-px bg-primary/40" />
                  <p className="mt-2 text-[9px] uppercase tracking-[0.08em] text-muted-foreground">Issuer</p>
                </div>
                <div className="flex size-14 items-center justify-center border border-border bg-background text-muted-foreground">
                  <Fingerprint className="size-7" aria-hidden="true" />
                </div>
                <div className="w-1/3">
                  <div className="h-px bg-primary/40" />
                  <p className="mt-2 text-[9px] uppercase tracking-[0.08em] text-muted-foreground">Record ID</p>
                </div>
              </div>
            </div>
          </div>
          <p className="mx-auto mt-5 max-w-[440px] text-center text-xs text-muted-foreground">
            Certificate details are shown only when the issuer has made them public.
          </p>
        </aside>
      </main>

      <footer className="border-t border-border">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-5 py-5 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <span>CertiVerify · Public certificate records</span>
          <span>Only approved certificate details are displayed.</span>
        </div>
      </footer>

      <Dialog open={scanOpen} onOpenChange={setScanOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Scan a certificate QR code</DialogTitle>
            <DialogDescription>Allow camera access to open its verification record.</DialogDescription>
          </DialogHeader>
          <div id="certificate-qr-reader" className="scan-surface min-h-64 w-full" />
          {scanMessage ? <p className="text-sm text-destructive" role="status">{scanMessage}</p> : null}
          <Button type="button" variant="outline" onClick={() => setScanOpen(false)}>Close scanner</Button>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function extractCertificateId(value: string) {
  try {
    const scannedUrl = new URL(value, window.location.origin);
    const match = scannedUrl.pathname.match(/\/verify\/([^/]+)\/?$/);
    if (match?.[1]) return decodeURIComponent(match[1]);
  } catch {
    return value.trim() || null;
  }
  return value.trim() || null;
}