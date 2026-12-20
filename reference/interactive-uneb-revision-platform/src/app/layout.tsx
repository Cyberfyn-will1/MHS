import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Inter, Source_Serif_4, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { readExistingProfile, toSafeProfile } from "@/lib/profile";
import { AppProvider } from "@/components/AppProvider";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const sourceSerif = Source_Serif_4({
  subsets: ["latin"],
  variable: "--font-source-serif",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "UNEB Studio — S1–S6 Scenario-Based Revision",
  description:
    "Minimal, scenario-based summaries, advanced quiz generator, and spaced-repetition flashcards across all UNEB O-Level (S1–S4) and A-Level (S5–S6) subjects.",
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  let initialProfile = null;
  try {
    const row = await readExistingProfile();
    if (row) initialProfile = toSafeProfile(row);
  } catch {
    initialProfile = null;
  }

  const initialTheme = initialProfile?.theme ?? "light";

  return (
    <html
      lang="en"
      className={`${inter.variable} ${sourceSerif.variable} ${jetbrainsMono.variable}${
        initialTheme === "dark" ? " dark" : ""
      }`}
      suppressHydrationWarning
    >
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var saved=localStorage.getItem('uneb_theme');if(saved==='dark'){document.documentElement.classList.add('dark');}else if(saved==='light'){document.documentElement.classList.remove('dark');}}catch(e){}})();`,
          }}
        />
      </head>
      <body className="font-sans antialiased bg-[var(--canvas)] text-[var(--ink-primary)] selection:bg-teal-500/20 selection:text-teal-900 dark:selection:text-teal-200 overflow-x-hidden">
        <AppProvider initialProfile={initialProfile}>{children}</AppProvider>
      </body>
    </html>
  );
}
