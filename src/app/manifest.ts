import type { MetadataRoute } from "next";

// icons come from scripts/icons.mjs. theme is white like the top bars and the
// theme-color in layout.tsx, so the status bar doesn't flash a different colour on open
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "ရိုးရာ",
    short_name: "ရိုးရာ",
    lang: "my",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "any",
    theme_color: "#ffffff",
    // --color-canvas in globals.css
    background_color: "#edf1ee",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
