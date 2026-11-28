import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  Award,
  BadgeCheck,
  Building2,
  Check,
  ChevronRight,
  CircleAlert,
  ClipboardList,
  Download,
  FilePlus2,
  FileText,
  LayoutDashboard,
  LogOut,
  Plus,
  Search,
  ShieldCheck,
  Stamp,
  Upload,
  X,
} from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import type { Database, Json } from "@/integrations/supabase/types";

type Brand = Database["public"]["Tables"]["brands"]["Row"];
type Template = Database["public"]["Tables"]["certificate_templates"]["Row"];
type Certificate = Database["public"]["Tables"]["certificates"]["Row"];
type ActivityLog = Database["public"]["Tables"]["certificate_activity_logs"]["Row"];
type Panel = "overview" | "brands" | "templates" | "generate" | "certificates" | "activity" | "settings";

const panels: { id: Panel; label: string; icon: typeof LayoutDashboard }[] = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "brands", label: "Brand management", icon: Building2 },
  { id: "templates", label: "Certificate templates", icon: FileText },
  { id: "generate", label: "Generate certificates", icon: FilePlus2 },
  { id: "certificates", label: "All certificates", icon: Stamp },
  { id: "activity", label: "Verification activity", icon: Activity },
  { id: "settings", label: "Settings", icon: ClipboardList },
];

type BrandDraft = {
  name: string;
  slug: string;
  description: string;
  primaryColor: string;
  secondaryColor: string;
  websiteUrl: string;
  contactInformation: string;
  certificateFooter: string;
  logoFile: File | null;
};

const blankBrand: BrandDraft = {
  name: "",
  slug: "",
  description: "",
  primaryColor: "#176b66",
  secondaryColor: "#b24f42",
  websiteUrl: "",
  contactInformation: "",
  certificateFooter: "",
  logoFile: null,
};

type IssueDraft = {
  brandId: string;
  templateId: string;
  recipientName: string;
  title: string;
  courseName: string;
  description: string;
  issueDate: string;
  expiryDate: string;
};

const initialIssue = (): IssueDraft => ({
  brandId: "",
  templateId: "",
  recipientName: "",
  title: "Certificate of Completion",
  courseName: "",
  description: "",
  issueDate: new Date().toISOString().slice(0, 10),
  expiryDate: "",
});

export function CertificateAdmin({ userId, userEmail }: { userId: string; userEmail: string }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [panel, setPanel] = useState<Panel>("overview");
  const [brands, setBrands] = useState<Brand[]>([]);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [certificates, setCertificates] = useState<Certificate[]>([]);
  const [activity, setActivity] = useState<ActivityLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [brandDraft, setBrandDraft] = useState<BrandDraft>(blankBrand);
  const [editingBrandId, setEditingBrandId] = useState<string | null>(null);
  const [brandSaving, setBrandSaving] = useState(false);
  const [templateName, setTemplateName] = useState("");
  const [templateBrandId, setTemplateBrandId] = useState("");
  const [templateFile, setTemplateFile] = useState<File | null>(null);
  const [templateSaving, setTemplateSaving] = useState(false);
  const [issueDraft, setIssueDraft] = useState<IssueDraft>(initialIssue);
  const [issuing, setIssuing] = useState(false);
  const [generatedId, setGeneratedId] = useState<string | null>(null);
  const [readyUploading, setReadyUploading] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    const [brandResult, templateResult, certificateResult, activityResult] = await Promise.all([
      supabase.from("brands").select("*").order("created_at", { ascending: false }),
      supabase.from("certificate_templates").select("*").order("created_at", { ascending: false }),
      supabase.from("certificates").select("*").order("created_at", { ascending: false }),
      supabase.from("certificate_activity_logs").select("*").order("created_at", { ascending: false }).limit(100),
    ]);
    if (brandResult.error || templateResult.error || certificateResult.error || activityResult.error) {
      toast.error("Some records could not be loaded. Refresh and try again.");
    }
    setBrands(brandResult.data ?? []);
    setTemplates(templateResult.data ?? []);
    setCertificates(certificateResult.data ?? []);
    setActivity(activityResult.data ?? []);
    setLoading(false);
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const visibleCertificates = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return certificates;
    return certificates.filter((certificate) =>
      certificate.certificate_id.toLowerCase().includes(query) || certificate.recipient_name.toLowerCase().includes(query),
    );
  }, [certificates, search]);

  const handleSignOut = async () => {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    void navigate({ to: "/auth", replace: true });
  };

  const editBrand = (brand: Brand) => {
    setEditingBrandId(brand.id);
    setBrandDraft({
      name: brand.name,
      slug: brand.slug,
      description: brand.description ?? "",
      primaryColor: brand.primary_color,
      secondaryColor: brand.secondary_color,
      websiteUrl: brand.website_url ?? "",
      contactInformation: brand.contact_information ?? "",
      certificateFooter: brand.certificate_footer ?? "",
      logoFile: null,
    });
    setPanel("brands");
  };

  const saveBrand = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!brandDraft.name.trim()) return;
    setBrandSaving(true);
    const slug = slugify(brandDraft.slug || brandDraft.name);
    const current = brands.find((brand) => brand.id === editingBrandId);
    let logoPath = current?.logo_path ?? null;
    if (brandDraft.logoFile) {
      const extension = brandDraft.logoFile.name.split(".").at(-1)?.toLowerCase() ?? "png";
      logoPath = `brands/${slug}/${crypto.randomUUID()}.${extension}`;
      const { error: uploadError } = await supabase.storage
        .from("certificate-public-files")
        .upload(logoPath, brandDraft.logoFile, { contentType: brandDraft.logoFile.type, upsert: false });
      if (uploadError) {
        setBrandSaving(false);
        toast.error("The brand logo could not be uploaded.");
        return;
      }
    }

    const payload = {
      name: brandDraft.name.trim(),
      slug,
      logo_path: logoPath,
      description: brandDraft.description.trim() || null,
      primary_color: brandDraft.primaryColor,
      secondary_color: brandDraft.secondaryColor,
      website_url: brandDraft.websiteUrl.trim() || null,
      contact_information: brandDraft.contactInformation.trim() || null,
      certificate_footer: brandDraft.certificateFooter.trim() || null,
    };
    const result = editingBrandId
      ? await supabase.from("brands").update({ ...payload, updated_at: new Date().toISOString() }).eq("id", editingBrandId)
      : await supabase.from("brands").insert(payload);
    setBrandSaving(false);
    if (result.error) {
      toast.error(result.error.code === "23505" ? "That brand URL name is already in use." : "The brand could not be saved.");
      return;
    }
    setBrandDraft(blankBrand);
    setEditingBrandId(null);
    toast.success(editingBrandId ? "Brand updated." : "Brand added.");
    await refresh();
  };

  const toggleBrand = async (brand: Brand) => {
    const { error } = await supabase.from("brands").update({ is_active: !brand.is_active, updated_at: new Date().toISOString() }).eq("id", brand.id);
    if (error) {
      toast.error("The brand status could not be changed.");
      return;
    }
    await refresh();
  };

  const saveTemplate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const brand = brands.find((item) => item.id === templateBrandId);
    if (!brand || !templateName.trim()) return;
    setTemplateSaving(true);
    let backgroundPath: string | null = null;
    if (templateFile) {
      const extension = templateFile.name.split(".").at(-1)?.toLowerCase() ?? "png";
      backgroundPath = `${brand.slug}/${crypto.randomUUID()}.${extension}`;
      const { error: uploadError } = await supabase.storage
        .from("certificate-admin-assets")
        .upload(backgroundPath, templateFile, { contentType: templateFile.type, upsert: false });
      if (uploadError) {
        setTemplateSaving(false);
        toast.error("The template file could not be uploaded.");
        return;
      }
    }
    const { error } = await supabase.from("certificate_templates").insert({
      brand_id: brand.id,
      template_name: templateName.trim(),
      background_file_path: backgroundPath,
      template_configuration: {} as Json,
      page_width: 1123,
      page_height: 794,
      created_by: userId,
    });
    setTemplateSaving(false);
    if (error) {
      toast.error("The template could not be saved.");
      return;
    }
    setTemplateName("");
    setTemplateFile(null);
    toast.success("Template saved for reuse.");
    await refresh();
  };

  const issueOne = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const brand = brands.find((item) => item.id === issueDraft.brandId);
    const template = templates.find((item) => item.id === issueDraft.templateId) ?? null;
    if (!brand || !issueDraft.recipientName.trim() || !issueDraft.title.trim()) {
      toast.error("Choose a brand and enter the recipient and certificate title.");
      return;
    }
    setIssuing(true);
    setGeneratedId(null);
    try {
      const { issueCertificate } = await import("@/lib/certificate-issuance");
      const result = await issueCertificate({
        brand,
        template,
        recipientName: issueDraft.recipientName,
        certificateTitle: issueDraft.title,
        courseName: issueDraft.courseName,
        description: issueDraft.description,
        issueDate: issueDraft.issueDate,
        expiryDate: issueDraft.expiryDate,
        userId,
      });
      setGeneratedId(result.certificate.certificate_id);
      setIssueDraft(initialIssue());
      toast.success("Certificate generated and recorded.");
      await refresh();
    } catch {
      toast.error("Certificate generation failed. No record was issued.");
    } finally {
      setIssuing(false);
    }
  };

  const uploadReadyCertificate = async (brandId: string, idValue: string, file: File) => {
    const brand = brands.find((item) => item.id === brandId);
    if (!brand) {
      toast.error("Choose a brand before uploading the certificate.");
      return false;
    }

    setReadyUploading(true);
    const uploadedPaths: string[] = [];
    const cleanupFiles = async () => {
      if (uploadedPaths.length) {
        await supabase.storage.from("certificate-public-files").remove(uploadedPaths).catch(() => undefined);
      }
    };

    try {
      const { convertReadyCertificate, getReadyCertificateFileError, normalizeReadyCertificateId } = await import("@/lib/ready-certificate");
      const fileError = getReadyCertificateFileError(file);
      const certificateId = normalizeReadyCertificateId(idValue);
      if (fileError) {
        toast.error(fileError);
        return false;
      }
      if (!certificateId || certificateId.length > 128) {
        toast.error("Enter a Certificate ID of 1 to 128 characters.");
        return false;
      }

      const { pdfBytes, jpegBytes } = await convertReadyCertificate(file);
      const fileKey = crypto.randomUUID();
      const pdfPath = `ready/${fileKey}.pdf`;
      const imagePath = `ready/${fileKey}.jpg`;
      const storage = supabase.storage.from("certificate-public-files");

      const { error: pdfUploadError } = await storage.upload(pdfPath, pdfBytes, {
        contentType: "application/pdf",
        cacheControl: "3600",
        upsert: false,
      });
      if (pdfUploadError) throw new Error("The certificate PDF could not be stored.");
      uploadedPaths.push(pdfPath);

      const { error: imageUploadError } = await storage.upload(imagePath, jpegBytes, {
        contentType: "image/jpeg",
        cacheControl: "3600",
        upsert: false,
      });
      if (imageUploadError) throw new Error("The JPG preview could not be stored.");
      uploadedPaths.push(imagePath);

      const title = file.name.replace(/\.[^.]+$/, "").trim() || "Certificate";
      const publicDisplayData: Json = {
        certificateSource: "ready-made",
        brandName: brand.name,
        brandSlug: brand.slug,
        brandLogoPath: brand.logo_path,
        primaryColor: brand.primary_color,
        secondaryColor: brand.secondary_color,
        certificateFooter: brand.certificate_footer,
        recipientName: "Ready-made certificate",
        certificateTitle: title,
        courseName: "",
        description: "",
        issueDate: new Date().toISOString().slice(0, 10),
        expiryDate: null,
      };
      const { data: certificate, error: insertError } = await supabase
        .from("certificates")
        .insert({
          certificate_id: certificateId,
          brand_id: brand.id,
          recipient_name: "Ready-made certificate",
          certificate_title: title,
          pdf_path: pdfPath,
          image_path: imagePath,
          public_display_data: publicDisplayData,
          created_by: userId,
        })
        .select("*")
        .single();

      if (insertError || !certificate) {
        await cleanupFiles();
        uploadedPaths.length = 0;
        toast.error(insertError?.code === "23505" ? "That Certificate ID already exists. Choose another ID." : "The certificate record could not be saved.");
        return false;
      }

      const { error: activityError } = await supabase.from("certificate_activity_logs").insert({
        certificate_uuid: certificate.id,
        action: "uploaded",
        performed_by: userId,
        details: { source: "ready_made_upload" },
      });
      if (activityError) toast.error("The certificate was uploaded, but its activity record could not be saved.");
      else toast.success("Certificate uploaded and available for public verification.");
      await refresh();
      return true;
    } catch {
      await cleanupFiles();
      toast.error("The certificate could not be uploaded. Check the file and try again.");
      return false;
    } finally {
      setReadyUploading(false);
    }
  };

  const changeCertificateStatus = async (certificate: Certificate) => {
    const isRevoked = certificate.verification_status === "revoked";
    const update = isRevoked
      ? { verification_status: "active", revoked_at: null, revoked_by: null, revocation_reason: null, updated_at: new Date().toISOString() }
      : { verification_status: "revoked", revoked_at: new Date().toISOString(), revoked_by: userId, revocation_reason: "Revoked by administrator", updated_at: new Date().toISOString() };
    const { error } = await supabase.from("certificates").update(update).eq("id", certificate.id);
    if (error) {
      toast.error("The certificate status could not be changed.");
      return;
    }
    const { error: activityError } = await supabase.from("certificate_activity_logs").insert({
      certificate_uuid: certificate.id,
      action: isRevoked ? "reactivated" : "revoked",
      performed_by: userId,
      details: { certificateId: certificate.certificate_id } as Json,
    });
    if (activityError) toast.error("Status changed, but its activity record could not be saved.");
    else toast.success(isRevoked ? "Certificate reactivated." : "Certificate revoked.");
    await refresh();
  };

  const downloadCertificate = async (certificate: Certificate) => {
    if (!certificate.pdf_path) {
      toast.error("No PDF is available for this certificate.");
      return;
    }
    const { data, error } = await supabase.storage.from("certificate-public-files").createSignedUrl(certificate.pdf_path, 3600);
    if (error || !data?.signedUrl) {
      toast.error("The certificate PDF could not be opened.");
      return;
    }
    window.open(data.signedUrl, "_blank", "noopener,noreferrer");
  };

  const activeCount = certificates.filter((certificate) => certificate.verification_status === "active" && !isExpired(certificate.expiry_date)).length;
  const revokedCount = certificates.filter((certificate) => certificate.verification_status === "revoked").length;
  const expiredCount = certificates.filter((certificate) => certificate.verification_status === "active" && isExpired(certificate.expiry_date)).length;
  const pageTitle = panels.find((item) => item.id === panel)?.label ?? "Overview";

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="border-b border-border bg-card">
        <header className="mx-auto flex min-h-16 max-w-[1440px] items-center justify-between gap-4 px-4 sm:px-7">
          <Link to="/" className="flex items-center gap-3 font-semibold">
            <span className="flex size-9 items-center justify-center rounded-md bg-primary text-primary-foreground"><ShieldCheck className="size-5" /></span>
            <span>CertiVerify <span className="font-normal text-muted-foreground">/ Management</span></span>
          </Link>
          <div className="flex items-center gap-3">
            <span className="hidden max-w-52 truncate text-sm text-muted-foreground sm:block">{userEmail}</span>
            <Button type="button" variant="outline" size="sm" onClick={() => void handleSignOut()}><LogOut aria-hidden="true" /> Sign out</Button>
          </div>
        </header>
      </div>

      <div className="mx-auto grid max-w-[1440px] gap-0 lg:grid-cols-[238px_minmax(0,1fr)]">
        <aside className="border-b border-border bg-muted/40 p-3 lg:min-h-[calc(100vh-4rem)] lg:border-b-0 lg:border-r lg:p-5">
          <nav aria-label="Administrator sections" className="flex gap-1 overflow-x-auto lg:flex-col">
            {panels.map(({ id, label, icon: Icon }) => (
              <Button key={id} type="button" variant={panel === id ? "secondary" : "ghost"} className="shrink-0 justify-start lg:w-full" onClick={() => setPanel(id)}>
                <Icon aria-hidden="true" /> <span>{label}</span>
              </Button>
            ))}
          </nav>
          <div className="mt-7 hidden border-t border-border pt-5 lg:block">
            <p className="text-xs font-medium text-muted-foreground">PUBLIC VERIFICATION</p>
            <Button asChild variant="link" className="mt-2 h-auto px-0 text-sm"><Link to="/">Open public lookup <ChevronRight aria-hidden="true" /></Link></Button>
          </div>
        </aside>

        <main className="min-w-0 px-4 py-7 sm:px-7 lg:px-10 lg:py-9">
          <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
            <div><p className="text-xs font-semibold uppercase tracking-[0.1em] text-primary">Certificate administration</p><h1 className="mt-2 font-serif text-3xl">{pageTitle}</h1></div>
            <Button type="button" variant="outline" size="sm" onClick={() => void refresh()}><Activity aria-hidden="true" /> Refresh records</Button>
          </div>

          {loading ? <div className="py-16 text-center text-sm text-muted-foreground">Loading records…</div> : null}
          {!loading && panel === "overview" ? (
            <Overview brands={brands} templates={templates} certificates={certificates} activity={activity} active={activeCount} revoked={revokedCount} expired={expiredCount} uploading={readyUploading} onUpload={uploadReadyCertificate} />
          ) : null}
          {!loading && panel === "brands" ? (
            <BrandManagement brands={brands} draft={brandDraft} setDraft={setBrandDraft} editingId={editingBrandId} saving={brandSaving} onSave={(event) => void saveBrand(event)} onEdit={editBrand} onToggle={(brand) => void toggleBrand(brand)} onCancel={() => { setBrandDraft(blankBrand); setEditingBrandId(null); }} />
          ) : null}
          {!loading && panel === "templates" ? (
            <TemplateManagement brands={brands} templates={templates} name={templateName} setName={setTemplateName} brandId={templateBrandId} setBrandId={setTemplateBrandId} file={templateFile} setFile={setTemplateFile} saving={templateSaving} onSave={(event) => void saveTemplate(event)} />
          ) : null}
          {!loading && panel === "generate" ? (
            <GenerateCertificate brands={brands} templates={templates} draft={issueDraft} setDraft={setIssueDraft} issuing={issuing} generatedId={generatedId} onSubmit={(event) => void issueOne(event)} />
          ) : null}
          {!loading && panel === "certificates" ? (
            <CertificateList certificates={visibleCertificates} brands={brands} search={search} setSearch={setSearch} onStatus={(certificate) => void changeCertificateStatus(certificate)} onDownload={(certificate) => void downloadCertificate(certificate)} />
          ) : null}
          {!loading && panel === "activity" ? <ActivityList records={activity} certificates={certificates} /> : null}
          {!loading && panel === "settings" ? <SettingsInfo userEmail={userEmail} /> : null}
        </main>
      </div>
    </div>
  );
}

function Overview({ brands, templates, certificates, activity, active, revoked, expired, uploading, onUpload }: {
  brands: Brand[]; templates: Template[]; certificates: Certificate[]; activity: ActivityLog[]; active: number; revoked: number; expired: number;
  uploading: boolean; onUpload: (brandId: string, certificateId: string, file: File) => Promise<boolean>;
}) {
  const metrics = [
    { label: "Certificates issued", value: certificates.length, icon: Award },
    { label: "Active", value: active, icon: BadgeCheck },
    { label: "Revoked", value: revoked, icon: CircleAlert },
    { label: "Expired", value: expired, icon: X },
    { label: "Brands", value: brands.length, icon: Building2 },
    { label: "Templates", value: templates.length, icon: FileText },
  ];
  const recent = certificates.slice(0, 6);
  return (
    <div className="space-y-8">
      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {metrics.map(({ label, value, icon: Icon }) => (
          <div key={label} className="border border-border bg-card p-5">
            <div className="flex items-center justify-between text-muted-foreground"><span className="text-sm">{label}</span><Icon className="size-4" aria-hidden="true" /></div>
            <p className="mt-3 text-3xl font-semibold tabular-nums">{value}</p>
          </div>
        ))}
      </section>
      <ReadyCertificateUpload brands={brands} uploading={uploading} onUpload={onUpload} />
      <section>
        <div className="flex items-center justify-between border-b border-border pb-3"><h2 className="font-semibold">Recent certificates</h2><span className="text-xs text-muted-foreground">Latest issued</span></div>
        {recent.length ? <div className="divide-y divide-border">{recent.map((certificate) => <CertificateRow key={certificate.id} certificate={certificate} brands={brands} />)}</div> : <EmptyState title="No certificates issued" text="Issued certificates will appear here." />}
        {activity.length ? <p className="mt-4 text-xs text-muted-foreground">{activity.length} recent activity records available.</p> : null}
      </section>
    </div>
  );
}

function ReadyCertificateUpload({ brands, uploading, onUpload }: {
  brands: Brand[]; uploading: boolean; onUpload: (brandId: string, certificateId: string, file: File) => Promise<boolean>;
}) {
  const [brandId, setBrandId] = useState("");
  const [certificateId, setCertificateId] = useState("");
  const [file, setFile] = useState<File | null>(null);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!file) return;
    const uploaded = await onUpload(brandId, certificateId, file);
    if (uploaded) {
      setBrandId("");
      setCertificateId("");
      setFile(null);
      event.currentTarget.reset();
    }
  };

  return (
    <section className="space-y-4 border-t-2 border-primary pt-5">
      <div>
        <h2 className="font-semibold">Upload a ready-made certificate</h2>
        <p className="mt-1 text-sm text-muted-foreground">Add a finished PDF or image to public verification.</p>
      </div>
      <form onSubmit={(event) => void submit(event)} className="grid gap-4 lg:grid-cols-[minmax(160px,0.8fr)_minmax(180px,0.9fr)_minmax(220px,1.2fr)_auto] lg:items-end">
        <Field label="Brand">
          <Select value={brandId} onValueChange={setBrandId} required>
            <SelectTrigger><SelectValue placeholder="Select a brand" /></SelectTrigger>
            <SelectContent>{brands.filter((brand) => brand.is_active).map((brand) => <SelectItem key={brand.id} value={brand.id}>{brand.name}</SelectItem>)}</SelectContent>
          </Select>
        </Field>
        <Field label="Certificate ID">
          <Input value={certificateId} onChange={(event) => setCertificateId(event.target.value)} placeholder="CERT-ORG-2026-001" maxLength={128} required />
        </Field>
        <Field label="Certificate file (PDF, JPG, PNG)">
          <Input type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" onChange={(event) => setFile(event.target.files?.[0] ?? null)} required />
        </Field>
        <Button type="submit" disabled={uploading || !brands.some((brand) => brand.is_active)}>
          <Upload aria-hidden="true" /> {uploading ? "Uploading…" : "Upload certificate"}
        </Button>
      </form>
    </section>
  );
}

function BrandManagement({ brands, draft, setDraft, editingId, saving, onSave, onEdit, onToggle, onCancel }: {
  brands: Brand[]; draft: BrandDraft; setDraft: (value: BrandDraft | ((current: BrandDraft) => BrandDraft)) => void; editingId: string | null; saving: boolean;
  onSave: (event: FormEvent<HTMLFormElement>) => void; onEdit: (brand: Brand) => void; onToggle: (brand: Brand) => void; onCancel: () => void;
}) {
  return (
    <div className="grid gap-10 xl:grid-cols-[minmax(0,1fr)_minmax(320px,0.85fr)]">
      <section>
        <h2 className="mb-4 text-sm font-semibold">Registered brands <span className="ml-2 text-muted-foreground">{brands.length}</span></h2>
        {brands.length ? <div className="divide-y divide-border border-y border-border">{brands.map((brand) => (
          <div key={brand.id} className="flex flex-wrap items-center justify-between gap-4 py-4">
            <div className="flex min-w-0 items-center gap-3">
              <span className="grid size-10 shrink-0 grid-cols-2 overflow-hidden rounded-sm border border-border"><span style={{ backgroundColor: brand.primary_color }} /><span style={{ backgroundColor: brand.secondary_color }} /></span>
              <div className="min-w-0"><p className="truncate font-medium">{brand.name}</p><p className="truncate text-xs text-muted-foreground">/{brand.slug} · {brand.is_active ? "Active" : "Inactive"}</p></div>
            </div>
            <div className="flex gap-2"><Button type="button" variant="outline" size="sm" onClick={() => onEdit(brand)}>Edit</Button><Button type="button" variant="ghost" size="sm" onClick={() => onToggle(brand)}>{brand.is_active ? "Deactivate" : "Activate"}</Button></div>
          </div>
        ))}</div> : <EmptyState title="No brands yet" text="Add an organization to begin issuing branded certificates." />}
      </section>
      <form onSubmit={onSave} className="space-y-4 border-t-2 border-primary pt-5">
        <div className="flex items-center justify-between gap-2"><h2 className="font-semibold">{editingId ? "Edit brand" : "Add a brand"}</h2>{editingId ? <Button type="button" variant="ghost" size="sm" onClick={onCancel}>Cancel</Button> : null}</div>
        <Field label="Brand name"><Input value={draft.name} onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value, slug: current.slug || slugify(event.target.value) }))} required /></Field>
        <Field label="URL name"><Input value={draft.slug} onChange={(event) => setDraft((current) => ({ ...current, slug: slugify(event.target.value) }))} required /></Field>
        <Field label="Description"><Textarea value={draft.description} onChange={(event) => setDraft((current) => ({ ...current, description: event.target.value }))} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Primary color"><Input type="color" value={draft.primaryColor} onChange={(event) => setDraft((current) => ({ ...current, primaryColor: event.target.value }))} className="h-10 p-1" /></Field>
          <Field label="Secondary color"><Input type="color" value={draft.secondaryColor} onChange={(event) => setDraft((current) => ({ ...current, secondaryColor: event.target.value }))} className="h-10 p-1" /></Field>
        </div>
        <Field label="Website (optional)"><Input type="url" value={draft.websiteUrl} onChange={(event) => setDraft((current) => ({ ...current, websiteUrl: event.target.value }))} /></Field>
        <Field label="Contact information (optional)"><Input value={draft.contactInformation} onChange={(event) => setDraft((current) => ({ ...current, contactInformation: event.target.value }))} /></Field>
        <Field label="Certificate footer (optional)"><Input value={draft.certificateFooter} onChange={(event) => setDraft((current) => ({ ...current, certificateFooter: event.target.value }))} /></Field>
        <Field label="Logo image (PNG or JPG)"><Input type="file" accept="image/png,image/jpeg" onChange={(event) => setDraft((current) => ({ ...current, logoFile: event.target.files?.[0] ?? null }))} /></Field>
        <Button type="submit" disabled={saving}>{saving ? "Saving…" : editingId ? "Save changes" : "Add brand"}</Button>
      </form>
    </div>
  );
}

function TemplateManagement({ brands, templates, name, setName, brandId, setBrandId, file, setFile, saving, onSave }: {
  brands: Brand[]; templates: Template[]; name: string; setName: (value: string) => void; brandId: string; setBrandId: (value: string) => void;
  file: File | null; setFile: (value: File | null) => void; saving: boolean; onSave: (event: FormEvent<HTMLFormElement>) => void;
}) {
  return (
    <div className="grid gap-10 xl:grid-cols-[minmax(0,1fr)_minmax(320px,0.85fr)]">
      <section>
        <h2 className="mb-4 text-sm font-semibold">Saved templates <span className="ml-2 text-muted-foreground">{templates.length}</span></h2>
        {templates.length ? <div className="divide-y divide-border border-y border-border">{templates.map((template) => {
          const brand = brands.find((item) => item.id === template.brand_id);
          return <div key={template.id} className="flex items-center justify-between gap-4 py-4"><div><p className="font-medium">{template.template_name}</p><p className="mt-1 text-xs text-muted-foreground">{brand?.name ?? "Unknown brand"} · {template.background_file_path ? "Background uploaded" : "Clean layout"}</p></div><span className="text-xs text-muted-foreground">{template.is_active ? "Active" : "Inactive"}</span></div>;
        })}</div> : <EmptyState title="No templates yet" text="Upload a reusable background for a brand." />}
      </section>
      <form onSubmit={onSave} className="space-y-4 border-t-2 border-primary pt-5">
        <h2 className="font-semibold">Add a certificate template</h2>
        <Field label="Template name"><Input value={name} onChange={(event) => setName(event.target.value)} required /></Field>
        <Field label="Brand">
          <Select value={brandId} onValueChange={setBrandId}>
            <SelectTrigger><SelectValue placeholder="Select a brand" /></SelectTrigger>
            <SelectContent>{brands.filter((brand) => brand.is_active).map((brand) => <SelectItem key={brand.id} value={brand.id}>{brand.name}</SelectItem>)}</SelectContent>
          </Select>
        </Field>
        <Field label="Background file (PNG, JPG or PDF)"><Input type="file" accept="image/png,image/jpeg,application/pdf" onChange={(event) => setFile(event.target.files?.[0] ?? null)} /></Field>
        <p className="text-xs leading-5 text-muted-foreground">Template files remain private. Certificate IDs and QR codes are added when a certificate is issued.</p>
        <Button type="submit" disabled={saving || !brands.length}><Upload aria-hidden="true" /> {saving ? "Saving…" : "Save template"}</Button>
      </form>
    </div>
  );
}

function GenerateCertificate({ brands, templates, draft, setDraft, issuing, generatedId, onSubmit }: {
  brands: Brand[]; templates: Template[]; draft: IssueDraft; setDraft: (value: IssueDraft | ((current: IssueDraft) => IssueDraft)) => void;
  issuing: boolean; generatedId: string | null; onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const relatedTemplates = templates.filter((template) => template.brand_id === draft.brandId && template.is_active);
  return (
    <div className="grid gap-10 xl:grid-cols-[minmax(0,1fr)_minmax(280px,0.72fr)]">
      <form onSubmit={onSubmit} className="grid gap-5 sm:grid-cols-2">
        <Field label="Brand">
          <Select value={draft.brandId} onValueChange={(value) => setDraft((current) => ({ ...current, brandId: value, templateId: "" }))}>
            <SelectTrigger><SelectValue placeholder="Select a brand" /></SelectTrigger>
            <SelectContent>{brands.filter((brand) => brand.is_active).map((brand) => <SelectItem key={brand.id} value={brand.id}>{brand.name}</SelectItem>)}</SelectContent>
          </Select>
        </Field>
        <Field label="Template">
          <Select value={draft.templateId} onValueChange={(value) => setDraft((current) => ({ ...current, templateId: value }))}>
            <SelectTrigger><SelectValue placeholder="Clean certificate layout" /></SelectTrigger>
            <SelectContent>{relatedTemplates.map((template) => <SelectItem key={template.id} value={template.id}>{template.template_name}</SelectItem>)}</SelectContent>
          </Select>
        </Field>
        <Field label="Recipient full name"><Input value={draft.recipientName} onChange={(event) => setDraft((current) => ({ ...current, recipientName: event.target.value }))} required /></Field>
        <Field label="Certificate title"><Input value={draft.title} onChange={(event) => setDraft((current) => ({ ...current, title: event.target.value }))} required /></Field>
        <Field label="Course or program"><Input value={draft.courseName} onChange={(event) => setDraft((current) => ({ ...current, courseName: event.target.value }))} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Issue date"><Input type="date" value={draft.issueDate} onChange={(event) => setDraft((current) => ({ ...current, issueDate: event.target.value }))} required /></Field>
          <Field label="Expiry date"><Input type="date" value={draft.expiryDate} onChange={(event) => setDraft((current) => ({ ...current, expiryDate: event.target.value }))} /></Field>
        </div>
        <div className="sm:col-span-2"><Field label="Description"><Textarea value={draft.description} onChange={(event) => setDraft((current) => ({ ...current, description: event.target.value }))} /></Field></div>
        <div className="sm:col-span-2"><Button type="submit" disabled={issuing || !brands.length}><Award aria-hidden="true" /> {issuing ? "Generating certificate…" : "Generate certificate"}</Button></div>
      </form>
      <aside className="border-l border-border pl-6">
        <h2 className="font-semibold">Issue summary</h2>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">A unique ID and QR verification code are created with each certificate. Final PDFs are stored separately from private template files.</p>
        {generatedId ? <div className="mt-6 border border-border bg-card p-4"><div className="flex items-center gap-2 text-sm font-semibold text-success-foreground"><Check className="size-4" /> Issued</div><p className="mt-2 break-all font-mono text-xs">{generatedId}</p><Button asChild variant="link" className="mt-2 h-auto px-0"><Link to="/verify/$certificateId" params={{ certificateId: generatedId }}>Open public record <ChevronRight /></Link></Button></div> : null}
        {!brands.length ? <p className="mt-6 text-sm text-warning-foreground">Add a brand before issuing certificates.</p> : null}
      </aside>
    </div>
  );
}

function CertificateList({ certificates, brands, search, setSearch, onStatus, onDownload }: {
  certificates: Certificate[]; brands: Brand[]; search: string; setSearch: (value: string) => void; onStatus: (certificate: Certificate) => void; onDownload: (certificate: Certificate) => void;
}) {
  return (
    <section>
      <div className="relative mb-4 max-w-md"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search by ID or recipient" className="pl-9" /></div>
      {certificates.length ? <div className="divide-y divide-border border-y border-border">{certificates.map((certificate) => {
        const brand = brands.find((item) => item.id === certificate.brand_id);
        const status = recordStatus(certificate);
        return (
          <div key={certificate.id} className="grid gap-3 py-4 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
            <div className="min-w-0"><p className="truncate font-medium">{certificate.recipient_name}</p><div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground"><span className="font-mono">{certificate.certificate_id}</span><span>{brand?.name ?? "Unknown brand"}</span><span>{formatDate(certificate.issue_date)}</span></div></div>
            <div className="flex flex-wrap items-center gap-2"><StatusBadge status={status} /><Button asChild variant="ghost" size="sm"><Link to="/verify/$certificateId" params={{ certificateId: certificate.certificate_id }}>Public view</Link></Button><Button type="button" variant="outline" size="sm" onClick={() => onDownload(certificate)} title="Download certificate"><Download aria-label="Download certificate" /></Button><Button type="button" variant={certificate.verification_status === "revoked" ? "secondary" : "outline"} size="sm" onClick={() => onStatus(certificate)}>{certificate.verification_status === "revoked" ? "Reactivate" : "Revoke"}</Button></div>
          </div>
        );
      })}</div> : <EmptyState title="No matching certificates" text="Try a different ID or recipient name." />}
    </section>
  );
}

function CertificateRow({ certificate, brands }: { certificate: Certificate; brands: Brand[] }) {
  const brand = brands.find((item) => item.id === certificate.brand_id);
  return <div className="grid gap-2 py-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"><div className="min-w-0"><p className="truncate font-medium">{certificate.recipient_name}</p><p className="mt-1 truncate text-xs text-muted-foreground">{brand?.name ?? "Unknown brand"} · {certificate.certificate_id}</p></div><div className="flex items-center gap-3"><StatusBadge status={recordStatus(certificate)} /><span className="text-xs text-muted-foreground">{formatDate(certificate.issue_date)}</span></div></div>;
}

function ActivityList({ records, certificates }: { records: ActivityLog[]; certificates: Certificate[] }) {
  return records.length ? <div className="divide-y divide-border border-y border-border">{records.map((record) => {
    const certificate = certificates.find((item) => item.id === record.certificate_uuid);
    return <div key={record.id} className="flex flex-wrap items-center justify-between gap-3 py-4"><div><p className="font-medium capitalize">{record.action}</p><p className="mt-1 font-mono text-xs text-muted-foreground">{certificate?.certificate_id ?? "Certificate record"}</p></div><time className="text-xs text-muted-foreground">{formatDateTime(record.created_at)}</time></div>;
  })}</div> : <EmptyState title="No verification activity" text="Certificate issue and status changes will be recorded here." />;
}

function SettingsInfo({ userEmail }: { userEmail: string }) {
  return <section className="max-w-2xl divide-y divide-border border-y border-border"><div className="py-5"><p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Signed in as</p><p className="mt-2 font-medium">{userEmail || "Administrator"}</p></div><div className="py-5"><p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Access policy</p><p className="mt-2 text-sm leading-6 text-muted-foreground">Administrator accounts are provisioned privately. There is no public registration or self-assigned administrator access.</p></div><div className="py-5"><p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Public records</p><p className="mt-2 text-sm leading-6 text-muted-foreground">Visitors can look up one certificate by ID. Management data and templates remain restricted to authorized administrators.</p></div></section>;
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="space-y-2"><Label>{label}</Label>{children}</div>;
}

function EmptyState({ title, text }: { title: string; text: string }) {
  return <div className="border-y border-border py-12 text-center"><p className="font-medium">{title}</p><p className="mt-2 text-sm text-muted-foreground">{text}</p></div>;
}

function StatusBadge({ status }: { status: "active" | "revoked" | "expired" }) {
  const label = status === "active" ? "Active" : status === "revoked" ? "Revoked" : "Expired";
  const className = status === "active" ? "status-verified" : status === "revoked" ? "status-revoked" : "status-expired";
  return <span className={`rounded-sm px-2 py-1 text-xs font-medium ${className}`}>{label}</span>;
}

function recordStatus(certificate: Certificate): "active" | "revoked" | "expired" {
  if (certificate.verification_status === "revoked") return "revoked";
  return isExpired(certificate.expiry_date) ? "expired" : "active";
}

function isExpired(expiryDate: string | null) {
  return expiryDate !== null && expiryDate < new Date().toISOString().slice(0, 10);
}

function slugify(value: string) {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);
}

function formatDate(value: string) {
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(date);
}

function formatDateTime(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(date);
}