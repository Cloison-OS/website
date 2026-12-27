// Contrôles du site généré (docs/.vitepress/dist), sans dépendance.
// Usage : node scripts/check-site.mjs [dossier] [--publication]
//   --publication (ou CLOISON_API_PUBLICATION=1) : construction publique, sans
//   les aperçus de l'API (voir scripts/api-pages.mjs).
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, posix, relative } from "node:path";
import { EXAMPLE_HOST, isPublication, loadVersions, operations, problems, responseCodes } from "./api/lib.mjs";

const dist = process.argv.slice(2).find((a) => !a.startsWith("--")) ?? "docs/.vitepress/dist";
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
  "favicon.ico",
  "favicon.svg",
  "apple-touch-icon.png",
  "icon-192.png",
  "icon-512.png",
  "og-image.png",
  "logo.svg",
  "site.webmanifest",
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

// 5. Images : dimensions des PNG (en-tête IHDR) et contenu du favicon.ico.
const pngSize = (f) => {
  const b = readFileSync(join(dist, f));
  if (b.toString("latin1", 1, 4) !== "PNG") return null;
  return [b.readUInt32BE(16), b.readUInt32BE(20)];
};
const pngs = { "apple-touch-icon.png": [180, 180], "icon-192.png": [192, 192], "icon-512.png": [512, 512], "og-image.png": [1200, 630] };
for (const [f, [w, h]] of Object.entries(pngs)) {
  if (!existsSync(join(dist, f))) continue;
  const s = pngSize(f);
  if (!s) fail(`${f} : pas un PNG`);
  else if (s[0] !== w || s[1] !== h) fail(`${f} : ${s[0]}x${s[1]} au lieu de ${w}x${h}`);
}
if (existsSync(join(dist, "favicon.ico"))) {
  const b = readFileSync(join(dist, "favicon.ico"));
  const sizes = b.readUInt16LE(2) === 1 ? [...Array(b.readUInt16LE(4)).keys()].map((i) => b[6 + 16 * i] || 256) : [];
  for (const s of [16, 32, 48]) if (!sizes.includes(s)) fail(`favicon.ico : taille ${s}x${s} absente`);
}
for (const f of ["favicon.svg", "logo.svg"]) {
  if (existsSync(join(dist, f)) && !/^<svg\b[^>]*viewBox=/.test(readFileSync(join(dist, f), "utf8").trimStart())) {
    fail(`${f} : SVG invalide`);
  }
}

// 6. Manifeste web.
const manifestFile = join(dist, "site.webmanifest");
if (existsSync(manifestFile)) {
  let m;
  try {
    m = JSON.parse(readFileSync(manifestFile, "utf8"));
  } catch (e) {
    fail(`site.webmanifest : JSON invalide (${e.message})`);
  }
  if (m) {
    for (const k of ["name", "short_name", "theme_color", "background_color", "start_url"]) {
      if (!m[k]) fail(`site.webmanifest : champ ${k} absent`);
    }
    for (const size of ["192x192", "512x512"]) {
      const icon = m.icons?.find((i) => i.sizes === size);
      if (!icon) fail(`site.webmanifest : icône ${size} absente`);
      else if (!existsSync(join(dist, icon.src.replace(/^\//, "")))) fail(`site.webmanifest : ${icon.src} introuvable`);
    }
  }
}

// 7. Pages HTML : langue, titre, description, canonique, Open Graph, JSON-LD,
//    textes alternatifs, un seul h1.
const walk = (d) =>
  readdirSync(d, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? (e.name === "assets" ? [] : walk(join(d, e.name))) : e.name.endsWith(".html") ? [join(d, e.name)] : [],
  );
const attr = (tag, name) => tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1];
const metas = (html, key, value) =>
  [...html.matchAll(/<meta\b[^>]*>/g)].map((m) => m[0]).filter((t) => attr(t, key) === value).map((t) => attr(t, "content"));
const links = (html, rel) =>
  [...html.matchAll(/<link\b[^>]*>/g)].map((m) => m[0]).filter((t) => attr(t, "rel") === rel).map((t) => attr(t, "href"));
const decode = (s) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");

const pages = walk(dist);
const seenTitles = new Map();
const seenDescriptions = new Map();
const canonicals = new Set();
for (const file of pages) {
  const rel = relative(dist, file);
  const html = readFileSync(file, "utf8");
  const head = html.slice(0, html.indexOf("</head>"));
  const notFound = rel === "404.html";
  const where = `${rel} :`;

  if (!/<html\b[^>]*\slang="(fr|en)(-[A-Z]{2})?"/.test(html)) fail(`${where} attribut lang absent`);

  const title = head.match(/<title>([^<]*)<\/title>/)?.[1]?.trim();
  if (!title) fail(`${where} <title> absent`);
  else if (seenTitles.has(title)) fail(`${where} titre identique à ${seenTitles.get(title)}`);
  else seenTitles.set(title, rel);

  const desc = metas(head, "name", "description");
  if (desc.length !== 1 || !desc[0]?.trim()) fail(`${where} une meta description non vide attendue`);
  else if (seenDescriptions.has(desc[0])) fail(`${where} description identique à ${seenDescriptions.get(desc[0])}`);
  else seenDescriptions.set(desc[0], rel);

  if (metas(head, "name", "theme-color").length !== 1) fail(`${where} meta theme-color absente`);
  for (const [r, href] of [["icon", "/favicon.ico"], ["icon", "/favicon.svg"], ["apple-touch-icon", "/apple-touch-icon.png"], ["manifest", "/site.webmanifest"]]) {
    if (!links(head, r).includes(href)) fail(`${where} <link rel="${r}" href="${href}"> absent`);
  }

  const ogImage = metas(head, "property", "og:image");
  if (ogImage.length !== 1 || ogImage[0] !== `${site}/og-image.png`) fail(`${where} og:image absente ou incorrecte`);
  if (metas(head, "name", "twitter:card")[0] !== "summary_large_image") fail(`${where} twitter:card absente`);

  // JSON-LD : parsable, avec une Organization portant url et logo.
  const blocks = [...head.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  if (blocks.length === 0) fail(`${where} JSON-LD absent`);
  for (const b of blocks) {
    try {
      const data = JSON.parse(b);
      const nodes = data["@graph"] ?? [data];
      const org = nodes.find((n) => n["@type"] === "Organization");
      if (!org?.url || !org?.logo) fail(`${where} JSON-LD : Organization sans url ou logo`);
    } catch (e) {
      fail(`${where} JSON-LD illisible (${e.message})`);
    }
  }

  // Images : attribut alt obligatoire (vide admis pour une image décorative).
  for (const m of html.matchAll(/<img\b[^>]*>/g)) {
    if (!/\salt(=|[\s>])/.test(m[0])) fail(`${where} image sans attribut alt (${attr(m[0], "src")})`);
  }

  if (notFound) {
    if (metas(head, "name", "robots")[0] !== "noindex") fail(`${where} noindex attendu`);
    continue;
  }

  // URL attendue (cleanUrls) : index.html -> dossier, x.html -> x.
  const expectedUrl = `${site}/${rel.replace(/(^|\/)index\.html$/, "$1").replace(/\.html$/, "")}`;
  const canonical = links(head, "canonical");
  if (canonical.length !== 1) fail(`${where} une balise canonical attendue (${canonical.length})`);
  else if (canonical[0] !== expectedUrl) fail(`${where} canonical ${canonical[0]} au lieu de ${expectedUrl}`);
  else canonicals.add(canonical[0]);

  if (metas(head, "property", "og:url")[0] !== expectedUrl) fail(`${where} og:url incorrecte`);
  const ogTitle = metas(head, "property", "og:title")[0];
  if (!ogTitle || decode(ogTitle) !== decode(title ?? "")) fail(`${where} og:title absent ou différent du titre`);
  if (!metas(head, "property", "og:description")[0]) fail(`${where} og:description absente`);
  if (!/^(fr_FR|en_GB)$/.test(metas(head, "property", "og:locale")[0] ?? "")) fail(`${where} og:locale absente`);
  if (metas(head, "property", "og:site_name")[0] !== "CloisonOS") fail(`${where} og:site_name absent`);

  const h1 = (html.match(/<h1\b/g) ?? []).length;
  if (h1 !== 1) fail(`${where} ${h1} titres h1 (un seul attendu)`);
}

// Chaque URL du plan du site est la canonique d'une page.
if (existsSync(sitemap)) {
  for (const m of readFileSync(sitemap, "utf8").matchAll(/<loc>([^<]+)<\/loc>/g)) {
    if (!canonicals.has(m[1])) fail(`sitemap.xml : ${m[1]} ne correspond à aucune page canonique`);
  }
}

// 8. Documentation de l'API (website#9) et base de connaissances des erreurs
//    (website#8) : chaque route et chaque code d'erreur des versions visées a
//    sa page, produite depuis cette spécification (empreinte), et rien d'autre ;
//    la spécification publiée est celle de la source, servers excepté.
const publication = isPublication();
let apiVersions = [];
try {
  apiVersions = loadVersions({ publication });
} catch (e) {
  fail(`API : ${e.message}`);
}
const read = (f) => (existsSync(join(dist, f)) ? readFileSync(join(dist, f), "utf8") : null);
const marker = (v) => `<meta name="cloison-api-spec" content="${v.version} sha256:${v.sha256}">`;
const apiPage = (f, v, what) => {
  const html = read(f);
  if (html === null) return fail(`API${v ? ` ${v.version}` : ""} : page absente pour ${what} (${f})`), null;
  if (v && !html.includes(marker(v))) fail(`${f} : produite depuis une autre spécification que ${v.version} (${v.sha256.slice(0, 12)})`);
  if (v) {
    const notice = html.includes("Aperçu, version non publiée");
    if (v.apercu && !notice) fail(`${f} : aperçu sans l'avertissement « version non publiée »`);
    if (!v.apercu && notice) fail(`${f} : version publiée marquée comme aperçu`);
    if (v.apercu && metas(html, "name", "robots")[0] !== "noindex") fail(`${f} : aperçu sans noindex`);
  }
  return html;
};
const listHtml = (d) => (existsSync(join(dist, d)) ? readdirSync(join(dist, d)).filter((f) => f.endsWith(".html")) : []);
let apiRoutes = 0;
const apiCodes = new Map();
if (!read("api/index.html")) fail("API : accueil absent (api/index.html)");
for (const v of apiVersions) {
  apiPage(`api/${v.version}/index.html`, v, "la version");
  const pub = read(`api/${v.version}/openapi.json`);
  if (pub === null) fail(`API ${v.version} : openapi.json non publié`);
  else {
    try {
      const doc = JSON.parse(pub);
      if (JSON.stringify({ ...doc, servers: v.spec.servers }) !== JSON.stringify(v.spec)) fail(`api/${v.version}/openapi.json : différent de la spécification importée (hors servers)`);
      for (const s of doc.servers ?? []) if (new URL(s.url).hostname !== EXAMPLE_HOST) fail(`api/${v.version}/openapi.json : servers hors de l'adresse fictive (${s.url})`);
    } catch (e) {
      fail(`api/${v.version}/openapi.json : ${e.message}`);
    }
  }
  const ops = operations(v.spec);
  const slugs = new Set(ops.map((o) => `${o.slug}.html`));
  for (const f of listHtml(`api/${v.version}/routes`)) if (!slugs.has(f)) fail(`api/${v.version}/routes/${f} : page sans route dans la spécification`);
  for (const o of ops) {
    const html = apiPage(`api/${v.version}/routes/${o.slug}.html`, v, `${o.method.toUpperCase()} ${o.path}`);
    apiRoutes++;
    if (!html) continue;
    if (!html.includes(`>${o.method.toUpperCase()}</span>`)) fail(`api/${v.version}/routes/${o.slug}.html : méthode absente`);
    for (const [, r] of Object.entries(o.op.responses ?? {})) {
      for (const c of responseCodes(v.spec, r)) {
        if (!html.includes(`href="/api/problemes/${c}"`)) fail(`api/${v.version}/routes/${o.slug}.html : erreur ${c} sans lien vers sa page`);
      }
    }
  }
  for (const [c] of problems(v.spec)) apiCodes.set(c, [...(apiCodes.get(c) ?? []), v]);
}
for (const [c, vs] of apiCodes) {
  const html = apiPage(`api/problemes/${c}.html`, null, `le code ${c}`);
  for (const v of vs) if (html && !html.includes(marker(v))) fail(`api/problemes/${c}.html : version ${v.version} absente`);
}
for (const f of listHtml("api/problemes")) {
  if (f !== "index.html" && !apiCodes.has(f.replace(/\.html$/, ""))) fail(`api/problemes/${f} : page sans code dans la spécification`);
}
if (apiCodes.size && !read("api/problemes/index.html")) fail("API : index des codes d'erreur absent");
// Aucune version hors de celles visées (en construction publique : aucun aperçu).
const apiDirs = existsSync(join(dist, "api")) ? readdirSync(join(dist, "api")).filter((d) => /^v\d+$/.test(d)) : [];
for (const d of apiDirs) if (!apiVersions.some((v) => v.version === d)) fail(`api/${d} : version non visée par cette construction${publication ? " (aperçu exclu de la construction publique)" : ""}`);

// 9. Liens internes : chaque lien (<a href>) vers le site, relatif ou absolu
//    sur le domaine, mène à une page ou un fichier produits, et son ancre
//    existe dans la page visée.
const ids = new Map();
const idsOf = (f) => {
  if (!ids.has(f)) ids.set(f, new Set([...readFileSync(f, "utf8").matchAll(/\sid="([^"]+)"/g)].map((m) => decode(m[1]))));
  return ids.get(f);
};
const target = (p) => {
  const clean = decodeURIComponent(p).replace(/^\/+/, "");
  const candidates = clean === "" || clean.endsWith("/") ? [`${clean}index.html`] : [clean, `${clean}.html`, `${clean}/index.html`];
  return candidates.map((c) => join(dist, c)).find((c) => existsSync(c) && !c.endsWith("/"));
};
let linkCount = 0;
for (const file of pages) {
  const rel = relative(dist, file);
  const html = readFileSync(file, "utf8");
  const pageUrl = `/${rel.replace(/(^|\/)index\.html$/, "$1").replace(/\.html$/, "")}`;
  for (const m of html.matchAll(/<a\b[^>]*\shref="([^"]*)"/g)) {
    let href = decode(m[1]);
    if (href.startsWith(`${site}/`) || href === site) href = href.slice(site.length) || "/";
    if (/^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith("//")) continue; // externe, mailto…
    const [pathPart, hash] = href.split("#");
    const path = pathPart === "" ? pageUrl : posix.resolve(posix.dirname(pageUrl.endsWith("/") ? `${pageUrl}x` : pageUrl), pathPart.split("?")[0]) + (pathPart.endsWith("/") && pathPart !== "/" ? "/" : "");
    const t = pathPart === "" ? file : target(path);
    linkCount++;
    if (!t) {
      fail(`${rel} : lien mort ${m[1]}`);
      continue;
    }
    if (hash && t.endsWith(".html") && !idsOf(t).has(decodeURIComponent(hash))) fail(`${rel} : ancre absente ${m[1]}`);
  }
}

if (errors.length) {
  for (const e of errors) console.error(`::error::${e}`);
  process.exit(1);
}
console.log(
  `site conforme (${expected.length} fichiers, ${pages.length} pages HTML : titres, descriptions, canonical, Open Graph, JSON-LD ; security.txt, robots.txt, sitemap.xml, favicons, manifeste ; ` +
    `API : ${apiVersions.length} version(s)${publication ? " publiée(s)" : ""}, ${apiRoutes} route(s), ${apiCodes.size} code(s) d'erreur ; ${linkCount} liens internes vérifiés)`,
);
