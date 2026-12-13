// Génère les favicons, icônes du manifeste et l'image Open Graph à partir
// des SVG de la charte (docs/public/*.svg, copiés depuis docs/brand/svg).
// Les fichiers produits sont versionnés : ce script ne tourne pas au build.
// Usage : npm run images
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Resvg } from "@resvg/resvg-js";

const pub = "docs/public";
const read = (f) => readFileSync(join(pub, f), "utf8");
const simple = read("favicon.svg"); // icône simplifiée, ≤ 48 px
const icone = read("logo.svg"); // icône détaillée, ≥ 64 px
const horizontal = read("logo-horizontal.svg");

const render = (svg, width, background) =>
  new Resvg(svg, { background, fitTo: { mode: "width", value: width } }).render().asPng();

// Place un SVG (viewBox lue dans sa balise racine) dans un cadre plus grand.
function frame(svg, { width, height, background, boxW, boxH }) {
  const [, , vw, vh] = svg.match(/viewBox="([^"]+)"/)[1].split(/\s+/).map(Number);
  const scale = Math.min(boxW / vw, boxH / vh);
  const w = vw * scale;
  const h = vh * scale;
  const inner = svg
    .replace(/^(<svg\b[^>]*?)\s(?:width|height)="[^"]*"/, "$1")
    .replace(/^(<svg\b[^>]*?)\s(?:width|height)="[^"]*"/, "$1")
    .replace(/^<svg\b/, `<svg x="${(width - w) / 2}" y="${(height - h) / 2}" width="${w}" height="${h}"`);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="${background}"/>${inner}</svg>`;
}

// favicon.ico : PNG 16, 32 et 48 px embarqués (format ICO avec images PNG).
function ico(pngs) {
  const header = Buffer.alloc(6 + 16 * pngs.length);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(pngs.length, 4);
  let offset = header.length;
  pngs.forEach(({ size, data }, i) => {
    const e = 6 + 16 * i;
    header.writeUInt8(size >= 256 ? 0 : size, e);
    header.writeUInt8(size >= 256 ? 0 : size, e + 1);
    header.writeUInt16LE(1, e + 4); // plans
    header.writeUInt16LE(32, e + 6); // bits par pixel
    header.writeUInt32LE(data.length, e + 8);
    header.writeUInt32LE(offset, e + 12);
    offset += data.length;
  });
  return Buffer.concat([header, ...pngs.map((p) => p.data)]);
}

const out = (f, data) => {
  writeFileSync(join(pub, f), data);
  console.log(`${f} (${data.length} octets)`);
};

out("favicon.ico", ico([16, 32, 48].map((size) => ({ size, data: render(simple, size) }))));
// Apple recommande un fond opaque : icône détaillée sur blanc, avec marge.
out("apple-touch-icon.png", render(frame(icone, { width: 180, height: 180, background: "#FFFFFF", boxW: 150, boxH: 150 }), 180));
out("icon-192.png", render(icone, 192));
out("icon-512.png", render(icone, 512));
out("og-image.png", render(frame(horizontal, { width: 1200, height: 630, background: "#FFFFFF", boxW: 1000, boxH: 300 }), 1200));
