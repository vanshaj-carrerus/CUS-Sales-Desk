import type { Metadata } from "next";
import { Suspense } from "react";
import { AcceptInvite } from "@/components/shell/AcceptInvite";

export const metadata: Metadata = { title: "Set up your account" };

export default function Page() {
  // The token comes from the URL, which is only known per request, so the client component waits behind Suspense.
  return (
    <Suspense fallback={<div className="min-h-screen" aria-busy />}>
      <AcceptInvite />
    </Suspense>
  );
}
