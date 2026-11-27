import { useMemo, useState, type FormEvent } from "react";
import { Check, FileSpreadsheet, Upload } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { Database } from "@/integrations/supabase/types";

type Brand = Database["public"]["Tables"]["brands"]["Row"];
type Template = Database["public"]["Tables"]["certificate_templates"]["Row"];
type SpreadsheetRow = Record<string, unknown>;
type BulkSummary = { total: number; complete: number; success: number; failedRows: number[] };

export function BulkGenerator({ brands, templates, userId, onComplete }: {
  brands: Brand[];
  templates: Template[];
  userId: string;
  onComplete: () => void;
}) {
  const [rows, setRows] = useState<SpreadsheetRow[]>([]);
  const [columns, setColumns] = useState<string[]>([]);
  const [fileName, setFileName] = useState("");
  const [recipientColumn, setRecipientColumn] = useState("");
  const [courseColumn, setCourseColumn] = useState("");
  const [dateColumn, setDateColumn] = useState("");
  const [brandId, setBrandId] = useState("");
  const [templateId, setTemplateId] = useState("");
  const [reading, setReading] = useState(false);
  const [running, setRunning] = useState(false);
  const [summary, setSummary] = useState<BulkSummary | null>(null);
  const [zipBlob, setZipBlob] = useState<Blob | null>(null);
  const [validation, setValidation] = useState<string[]>([]);

  const availableTemplates = useMemo(() => templates.filter((template) => template.brand_id === brandId && template.is_active), [brandId, templates]);

  const loadSpreadsheet = async (file: File | null) => {
    if (!file) return;
    setReading(true);
    setRows([]);
    setColumns([]);
    setZipBlob(null);
    setSummary(null);
    try {
      const xlsx = await import("xlsx");
      const workbook = xlsx.read(await file.arrayBuffer(), { type: "array", cellDates: true });
      const firstSheetName = workbook.SheetNames[0];
      const firstSheet = firstSheetName ? workbook.Sheets[firstSheetName] : undefined;
      if (!firstSheet) throw new Error("Empty spreadsheet");
      const parsedRows = xlsx.utils.sheet_to_json<SpreadsheetRow>(firstSheet, { defval: "", raw: false });
      const firstRow = parsedRows[0];
      const headers = firstRow ? Object.keys(firstRow) : [];
      if (!headers.length || !parsedRows.length) throw new Error("No rows found");
      setRows(parsedRows);
      setColumns(headers);
      setRecipientColumn(headers.find((header) => /recipient|full.?name|^name$/i.test(header)) ?? headers[0] ?? "");
      setCourseColumn(headers.find((header) => /course|program|event/i.test(header)) ?? "");
      setDateColumn(headers.find((header) => /issue.?date|date/i.test(header)) ?? "");
      setFileName(file.name);
      setValidation([]);
    } catch {
      toast.error("This spreadsheet could not be read. Check that it has a header row and certificate records.");
    } finally {
      setReading(false);
    }
  };

  const generateBatch = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const brand = brands.find((item) => item.id === brandId);
    const template = templates.find((item) => item.id === templateId) ?? null;
    if (!brand || !rows.length || !recipientColumn) {
      toast.error("Choose a brand, spreadsheet, and recipient-name column.");
      return;
    }
    const invalidRows = rows.flatMap((row, index) => {
      const name = String(row[recipientColumn] ?? "").trim();
      const dateIsInvalid = dateColumn !== "" && !parseDate(row[dateColumn]);
      return !name || dateIsInvalid ? [index + 2] : [];
    });
    setValidation(invalidRows.slice(0, 10).map((rowNumber) => `Row ${rowNumber}: missing recipient name or invalid issue date.`));
    if (invalidRows.length) {
      toast.error(`${invalidRows.length} spreadsheet rows need correction before generation.`);
      return;
    }

    setRunning(true);
    setZipBlob(null);
    setSummary({ total: rows.length, complete: 0, success: 0, failedRows: [] });
    try {
      const [{ issueCertificate }, { default: JSZip }] = await Promise.all([
        import("@/lib/certificate-issuance"),
        import("jszip"),
      ]);
      const archive = new JSZip();
      let completed = 0;
      let succeeded = 0;
      const failedRows: number[] = [];

      for (let start = 0; start < rows.length; start += 4) {
        const group = rows.slice(start, start + 4);
        const results = await Promise.all(group.map(async (row, groupIndex) => {
          const recipientName = String(row[recipientColumn] ?? "").trim();
          const courseName = courseColumn ? String(row[courseColumn] ?? "").trim() : "";
          const issueDate = dateColumn ? parseDate(row[dateColumn]) : new Date().toISOString().slice(0, 10);
          if (!issueDate) return { ok: false as const, rowNumber: start + groupIndex + 2 };
          try {
            const result = await issueCertificate({
              brand,
              template,
              recipientName,
              certificateTitle: "Certificate of Completion",
              courseName,
              description: "",
              issueDate,
              expiryDate: "",
              userId,
            });
            return { ok: true as const, rowNumber: start + groupIndex + 2, certificateId: result.certificate.certificate_id, bytes: result.pdfBytes };
          } catch {
            return { ok: false as const, rowNumber: start + groupIndex + 2 };
          }
        }));

        results.forEach((result) => {
          completed += 1;
          if (result.ok) {
            succeeded += 1;
            archive.file(`${result.certificateId}.pdf`, result.bytes);
          } else {
            failedRows.push(result.rowNumber);
          }
        });
        setSummary({ total: rows.length, complete: completed, success: succeeded, failedRows: [...failedRows] });
      }

      if (succeeded) setZipBlob(await archive.generateAsync({ type: "blob" }));
      setSummary({ total: rows.length, complete: completed, success: succeeded, failedRows });
      if (succeeded) onComplete();
      toast.success(`${succeeded} certificates generated${failedRows.length ? `; ${failedRows.length} failed` : ""}.`);
    } catch {
      toast.error("The batch could not be completed. Successfully issued certificates remain available in the certificate list.");
    } finally {
      setRunning(false);
    }
  };

  const downloadZip = () => {
    if (!zipBlob) return;
    const url = URL.createObjectURL(zipBlob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `certificates-${new Date().toISOString().slice(0, 10)}.zip`;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="grid gap-10 xl:grid-cols-[minmax(0,1fr)_minmax(300px,0.75fr)]">
      <form onSubmit={(event) => void generateBatch(event)} className="space-y-5">
        <div className="space-y-2"><Label htmlFor="bulk-file">CSV or XLSX file</Label><Input id="bulk-file" type="file" accept=".csv,.xlsx,.xls" onChange={(event) => void loadSpreadsheet(event.target.files?.[0] ?? null)} /><p className="text-xs text-muted-foreground">The first row should contain column names. Recipient name is required.</p></div>
        {fileName ? <p className="flex items-center gap-2 text-sm"><FileSpreadsheet className="size-4 text-primary" /> {fileName} · {rows.length} records</p> : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Brand"><Select value={brandId} onValueChange={(value) => { setBrandId(value); setTemplateId(""); }}><SelectTrigger><SelectValue placeholder="Select a brand" /></SelectTrigger><SelectContent>{brands.filter((brand) => brand.is_active).map((brand) => <SelectItem key={brand.id} value={brand.id}>{brand.name}</SelectItem>)}</SelectContent></Select></Field>
          <Field label="Template"><Select value={templateId} onValueChange={setTemplateId}><SelectTrigger><SelectValue placeholder="Clean certificate layout" /></SelectTrigger><SelectContent>{availableTemplates.map((template) => <SelectItem key={template.id} value={template.id}>{template.template_name}</SelectItem>)}</SelectContent></Select></Field>
        </div>
        {columns.length ? <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Recipient name"><ColumnSelect columns={columns} value={recipientColumn} onChange={setRecipientColumn} /></Field>
          <Field label="Course / program"><ColumnSelect columns={columns} value={courseColumn || "__none"} onChange={(value) => setCourseColumn(value === "__none" ? "" : value)} optional /></Field>
          <Field label="Issue date"><ColumnSelect columns={columns} value={dateColumn || "__none"} onChange={(value) => setDateColumn(value === "__none" ? "" : value)} optional /></Field>
        </div> : null}
        {validation.length ? <div className="border-l-2 border-destructive pl-3 text-sm text-destructive">{validation.map((message) => <p key={message}>{message}</p>)}</div> : null}
        <Button type="submit" disabled={reading || running || !rows.length || !brands.length}><Upload aria-hidden="true" /> {reading ? "Reading file…" : running ? "Generating batch…" : "Generate certificates"}</Button>
      </form>

      <aside className="border-l border-border pl-6">
        <h2 className="font-semibold">Batch status</h2>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">Each row receives an independent certificate ID, QR code, PDF, and verification record.</p>
        {rows.length ? <div className="mt-6 border-t border-border pt-4"><p className="text-sm font-medium">Preview</p><div className="mt-3 space-y-2">{rows.slice(0, 5).map((row, index) => <div key={`${index}-${String(row[recipientColumn] ?? "")}`} className="flex justify-between gap-4 text-xs"><span className="truncate">{String(row[recipientColumn] ?? "—")}</span><span className="shrink-0 text-muted-foreground">{courseColumn ? String(row[courseColumn] ?? "") : ""}</span></div>)}</div></div> : null}
        {summary ? <div className="mt-5 border-t border-border pt-4"><p className="text-sm font-medium">{summary.complete} of {summary.total} processed</p><p className="mt-1 text-sm text-muted-foreground">{summary.success} successful · {summary.failedRows.length} failed</p>{summary.failedRows.length ? <p className="mt-2 text-xs text-destructive">Failed spreadsheet rows: {summary.failedRows.slice(0, 12).join(", ")}</p> : null}</div> : null}
        {zipBlob ? <Button type="button" className="mt-5" variant="outline" onClick={downloadZip}><Check aria-hidden="true" /> Download ZIP</Button> : null}
      </aside>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="space-y-2"><Label>{label}</Label>{children}</div>;
}

function ColumnSelect({ columns, value, onChange, optional = false }: { columns: string[]; value: string; onChange: (value: string) => void; optional?: boolean }) {
  return <Select value={value} onValueChange={onChange}><SelectTrigger><SelectValue placeholder="Choose a column" /></SelectTrigger><SelectContent>{optional ? <SelectItem value="__none">Not mapped</SelectItem> : null}{columns.map((column) => <SelectItem key={column} value={column}>{column}</SelectItem>)}</SelectContent></Select>;
}

function parseDate(value: unknown) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString().slice(0, 10);
  const text = typeof value === "string" || typeof value === "number" ? String(value).trim() : "";
  if (!text) return null;
  const parsed = new Date(text);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString().slice(0, 10);
}