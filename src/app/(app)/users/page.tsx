import type { Metadata } from "next";
import { Suspense } from "react";
import { UsersPage } from "@/components/users/UsersPage";

export const metadata: Metadata = { title: "Users" };

export default function Page() {
  return (
    <Suspense fallback={null}>
      <UsersPage />
    </Suspense>
  );
}
