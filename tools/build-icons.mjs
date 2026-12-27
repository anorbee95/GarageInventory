// PNG ikonok előállítása a saját SVG logóból (Playwright Chromiummal).
import { chromium } from '@playwright/test';
import { readFileSync } from 'node:fs';
const svg = readFileSync('public/icons/favicon.svg', 'utf8');
const inner = svg.replace(/<svg[^>]*>|<\/svg>/g, '').replace(/<rect[^>]*\/>/, '');
const b = await chromium.launch(
  process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {},
);
const page = await b.newPage();
const shot = async (name, size, scale, radius) => {
  await page.setViewportSize({ width: size, height: size });
  const o = (64 * (1 - scale)) / 2;
  await page.setContent(
    `<body style="margin:0"><svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 64 64"><rect width="64" height="64" rx="${radius}" fill="#1C222B"/><g transform="translate(${o} ${o}) scale(${scale})">${inner}</g></svg></body>`,
  );
  await page.screenshot({ path: `public/icons/${name}.png`, omitBackground: true });
};
await shot('icon-192', 192, 1, 15);
await shot('icon-512', 512, 1, 15);
await shot('maskable-512', 512, 0.72, 0); // a 80%-os biztonsági zónán belül
await shot('apple-touch-icon', 180, 0.92, 0);
await b.close();
