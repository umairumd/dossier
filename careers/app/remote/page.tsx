import type { Metadata } from "next";
import { RoleGroupPage } from "@/components/role-group-page";

export const revalidate = 60;
export const metadata: Metadata = { title: "Remote roles" };

export default async function RemotePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <RoleGroupPage workType="remote" params={await searchParams} />;
}
