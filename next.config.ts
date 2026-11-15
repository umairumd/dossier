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
  async headers() {
    return [{ source: "/:path*", headers: SECURITY_HEADERS }];
  },
  // The employee record PDF embeds Geist from node_modules at runtime.
  outputFileTracingIncludes: {
    "/api/exports/employee-record": ["./node_modules/geist/dist/fonts/geist-sans/Geist-*.ttf"],
  },
};

export default nextConfig;
