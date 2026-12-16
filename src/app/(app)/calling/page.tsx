import type { Metadata } from "next";
import { Suspense } from "react";
import { EntryPage } from "@/components/entry/EntryPage";

export const metadata: Metadata = { title: "Calling report" };

export default function Page() {
  return (
    <Suspense fallback={null}>
      <EntryPage kind="calling" />
    </Suspense>
  );
}
