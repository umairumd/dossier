import type { NextConfig } from "next";

// Sent with every response. The app is never meant to be shown inside
// another site's frame, and it uses no camera, microphone or location.
const SECURITY_HEADERS = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
];

const nextConfig: NextConfig = {
  /* config options here */
  reactCompiler: true,
  // Development only: lets the dev server be opened at 127.0.0.1 as well as
  // localhost. The two keep separate sign-ins, so two roles can be checked
  // side by side.
  allowedDevOrigins: ["127.0.0.1"],
  // The PDF renderer runs as a plain Node package on the server.
  serverExternalPackages: ["@react-pdf/renderer"],
  // Old addresses: the role prefixes went in Oct 2026, and in Nov 2026 the
  // separate pages became tabs of Reports, People and Organization. Kept so
  // bookmarks, notification links and old emails still land on the page.
  async redirects() {
    const old = (from: string, to: string) => ({ source: from, destination: to, permanent: true });
    return [
      old("/admin", "/"),
      old("/admin/analytics", "/"),
      old("/admin/settings", "/organization"),
      old("/admin/activity", "/activity"),
      old("/admin/track-reports", "/reports/all"),
      old("/admin/org-reports", "/reports/all"),
      old("/admin/org-missing", "/reports/all"),
      old("/admin/departments", "/organization/departments"),
      old("/admin/employees", "/people"),
      old("/admin/employees/:id", "/people/:id"),
      old("/admin/invitations", "/people/invitations"),
      old("/manager", "/"),
      old("/manager/team", "/people/team"),
      old("/manager/team-reports", "/reports/team"),
      old("/manager/missing-reports", "/reports/team"),
      old("/manager/employees/:id", "/people/:id"),
      old("/supervisor", "/"),
      old("/supervisor/team", "/reports/team"),
      old("/track-reports", "/reports/all"),
      old("/team-reports", "/reports/team"),
      old("/team", "/people/team"),
      old("/employees", "/people"),
      old("/employees/:id", "/people/:id"),
      old("/birthdays", "/people/birthdays"),
      old("/invitations", "/people/invitations"),
      old("/departments", "/organization/departments"),
      old("/departments/:id", "/organization/departments/:id"),
      old("/files", "/organization/files"),
      old("/activity/system", "/organization/system-log"),
      old("/activity/files", "/organization/files"),
    ];
  },
  async headers() {
    return [{ source: "/:path*", headers: SECURITY_HEADERS }];
  },
  // The employee record PDF embeds Geist from node_modules at runtime.
  outputFileTracingIncludes: {
    "/api/exports/employee-record": ["./node_modules/geist/dist/fonts/geist-sans/Geist-*.ttf"],
    "/api/exports/invoice": ["./node_modules/geist/dist/fonts/geist-sans/Geist-*.ttf", "./lib/exports/clients/invoice-assets/*"],
    "/api/exports/document": ["./node_modules/geist/dist/fonts/geist-sans/Geist-*.ttf"],
    "/i/[token]": ["./node_modules/geist/dist/fonts/geist-sans/Geist-*.ttf", "./lib/exports/clients/invoice-assets/*"],
    "/d/[token]": ["./node_modules/geist/dist/fonts/geist-sans/Geist-*.ttf"],
  },
};

export default nextConfig;
