import { createFileRoute } from "@tanstack/react-router";

import { CertificateAdmin } from "@/components/admin/CertificateAdmin";

export const Route = createFileRoute("/_authenticated/admin")({
  head: () => ({
    meta: [
      { title: "Certificate management | CertiVerify" },
      { name: "description", content: "Manage certificate brands, templates, issuance, and verification records." },
      { property: "og:title", content: "Certificate management | CertiVerify" },
      { property: "og:description", content: "Administrator workspace for certificate management." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AdminPage,
});

function AdminPage() {
  const { userId, userEmail } = Route.useRouteContext();
  return <CertificateAdmin userId={userId} userEmail={userEmail} />;
}