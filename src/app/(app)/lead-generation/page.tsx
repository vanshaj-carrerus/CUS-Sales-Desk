import type { Metadata } from "next";
import { Suspense } from "react";
import { EntryPage } from "@/components/entry/EntryPage";

export const metadata: Metadata = { title: "Lead generation report" };

export default function Page() {
  return (
    <Suspense fallback={null}>
      <EntryPage kind="lead_generation" />
    </Suspense>
  );
}
