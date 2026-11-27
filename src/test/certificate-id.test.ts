import { describe, expect, it } from "vitest";

import { createCertificateId } from "@/lib/certificate-id";

describe("certificate ID generation", () => {
  it("includes the brand and issue year in the certificate reference", () => {
    expect(createCertificateId("ABC", "2026-11-26", "00000000-0000-0000-0000-000000000001")).toBe(
      "CERT-ABC-2026-000000000001",
    );
  });

  it("creates different IDs for different certificate records", () => {
    const first = createCertificateId("ABC", "2026-11-26", "00000000-0000-0000-0000-000000000001");
    const second = createCertificateId("ABC", "2026-11-26", "00000000-0000-0000-0000-000000000002");
    expect(first).not.toBe(second);
  });
});