import type { Metadata } from "next";
import { EntryPage } from "@/components/entry/EntryPage";

export const metadata: Metadata = { title: "Calling report" };

export default function Page() {
  return <EntryPage kind="calling" />;
}
