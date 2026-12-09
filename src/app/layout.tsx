import { existsSync } from "node:fs";
import path from "node:path";
import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { Providers } from "@/components/Providers";
import { SmoothScroll } from "@/components/SmoothScroll";
import { THEME_INIT_SCRIPT } from "@/hooks/useTheme";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    default: "CUS Sales Desk",
    template: "%s · CUS Sales Desk",
  },
  description: "Daily sales reporting and performance analytics for sales teams and their admins.",
  icons: { icon: "/assets/favicon.png" },
};

// Drop a picture at public/assets/background.png and it becomes everyone's default background.
const HAS_DEFAULT_BACKGROUND = existsSync(path.join(process.cwd(), "public", "assets", "background.png"));

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      data-theme="dark"
      suppressHydrationWarning
      data-scroll-behavior="smooth"
      {...(HAS_DEFAULT_BACKGROUND ? { "data-default-bg": "" } : {})}
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-full">
        <div aria-hidden className="app-bg" />
        <SmoothScroll />
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
