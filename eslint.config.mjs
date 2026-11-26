import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import dossier from "./scripts/eslint/design-rules.mjs";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Design-system rules (scripts/eslint/design-rules.mjs, docs/UI_GUIDELINES.md).
  {
    files: ["app/**/*.tsx", "components/**/*.tsx"],
    plugins: { dossier },
    rules: {
      "dossier/no-raw-palette": "error",
      "dossier/no-odd-text-size": "error",
      "dossier/icon-button-label": "error",
    },
  },
  {
    // Places that own raw colours: the primitives, the mascot's own palette,
    // and the printable record (print colours live in one map there).
    files: ["components/ui/**", "components/mascot/**", "components/admin/export-record-dialog.tsx"],
    rules: { "dossier/no-raw-palette": "off" },
  },
  {
    // The careers-site preview and the attendance grid keep their own sizes.
    files: ["app/(app)/hiring/careers/**", "components/hiring/site-settings.tsx", "components/attendance/attendance-grid.tsx"],
    rules: { "dossier/no-odd-text-size": "off" },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "_handoff/**",
    "reference/**",
    "_internal-reference/**",
    // The careers site is its own Next.js app with its own checks.
    "careers/**",
  ]),
]);

export default eslintConfig;
