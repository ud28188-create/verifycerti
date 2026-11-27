export function createCertificateId(brandSlug: string, issueDate: string, randomId = crypto.randomUUID()) {
  const brandCode = brandSlug.replace(/[^a-z0-9]/gi, "").slice(0, 12).toUpperCase() || "BRAND";
  const year = /^\d{4}/.exec(issueDate)?.[0] ?? new Date().getUTCFullYear().toString();
  const nonce = randomId.replaceAll("-", "").slice(0, 12).toUpperCase();
  return `CERT-${brandCode}-${year}-${nonce}`;
}