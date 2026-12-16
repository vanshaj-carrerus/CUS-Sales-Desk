import type { Metadata } from "next";
import { Suspense } from "react";
import { AdminReportsPage } from "@/components/reports/AdminReportsPage";

export const metadata: Metadata = { title: "All Reports" };

export default function Page() {
  return (
    <Suspense fallback={null}>
      <AdminReportsPage />
    </Suspense>
  );
}
