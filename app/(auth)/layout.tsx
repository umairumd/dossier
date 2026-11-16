import Image from "next/image";
import { AuthShowcase } from "@/components/auth/auth-showcase";

// Signed-out screens. On a wide display: what Dossier is on the left, the
// form on the right. On a phone or tablet: the logo and the form.
export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="grid min-h-svh bg-shell lg:grid-cols-2 lg:gap-2 lg:p-2">
      <AuthShowcase />
      <div className="flex flex-col items-center justify-center gap-6 px-4 py-10 sm:p-8">
        {/* The left panel carries the logo on a wide display. */}
        <div className="flex items-center gap-2.5 lg:hidden">
          <Image
            src="/logo.png"
            alt=""
            width={32}
            height={32}
            style={{ width: 32, height: 32 }}
          />
          <span className="text-lg font-semibold tracking-tight">Dossier</span>
        </div>
        {/* Wider for screens that hold a real form (onboarding). */}
        <main className="flex w-full max-w-sm flex-col gap-4 has-[[data-auth-wide]]:max-w-lg">{children}</main>
      </div>
    </div>
  );
}
