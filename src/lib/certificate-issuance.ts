import { PDFDocument, StandardFonts, rgb, type PDFImage } from "pdf-lib";
import QRCode from "qrcode";

import { supabase } from "@/integrations/supabase/client";
import type { Database, Json } from "@/integrations/supabase/types";

type Brand = Database["public"]["Tables"]["brands"]["Row"];
type Template = Database["public"]["Tables"]["certificate_templates"]["Row"];

export type IssueCertificateInput = {
  brand: Brand;
  template: Template | null;
  recipientName: string;
  certificateTitle: string;
  courseName: string;
  description: string;
  issueDate: string;
  expiryDate: string;
  userId: string;
};

export async function issueCertificate(input: IssueCertificateInput) {
  const certificateId = createCertificateId(input.brand.slug, input.issueDate);
  const verificationUrl = `${window.location.origin}/verify/${encodeURIComponent(certificateId)}`;
  const publicData: Json = {
    brandName: input.brand.name,
    brandSlug: input.brand.slug,
    brandLogoPath: input.brand.logo_path,
    primaryColor: input.brand.primary_color,
    secondaryColor: input.brand.secondary_color,
    certificateFooter: input.brand.certificate_footer,
    recipientName: input.recipientName.trim(),
    certificateTitle: input.certificateTitle.trim(),
    courseName: input.courseName.trim(),
    description: input.description.trim(),
    issueDate: input.issueDate,
    expiryDate: input.expiryDate || null,
  };

  const pdfBytes = await buildCertificatePdf(input, certificateId, verificationUrl);
  const pdfPath = `issued/${certificateId}.pdf`;
  const { error: uploadError } = await supabase.storage
    .from("certificate-public-files")
    .upload(pdfPath, pdfBytes, { contentType: "application/pdf", cacheControl: "3600", upsert: false });
  if (uploadError) throw new Error("The certificate PDF could not be stored.");

  const { data: certificate, error: insertError } = await supabase
    .from("certificates")
    .insert({
      certificate_id: certificateId,
      brand_id: input.brand.id,
      template_id: input.template?.id ?? null,
      recipient_name: input.recipientName.trim(),
      certificate_title: input.certificateTitle.trim(),
      description: input.description.trim() || null,
      course_name: input.courseName.trim() || null,
      issue_date: input.issueDate,
      expiry_date: input.expiryDate || null,
      pdf_path: pdfPath,
      public_display_data: publicData,
      created_by: input.userId,
    })
    .select("*")
    .single();

  if (insertError || !certificate) {
    await supabase.storage.from("certificate-public-files").remove([pdfPath]);
    throw new Error(insertError?.code === "23505" ? "That certificate ID already exists. Please issue it again." : "The certificate record could not be saved.");
  }

  const { error: activityError } = await supabase.from("certificate_activity_logs").insert({
    certificate_uuid: certificate.id,
    action: "issued",
    performed_by: input.userId,
    details: { source: "single_issue" },
  });
  if (activityError) console.error("Certificate activity record could not be saved.");
  return { certificate, pdfBytes };
}

export function createCertificateId(brandSlug: string, issueDate: string) {
  const brandCode = brandSlug.replace(/[^a-z0-9]/gi, "").slice(0, 12).toUpperCase() || "BRAND";
  const year = issueDate.slice(0, 4) || new Date().getUTCFullYear().toString();
  const nonce = crypto.randomUUID().replaceAll("-", "").slice(0, 12).toUpperCase();
  return `CERT-${brandCode}-${year}-${nonce}`;
}

async function buildCertificatePdf(input: IssueCertificateInput, certificateId: string, verificationUrl: string) {
  const pdf = await PDFDocument.create();
  const pageWidth = 842;
  const pageHeight = 595;
  const page = pdf.addPage([pageWidth, pageHeight]);
  const primary = toPdfColor(input.brand.primary_color);
  const secondary = toPdfColor(input.brand.secondary_color);
  const titleFont = await pdf.embedFont(StandardFonts.TimesRomanBold);
  const bodyFont = await pdf.embedFont(StandardFonts.Helvetica);
  const italicFont = await pdf.embedFont(StandardFonts.TimesRomanItalic);

  page.drawRectangle({ x: 20, y: 20, width: pageWidth - 40, height: pageHeight - 40, borderColor: primary, borderWidth: 2 });
  page.drawRectangle({ x: 30, y: 30, width: pageWidth - 60, height: pageHeight - 60, borderColor: secondary, borderWidth: 0.6 });

  if (input.template?.background_file_path) {
    const { data: background } = await supabase.storage.from("certificate-admin-assets").download(input.template.background_file_path);
    if (background) {
      const bytes = new Uint8Array(await background.arrayBuffer());
      try {
        if (background.type === "application/pdf" || input.template.background_file_path.toLowerCase().endsWith(".pdf")) {
          const embeddedPages = await pdf.embedPdf(bytes, [0]);
          const firstPage = embeddedPages[0];
          if (firstPage) page.drawPage(firstPage, { x: 0, y: 0, width: pageWidth, height: pageHeight });
        } else if (background.type === "image/png" || input.template.background_file_path.toLowerCase().endsWith(".png")) {
          const image = await pdf.embedPng(bytes);
          page.drawImage(image, { x: 0, y: 0, width: pageWidth, height: pageHeight });
        } else {
          const image = await pdf.embedJpg(bytes);
          page.drawImage(image, { x: 0, y: 0, width: pageWidth, height: pageHeight });
        }
      } catch {
        // Keep the clean certificate layout if an uploaded background cannot be decoded.
      }
    }
  }

  page.drawRectangle({ x: 20, y: 20, width: pageWidth - 40, height: pageHeight - 40, borderColor: primary, borderWidth: 2 });
  const logo = input.brand.logo_path ? await loadBrandLogo(pdf, input.brand.logo_path) : null;
  if (logo) page.drawImage(logo, { x: pageWidth / 2 - 32, y: pageHeight - 112, width: 64, height: 40 });
  const brandTop = logo ? pageHeight - 133 : pageHeight - 92;
  drawCentered(page, input.brand.name.toUpperCase(), brandTop, 10, bodyFont, primary);
  drawCentered(page, input.certificateTitle.trim(), pageHeight - 186, 27, titleFont, primary);
  drawCentered(page, "This is to certify that", pageHeight - 231, 12, italicFont, rgb(0.32, 0.34, 0.35));
  drawCentered(page, input.recipientName.trim(), pageHeight - 276, 30, titleFont, rgb(0.16, 0.18, 0.19));
  if (input.courseName.trim()) drawCentered(page, input.courseName.trim(), pageHeight - 311, 15, bodyFont, secondary);
  if (input.description.trim()) drawCentered(page, input.description.trim().slice(0, 120), pageHeight - 341, 10, bodyFont, rgb(0.38, 0.4, 0.41));

  const qrDataUrl = await QRCode.toDataURL(verificationUrl, { errorCorrectionLevel: "M", margin: 1, width: 320 });
  const qrResponse = await fetch(qrDataUrl);
  const qrImage = await pdf.embedPng(new Uint8Array(await qrResponse.arrayBuffer()));
  page.drawImage(qrImage, { x: pageWidth - 112, y: 44, width: 62, height: 62 });
  page.drawText(`Certificate ID  ${certificateId}`, { x: 54, y: 73, size: 9, font: bodyFont, color: primary });
  page.drawText(`Issued  ${formatDateForPdf(input.issueDate)}`, { x: 54, y: 55, size: 9, font: bodyFont, color: rgb(0.35, 0.37, 0.38) });
  if (input.expiryDate) page.drawText(`Expires  ${formatDateForPdf(input.expiryDate)}`, { x: 54, y: 39, size: 8, font: bodyFont, color: rgb(0.4, 0.4, 0.4) });
  if (input.brand.certificate_footer) drawCentered(page, input.brand.certificate_footer.slice(0, 120), 34, 8, bodyFont, rgb(0.4, 0.4, 0.4));

  pdf.setTitle(`${input.certificateTitle} — ${input.recipientName}`);
  pdf.setSubject(`Public verification record ${certificateId}`);
  pdf.setCreator("CertiVerify");
  return pdf.save();
}

async function loadBrandLogo(pdf: PDFDocument, path: string): Promise<PDFImage | null> {
  const { data, error } = await supabase.storage.from("certificate-public-files").download(path);
  if (error || !data) return null;
  const bytes = new Uint8Array(await data.arrayBuffer());
  try {
    return data.type === "image/png" || path.toLowerCase().endsWith(".png")
      ? await pdf.embedPng(bytes)
      : await pdf.embedJpg(bytes);
  } catch {
    return null;
  }
}

function drawCentered(page: ReturnType<PDFDocument["addPage"]>, text: string, y: number, size: number, font: Awaited<ReturnType<PDFDocument["embedFont"]>>, color: ReturnType<typeof rgb>) {
  const fittedText = text || " ";
  const x = Math.max(45, (page.getWidth() - font.widthOfTextAtSize(fittedText, size)) / 2);
  page.drawText(fittedText, { x, y, size, font, color, maxWidth: page.getWidth() - 90 });
}

function toPdfColor(value: string) {
  const match = /^#?([0-9a-f]{6})$/i.exec(value);
  const hex = match?.[1];
  if (!hex) return rgb(0.09, 0.42, 0.4);
  return rgb(
    Number.parseInt(hex.slice(0, 2), 16) / 255,
    Number.parseInt(hex.slice(2, 4), 16) / 255,
    Number.parseInt(hex.slice(4, 6), 16) / 255,
  );
}

function formatDateForPdf(value: string) {
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(date);
}