import path from "node:path";
import type { NextConfig } from "next";

// The public careers site. It shows published openings and passes
// applications to Dossier; it holds no database keys and no admin code.
const CSP = [
  "default-src 'self'",
  // Next.js inline bootstrapping and Cloudflare Turnstile.
  // React's development build needs eval for its debugging tools; production never does.
  `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""} https://challenges.cloudflare.com`,
  "frame-src https://challenges.cloudflare.com",
  // Fonts chosen in Dossier come from Google Fonts; the logo can live on the main site.
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  // Uploaded logos come from Dossier (https in production; a local Dossier is plain http).
  `img-src 'self' data: https:${process.env.NODE_ENV === "development" ? " http://localhost:3000" : ""}`,
  "font-src 'self' https://fonts.gstatic.com",
  // CVs go straight from the browser to private file storage.
  "connect-src 'self' https://*.r2.cloudflarestorage.com https://challenges.cloudflare.com",
  "frame-ancestors 'none'",
  "form-action 'self'",
  "base-uri 'self'",
].join("; ");

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // This folder is its own app inside the Dossier repository: without these,
  // Next.js takes the repository root as the project and picks up Dossier's files.
  turbopack: { root: path.join(__dirname) },
  outputFileTracingRoot: path.join(__dirname),
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: CSP },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
        ],
      },
    ];
  },
};

export default nextConfig;
