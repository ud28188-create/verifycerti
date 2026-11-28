import { describe, expect, it } from "vitest";

import {
  getReadyCertificateFileError,
  getReadyCertificateFormat,
  MAX_READY_CERTIFICATE_BYTES,
  normalizeReadyCertificateId,
} from "@/lib/ready-certificate";

describe("ready-made certificate uploads", () => {
  it("accepts PDF, JPG, and PNG files and rejects other formats", () => {
    expect(getReadyCertificateFormat({ name: "award.pdf", type: "application/pdf" })).toBe("pdf");
    expect(getReadyCertificateFormat({ name: "award.jpg", type: "image/jpeg" })).toBe("image");
    expect(getReadyCertificateFormat({ name: "award.png", type: "image/png" })).toBe("image");
    expect(getReadyCertificateFormat({ name: "award.webp", type: "image/webp" })).toBeNull();
  });

  it("enforces the existing 25 MB certificate-file limit", () => {
    expect(getReadyCertificateFileError({ name: "award.pdf", type: "application/pdf", size: MAX_READY_CERTIFICATE_BYTES })).toBeNull();
    expect(getReadyCertificateFileError({ name: "award.pdf", type: "application/pdf", size: MAX_READY_CERTIFICATE_BYTES + 1 })).toBe(
      "The certificate file must be 25 MB or smaller.",
    );
  });

  it("normalizes manually entered certificate IDs for public lookup", () => {
    expect(normalizeReadyCertificateId("  cert-org-2026-001 ")).toBe("CERT-ORG-2026-001");
  });
});