import type { Metadata } from "next";
import { AdminReportsPage } from "@/components/reports/AdminReportsPage";

export const metadata: Metadata = { title: "All Reports" };

export default function Page() {
  return <AdminReportsPage />;
}
