import { PDFDocument } from "pdf-lib";

export const MAX_READY_CERTIFICATE_BYTES = 25 * 1024 * 1024;

export type ReadyCertificateFormat = "pdf" | "image";
export type ReadyCertificateFile = Pick<File, "name" | "size" | "type">;

export function normalizeReadyCertificateId(value: string) {
  return value.trim().toUpperCase();
}

export function getReadyCertificateFormat(file: Pick<ReadyCertificateFile, "name" | "type">): ReadyCertificateFormat | null {
  const name = file.name.toLowerCase();
  if (file.type === "application/pdf" || name.endsWith(".pdf")) return "pdf";
  if (file.type === "image/jpeg" || file.type === "image/png" || /\.(jpe?g|png)$/.test(name)) return "image";
  return null;
}

export function getReadyCertificateFileError(file: ReadyCertificateFile) {
  if (!file.size) return "Choose a certificate file that is not empty.";
  if (file.size > MAX_READY_CERTIFICATE_BYTES) return "The certificate file must be 25 MB or smaller.";
  if (!getReadyCertificateFormat(file)) return "Choose a PDF, JPG, or PNG certificate.";
  return null;
}

export async function convertReadyCertificate(file: File) {
  const format = getReadyCertificateFormat(file);
  if (!format) throw new Error("Choose a PDF, JPG, or PNG certificate.");

  if (format === "pdf") {
    const pdfBytes = new Uint8Array(await file.arrayBuffer());
    return { pdfBytes, jpegBytes: await renderPdfPageAsJpeg(pdfBytes) };
  }

  return convertImageToCertificateFiles(file);
}

async function convertImageToCertificateFiles(file: File) {
  const imageUrl = URL.createObjectURL(file);
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error("The image could not be opened."));
      image.src = imageUrl;
    });

    const maxSide = 2800;
    const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight));
    const width = Math.max(1, Math.round(image.naturalWidth * scale));
    const height = Math.max(1, Math.round(image.naturalHeight * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) throw new Error("The image could not be prepared for preview.");
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, width, height);
    context.drawImage(image, 0, 0, width, height);
    const jpegBlob = await canvasToJpeg(canvas);

    const pdf = await PDFDocument.create();
    const imageBytes = new Uint8Array(await file.arrayBuffer());
    const isPng = file.type === "image/png" || file.name.toLowerCase().endsWith(".png");
    const embeddedImage = isPng ? await pdf.embedPng(imageBytes) : await pdf.embedJpg(imageBytes);
    const page = pdf.addPage([embeddedImage.width, embeddedImage.height]);
    page.drawImage(embeddedImage, { x: 0, y: 0, width: embeddedImage.width, height: embeddedImage.height });

    return { pdfBytes: await pdf.save(), jpegBytes: new Uint8Array(await jpegBlob.arrayBuffer()) };
  } finally {
    URL.revokeObjectURL(imageUrl);
  }
}

async function renderPdfPageAsJpeg(bytes: Uint8Array) {
  const [pdfjs, worker] = await Promise.all([
    import("pdfjs-dist"),
    import("pdfjs-dist/build/pdf.worker.min.mjs?url"),
  ]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const loadingTask = pdfjs.getDocument({ data: bytes });

  try {
    const pdf = await loadingTask.promise;
    const page = await pdf.getPage(1);
    const baseViewport = page.getViewport({ scale: 1 });
    const scale = Math.min(2, 2200 / Math.max(baseViewport.width, baseViewport.height));
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.ceil(viewport.width));
    canvas.height = Math.max(1, Math.ceil(viewport.height));
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) throw new Error("The PDF preview could not be prepared.");
    await page.render({ canvas, canvasContext: context, viewport }).promise;
    const jpegBlob = await canvasToJpeg(canvas);
    return new Uint8Array(await jpegBlob.arrayBuffer());
  } finally {
    await loadingTask.destroy();
  }
}

function canvasToJpeg(canvas: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("The JPG preview could not be created."));
    }, "image/jpeg", 0.9);
  });
}