import type { Metadata } from "next";
import { FloorsPage } from "@/components/floors/FloorsPage";

export const metadata: Metadata = { title: "Floors" };

export default function Page() {
  return <FloorsPage />;
}
