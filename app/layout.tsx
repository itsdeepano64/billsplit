import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import AppearanceSync from "@/components/AppearanceSync";
import {
  APPEARANCE_COOKIE, APPEARANCE_KEY, DEFAULT_PACK, isPackId, packById, parseAppearance,
} from "@/lib/appearance";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });

export const metadata: Metadata = {
  title: "Bills",
  description: "Household bills for DeShea & Deepen",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Bills",
  },
  icons: { apple: "/icons/apple-touch-icon.png" },
};

export const viewport: Viewport = {
  themeColor: "#0f0f11",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

/**
 * Shared appearance pack, resolved on the server so the first paint is already the right theme.
 * Source of truth: app_settings.appearance_pack (falls back to the bs_pack cookie, then the default).
 */
async function resolvePack(): Promise<string> {
  let cookiePack: string | undefined;
  try {
    cookiePack = (await cookies()).get(APPEARANCE_COOKIE)?.value;
  } catch {}
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (user) {
      const { data, error } = await supabase
        .from("app_settings")
        .select("value")
        .eq("key", APPEARANCE_KEY)
        .maybeSingle();
      if (!error) return parseAppearance(data?.value).pack;
    }
  } catch {}
  return isPackId(cookiePack) ? cookiePack : DEFAULT_PACK;
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const pack = await resolvePack();
  return (
    <html lang="en" className="dark" data-pack={pack} data-mode={packById(pack).mode}>
      <head>
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
        <meta name="mobile-web-app-capable" content="yes" />
        <link rel="apple-touch-icon" href="/icons/apple-touch-icon.png" />
      </head>
      <body className={`${inter.variable} font-sans bg-background text-foreground antialiased`}>
        <AppearanceSync />
        {children}
      </body>
    </html>
  );
}
