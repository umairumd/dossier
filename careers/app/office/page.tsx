import { redirect } from "next/navigation";

// The old combined office form: office roles now each have their own page, listed at /onsite.
export default function OfficePage() {
  redirect("/onsite");
}
