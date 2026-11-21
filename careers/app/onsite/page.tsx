import type { Metadata } from "next";
import { RoleGroupPage } from "@/components/role-group-page";

export const revalidate = 60;
export const metadata: Metadata = { title: "Roles at our office" };

export default async function OnsitePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <RoleGroupPage workType="onsite" params={await searchParams} />;
}
