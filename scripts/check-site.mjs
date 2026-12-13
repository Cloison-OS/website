// Contrôles du site généré (docs/.vitepress/dist), sans dépendance.
// Usage : node scripts/check-site.mjs [dossier]
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const dist = process.argv[2] ?? "docs/.vitepress/dist";
const site = "https://cloison-os.fr";
const errors = [];
const fail = (m) => errors.push(m);

// 1. Pages et fichiers attendus (security.txt est dans un dossier caché).
const expected = [
  "index.html",
  "securite.html",
  "en/index.html",
  "en/security.html",
  "404.html",
  "robots.txt",
  "sitemap.xml",
  ".well-known/security.txt",
];
for (const f of expected) {
  if (!existsSync(join(dist, f))) fail(`fichier absent : ${f}`);
}

// 2. security.txt (RFC 9116).
const sec = join(dist, ".well-known/security.txt");
if (existsSync(sec)) {
  const fields = {};
  for (const line of readFileSync(sec, "utf8").split(/\r?\n/)) {
    const m = line.match(/^([A-Za-z-]+):\s*(.+)$/);
    if (m) (fields[m[1].toLowerCase()] ??= []).push(m[2].trim());
  }
  if (!fields.contact?.length) fail("security.txt : champ Contact absent");
  if (fields.expires?.length !== 1) {
    fail("security.txt : un seul champ Expires attendu");
  } else {
    const exp = Date.parse(fields.expires[0]);
    const days = (exp - Date.now()) / 86400000;
    if (Number.isNaN(exp)) fail("security.txt : Expires illisible");
    else if (days < 30) fail(`security.txt : Expires dans ${Math.floor(days)} jours (minimum 30, à renouveler)`);
    else if (days > 366) fail("security.txt : Expires à plus d'un an (RFC 9116 § 2.5.5)");
  }
  const canon = `${site}/.well-known/security.txt`;
  if (!fields.canonical?.includes(canon)) fail(`security.txt : Canonical doit valoir ${canon}`);
  for (const p of fields.policy ?? []) {
    if (p.startsWith(`${site}/`)) {
      const path = p.slice(site.length + 1);
      if (!existsSync(join(dist, `${path}.html`)) && !existsSync(join(dist, path, "index.html"))) {
        fail(`security.txt : Policy pointe vers une page absente (${p})`);
      }
    }
  }
}

// 3. robots.txt référence le plan du site.
const robots = join(dist, "robots.txt");
if (existsSync(robots) && !readFileSync(robots, "utf8").includes(`Sitemap: ${site}/sitemap.xml`)) {
  fail("robots.txt : ligne Sitemap absente ou incorrecte");
}

// 4. Plan du site : URL absolues sur le domaine.
const sitemap = join(dist, "sitemap.xml");
if (existsSync(sitemap)) {
  const locs = [...readFileSync(sitemap, "utf8").matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  if (locs.length === 0) fail("sitemap.xml : aucune URL");
  for (const l of locs) if (!l.startsWith(`${site}/`)) fail(`sitemap.xml : URL hors domaine (${l})`);
}

if (errors.length) {
  for (const e of errors) console.error(`::error::${e}`);
  process.exit(1);
}
console.log(`site conforme (${expected.length} fichiers, security.txt, robots.txt, sitemap.xml)`);
