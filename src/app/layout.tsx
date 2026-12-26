import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { OfflinePage } from "@/components/sw";
import { cookies, headers } from "next/headers";
import { ZOOM_KEY, zoomFor } from "@/lib/zoom";
import "./globals.css";

// the font files live in the repo (OFL, see fonts/OFL.txt). with next/font/google the build
// fetched them from google, so an update on the shop laptop failed whenever the internet was down.
// both are variable fonts, 400 to 700 is real weight and never faux bold
// no made-up fallback for the myanmar one, or digits get drawn by it instead of reaching the latin file
const my = localFont({ src: "./fonts/noto-sans-myanmar.woff2", variable: "--font-my", weight: "400 700", adjustFontFallback: false });
const latin = localFont({ src: "./fonts/noto-sans-myanmar-latin.woff2", variable: "--font-latin", weight: "400 700" });

export const metadata: Metadata = {
  title: "ရိုးရာ",
  icons: { apple: "/apple-touch-icon.png" },
};

export async function generateViewport(): Promise<Viewport> {
  const z = zoomFor((await cookies()).get(ZOOM_KEY)?.value, (await headers()).get("user-agent"));
  return { width: "device-width", initialScale: z, minimumScale: z, maximumScale: z, userScalable: false, themeColor: "#ffffff" };
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="my" className={`${my.variable} ${latin.variable} h-full`}>
      <body className="h-full font-sans text-[15px] antialiased">
        <OfflinePage />
        {children}
      </body>
    </html>
  );
}
