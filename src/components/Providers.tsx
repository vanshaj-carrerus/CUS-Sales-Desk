"use client";

import type { ReactNode } from "react";
import { AppearanceProvider } from "@/hooks/useAppearance";
import { ReportsProvider } from "@/hooks/useReports";
import { SessionProvider } from "@/hooks/useSession";
import { ToastProvider } from "@/hooks/useToast";

export function Providers({ children }: { children: ReactNode }) {
  return (
    <SessionProvider>
      <ReportsProvider>
        <ToastProvider>
          <AppearanceProvider>{children}</AppearanceProvider>
        </ToastProvider>
      </ReportsProvider>
    </SessionProvider>
  );
}
