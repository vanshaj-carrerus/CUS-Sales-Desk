import type { Metadata } from "next";
import { EntryPage } from "@/components/entry/EntryPage";

export const metadata: Metadata = { title: "Lead generation report" };

export default function Page() {
  return <EntryPage kind="lead_generation" />;
}
