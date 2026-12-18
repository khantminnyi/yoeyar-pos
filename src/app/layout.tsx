import type { Metadata, Viewport } from "next";
import { Noto_Sans_Myanmar } from "next/font/google";
import { OfflinePage } from "@/components/sw";
import "./globals.css";

// downloaded at build time and served from the laptop, so it still
// works when the shop internet is down
const my = Noto_Sans_Myanmar({
  variable: "--font-my",
  subsets: ["myanmar", "latin"],
  weight: ["400", "600", "700"],
});

export const metadata: Metadata = {
  title: "ရိုးရာ",
  icons: { apple: "/apple-touch-icon.png" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: "#ffffff",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="my" className={`${my.variable} h-full`}>
      <body className="h-full font-sans text-[15px] antialiased">
        <OfflinePage />
        {children}
      </body>
    </html>
  );
}
