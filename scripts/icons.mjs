// home screen icons for the tablets: brand green square, ရိုးရာ in white.
//   node scripts/icons.mjs
// needs chrome. set CHROME=/path/to/chrome if it isn't in the usual place.
// rerun after changing the brand colour in globals.css

import puppeteer from "puppeteer-core";
import fs from "node:fs";

const chrome =
  process.env.CHROME ||
  (process.platform === "win32" ? "C:/Program Files/Google/Chrome/Application/chrome.exe" : "/usr/bin/google-chrome");

const css = fs.readFileSync("src/app/globals.css", "utf8");
const brand = css.match(/--color-brand:\s*(#[0-9a-f]{6})/i)?.[1];
if (!brand) throw new Error("no --color-brand in globals.css");

// width = how much of the icon the word takes. maskable gets cropped to a circle by
// the launcher, so the word has to sit inside the middle 80%
const icons = [
  { file: "public/icon-192.png", size: 192, width: 0.78 },
  { file: "public/icon-512.png", size: 512, width: 0.78 },
  { file: "public/icon-maskable-512.png", size: 512, width: 0.6 },
  { file: "public/apple-touch-icon.png", size: 180, width: 0.74 },
];

// google's copy has the real 700 weight. offline it falls back to an installed noto sans myanmar
const html = `<!doctype html><meta charset="utf-8">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Sans+Myanmar:wght@700&display=block">
<style>body { font-synthesis: none }</style>`;

const browser = await puppeteer.launch({ executablePath: chrome, headless: true });
try {
  const page = await browser.newPage();
  await page.setContent(html, { waitUntil: "networkidle0" }).catch(() => page.setContent(html));

  for (const icon of icons) {
    const data = await page.evaluate(
      async ({ size, width, brand }) => {
        const word = "ရိုးရာ";
        await document.fonts.load(`700 100px "Noto Sans Myanmar"`, word);
        const c = document.createElement("canvas");
        c.width = c.height = size;
        const g = c.getContext("2d");

        // same width as a made up font = the real one never loaded, the icon would be boxes
        g.font = `700 100px "Noto Sans Myanmar", nothing-here`;
        const real = g.measureText(word).width;
        g.font = `700 100px nothing-here`;
        if (Math.abs(real - g.measureText(word).width) < 0.5) throw new Error("Noto Sans Myanmar didn't load");

        g.fillStyle = brand;
        g.fillRect(0, 0, size, size);

        g.font = `700 100px "Noto Sans Myanmar"`;
        let m = g.measureText(word);
        const px = (100 * size * width) / (m.actualBoundingBoxLeft + m.actualBoundingBoxRight);
        g.font = `700 ${px}px "Noto Sans Myanmar"`;
        m = g.measureText(word);

        // centre the ink, not the line box. burmese has marks above and below
        const x = (size - (m.actualBoundingBoxLeft + m.actualBoundingBoxRight)) / 2 + m.actualBoundingBoxLeft;
        const y = (size - (m.actualBoundingBoxAscent + m.actualBoundingBoxDescent)) / 2 + m.actualBoundingBoxAscent;
        g.fillStyle = "#ffffff";
        g.fillText(word, x, y);
        return c.toDataURL("image/png");
      },
      { ...icon, brand },
    );
    fs.writeFileSync(icon.file, Buffer.from(data.split(",")[1], "base64"));
    console.log(`${icon.file} ${icon.size}px`);
  }
} finally {
  await browser.close();
}
