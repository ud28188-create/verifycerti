import { describe, expect, it } from "vitest";

import { canExposeCertificateFiles } from "@/lib/certificate-lookup.functions";

describe("public certificate file access", () => {
  it("does not create file links for revoked certificates", () => {
    expect(canExposeCertificateFiles("revoked")).toBe(false);
  });

  it("keeps file links available for verified and expired certificates", () => {
    expect(canExposeCertificateFiles("verified")).toBe(true);
    expect(canExposeCertificateFiles("expired")).toBe(true);
  });
});