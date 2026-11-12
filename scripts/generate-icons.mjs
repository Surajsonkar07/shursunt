// Generates PWA / favicon PNGs from the ShursunT mark. Run: node scripts/generate-icons.mjs
import sharp from "sharp";
import { mkdirSync, writeFileSync } from "node:fs";

const AMBER = "#f0a530";
const INK = "#2a1d08";

const mark = (pad) => {
    // 32-unit artboard, `pad` units of safe-zone padding for maskable icons.
    const s = 32 - pad * 2;
    const k = s / 32;
    const t = (x) => pad + x * k;
    return `
  <g>
    <circle cx="${t(16)}" cy="${t(17)}" r="${8.5 * k}" fill="${INK}" opacity="0.16"/>
    <path d="M${t(7)} ${t(22.5)}H${t(25)}" stroke="${INK}" stroke-width="${1.6 * k}" stroke-linecap="round"/>
    <rect x="${t(10)}" y="${t(13)}" width="${3.2 * k}" height="${7 * k}" rx="${0.8 * k}" fill="${INK}"/>
    <path d="M${t(11.6)} ${t(10.5)}V${t(13)}M${t(11.6)} ${t(20)}V${t(21.5)}" stroke="${INK}" stroke-width="${1.2 * k}" stroke-linecap="round"/>
    <rect x="${t(17.8)}" y="${t(9)}" width="${3.2 * k}" height="${9.5 * k}" rx="${0.8 * k}" fill="${INK}"/>
    <path d="M${t(19.4)} ${t(6.8)}V${t(9)}M${t(19.4)} ${t(18.5)}V${t(21)}" stroke="${INK}" stroke-width="${1.2 * k}" stroke-linecap="round"/>
  </g>`;
};

const svg = ({ rounded, pad }) =>
    Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">
  <rect width="32" height="32" rx="${rounded ? 7 : 0}" fill="${AMBER}"/>
  ${mark(pad)}
</svg>`);

mkdirSync("public/icons", { recursive: true });
const out = [
    ["public/icons/icon-192.png", 192, { rounded: true, pad: 0 }],
    ["public/icons/icon-512.png", 512, { rounded: true, pad: 0 }],
    ["public/icons/maskable-512.png", 512, { rounded: false, pad: 5 }],
    ["public/icons/apple-touch-icon.png", 180, { rounded: false, pad: 2 }],
    ["src/app/icon.png", 64, { rounded: true, pad: 0 }],
];
for (const [file, size, opts] of out) {
    await sharp(svg(opts), { density: 600 }).resize(size, size).png().toFile(file);
    console.log("wrote", file);
}
const ico = await sharp(svg({ rounded: true, pad: 0 }), { density: 600 }).resize(48, 48).png().toBuffer();
writeFileSync("public/favicon-48.png", ico);
console.log("done");
