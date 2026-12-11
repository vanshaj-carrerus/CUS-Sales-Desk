"use client";

import type { ReactNode } from "react";
import { AppearanceProvider } from "@/hooks/useAppearance";
import { FloorsProvider } from "@/hooks/useFloors";
import { ReportsProvider } from "@/hooks/useReports";
import { SessionProvider } from "@/hooks/useSession";
import { ToastProvider } from "@/hooks/useToast";

export function Providers({ children }: { children: ReactNode }) {
  return (
    <SessionProvider>
      <FloorsProvider>
        <ReportsProvider>
          <ToastProvider>
            <AppearanceProvider>{children}</AppearanceProvider>
          </ToastProvider>
        </ReportsProvider>
      </FloorsProvider>
    </SessionProvider>
  );
}
