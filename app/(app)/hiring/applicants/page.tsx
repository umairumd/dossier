import { redirect } from "next/navigation";

// The breadcrumb's "Applicants" leads to the All applicants view.
export default function ApplicantsIndex() {
  redirect("/hiring?view=applicants");
}
