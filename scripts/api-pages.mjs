// Générateur de la documentation en ligne de l'API (website#9) et de la base
// de connaissances des erreurs (website#8), depuis les spécifications
// importées (api/versions.json, api/<version>/openapi.json). Node seulement,
// aucune dépendance. Pages statiques, en lecture seule : ni appel, ni script.
//
// Usage : node scripts/api-pages.mjs [--publication]
//   --publication (ou CLOISON_API_PUBLICATION=1) : construction publique, les
//   aperçus (versions non publiées) en sont exclus.
//
// Produit (arborescence générée, non versionnée, effacée à chaque passage) :
//   docs/api/index.md                          accueil de l'API (versions)
//   docs/api/<version>/index.md                une version : routes, sécurité, limites
//   docs/api/<version>/routes/<route>.md       une page par route
//   docs/api/problemes/index.md, <code>.md     une page par code d'erreur
//   docs/public/api/<version>/openapi.json     spécification téléchargeable
//   docs/.vitepress/generated/api.json         barre latérale (config.mts)
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import {
  API_DIR,
  EXAMPLE_HOST,
  PROBLEM_BASE,
  ROOT,
  esc,
  example,
  isPublication,
  loadVersions,
  mdText,
  operations,
  problems,
  refName,
  resolve,
  responseCodes,
  statusText,
  validate,
} from "./api/lib.mjs";

const publication = isPublication();
const DOCS = join(ROOT, "docs");
const OUT = join(DOCS, "api");
const PUBLIC_OUT = join(DOCS, "public/api");
const GENERATED = join(DOCS, ".vitepress/generated");

for (const d of [OUT, PUBLIC_OUT, GENERATED]) rmSync(d, { recursive: true, force: true });

const write = (file, content) => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
};
const fail = (m) => {
  throw new Error(m);
};

const versions = loadVersions({ publication });
const kb = JSON.parse(readFileSync(join(API_DIR, "problemes.json"), "utf8")).codes;

// ---------------------------------------------------------------------------
// Mise en forme.

const num = (n) => (n === Number.MAX_SAFE_INTEGER ? "2⁵³ − 1" : n.toLocaleString("fr-FR"));
const bytes = (n) =>
  n % 1048576 === 0 ? `${n / 1048576} Mio` : n % 1024 === 0 ? `${n / 1024} Kio (${num(n)} octets)` : `${num(n)} octets`;
const code = (s) => `<code>${esc(s)}</code>`;
const para = (text) =>
  String(text ?? "")
    .split(/\n{2,}/)
    .filter((p) => p.trim())
    .map((p) => `<p>${esc(p.trim())}</p>`)
    .join("");
const frontmatter = (fm) =>
  `---\n${Object.entries(fm)
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => `${k}: ${JSON.stringify(v)}`)
    .join("\n")}\n---\n\n`;
const json = (v) => JSON.stringify(v, null, 2);
const methodBadge = (m) => `<span class="api-methode api-methode-${m}">${m.toUpperCase()}</span>`;
const statusClass = (s) => `api-statut api-statut-${String(s)[0]}xx`;
const problemUrl = (c) => `/api/problemes/${c}`;
const FORMATS = { uuid: "UUID", "date-time": "date RFC 3339, UTC", uri: "URI" };
const LOCATIONS = { path: "chemin", query: "requête", header: "en-tête", cookie: "cookie" };

function typeLabel(spec, schema) {
  const s = resolve(spec, schema);
  const name = refName(schema);
  const type = [s.type].flat().filter(Boolean).join(" ou ");
  if (s.type === "array") return `tableau de ${s.items ? typeLabel(spec, s.items) : "valeurs"}`;
  if (s.type === "object" || (!s.type && s.properties)) return name ? `objet ${name}` : "objet";
  if (!type && (s.allOf || s.anyOf || s.oneOf)) return name ?? "une des formes";
  const fmt = s.format ? ` (${FORMATS[s.format] ?? s.format})` : "";
  return `${{ string: "chaîne", integer: "entier", number: "nombre", boolean: "booléen" }[type] ?? type}${fmt}`;
}

function constraints(spec, schema) {
  const s = resolve(spec, schema);
  const c = [];
  const range = (min, max, unit) =>
    min !== undefined && max !== undefined
      ? max === Number.MAX_SAFE_INTEGER
        ? `au moins ${num(min)}${unit}`
        : min === max
          ? `exactement ${num(min)}${unit}`
          : `${num(min)} à ${num(max)}${unit}`
      : min !== undefined
        ? `au moins ${num(min)}${unit}`
        : max !== undefined
          ? `au plus ${num(max)}${unit}`
          : null;
  if ("const" in s) c.push(`vaut ${code(JSON.stringify(s.const))}`);
  if (s.enum) c.push(`valeurs : ${s.enum.map((v) => code(v)).join(", ")}`);
  if (s.default !== undefined) c.push(`défaut ${code(JSON.stringify(s.default))}`);
  const len = range(s.minLength, s.maxLength, " caractères");
  if (len) c.push(len);
  const val = range(s.minimum, s.maximum, "");
  if (val) c.push(`valeur ${val}`);
  const items = range(s.minItems, s.maxItems, " éléments");
  if (items) c.push(items);
  if (s.pattern) c.push(`motif ${code(s.pattern)}`);
  if (s.not?.enum) c.push(`jamais : ${s.not.enum.map((v) => code(v)).join(", ")}`);
  if ((s.type === "object" || s.properties) && s.additionalProperties === false) c.push("aucun autre champ admis");
  if (s["x-cloison-open"]) c.push("objet ouvert : contenu non contraint");
  return c;
}

// Arbre lisible d'un schéma : propriétés, éléments, formes, contraintes.
function children(spec, schema, stack) {
  const s = resolve(spec, schema);
  const name = refName(schema);
  if (name && stack.includes(name)) return `<ul class="api-arbre"><li class="api-renvoi">${esc(name)} : voir plus haut</li></ul>`;
  const st = name ? [...stack, name] : stack;
  if (s.type === "array" && s.items) return children(spec, s.items, st);
  if (s.allOf) {
    const props = {};
    const required = new Set(s.required ?? []);
    for (const sub of s.allOf) {
      const r = resolve(spec, sub);
      for (const [k, v] of Object.entries(r.properties ?? {})) props[k] = { ...resolve(spec, props[k] ?? {}), ...resolve(spec, v) };
      for (const k of r.required ?? []) required.add(k);
    }
    return children(spec, { type: "object", properties: props, required: [...required], additionalProperties: false }, st);
  }
  const forms = s.anyOf ?? s.oneOf;
  if (forms) {
    return `<ul class="api-arbre api-formes">${forms
      .map((f, i) => {
        const r = resolve(spec, f);
        return item(spec, r.title ?? refName(f) ?? `forme ${i + 1}`, { ...r, type: r.type ?? s.type }, { form: true }, st);
      })
      .join("")}</ul>`;
  }
  const props = Object.entries(s.properties ?? {});
  if (!props.length) return "";
  const req = new Set(s.required ?? []);
  return `<ul class="api-arbre">${props.map(([k, v]) => item(spec, k, v, { required: req.has(k) }, st)).join("")}</ul>`;
}

function item(spec, label, schema, { required = false, form = false, where } = {}, stack = []) {
  const s = resolve(spec, schema);
  const c = constraints(spec, schema);
  const badges = [
    form ? "" : required ? `<span class="api-requis">obligatoire</span>` : `<span class="api-facultatif">facultatif</span>`,
    where ? `<span class="api-lieu">${esc(where)}</span>` : "",
  ].join("");
  return (
    `<li><div class="api-champ"><code class="api-nom">${esc(label)}</code><span class="api-type">${esc(typeLabel(spec, schema))}</span>${badges}</div>` +
    (s.description ? `<div class="api-desc">${esc(s.description)}</div>` : "") +
    (c.length ? `<div class="api-contraintes">${c.join(" · ")}</div>` : "") +
    children(spec, schema, stack) +
    `</li>`
  );
}

function schemaBlock(spec, schema) {
  const s = resolve(spec, schema);
  const c = constraints(spec, schema);
  return (
    `<div class="api-schema"><div class="api-schema-entete"><span class="api-type">${esc(typeLabel(spec, schema))}</span>` +
    (s.description ? ` <span class="api-desc">${esc(s.description)}</span>` : "") +
    `</div>${c.length ? `<div class="api-contraintes">${c.join(" · ")}</div>` : ""}${children(spec, schema, [])}</div>`
  );
}

function checked(spec, schema, value, what) {
  const errs = validate(spec, schema, value);
  if (errs.length) fail(`exemple non conforme (${what}) :\n  ${errs.join("\n  ")}`);
  return value;
}

const preview = (v) =>
  v.apercu
    ? `::: warning Aperçu, version non publiée\nCette page documente la spécification de la branche \`${v.source.reference}\` de \`cloisonos\`${v.source.commit ? ` (commit \`${v.source.commit.slice(0, 12)}\`)` : ""}, importée le ${v.importe_le} pour relecture : aucune version de l'API n'est encore publiée. La construction publique du site n'en publie rien.\n:::\n\n`
    : "";

const sourceLabel = (v) =>
  v.source.etiquette
    ? `étiquette \`${v.source.etiquette}\`${v.source.commit ? `, commit \`${v.source.commit.slice(0, 12)}\`` : ""}`
    : `aperçu de \`${v.source.reference}\`${v.source.commit ? `, commit \`${v.source.commit.slice(0, 12)}\`` : ""} (version non publiée)`;

const head = (v, extra = []) => [
  ["meta", { name: "cloison-api-spec", content: `${v.version} sha256:${v.sha256}` }],
  ...(v.apercu ? [["meta", { name: "robots", content: "noindex" }]] : []),
  ...extra,
];

// ---------------------------------------------------------------------------
// Sécurité, limites, exemples de requête.

const SCHEME_LABELS = {
  http: (s) => (s.scheme === "bearer" ? `jeton Bearer (en-tête ${code("Authorization: Bearer <jeton>")})` : `HTTP ${esc(s.scheme)}`),
  apiKey: (s) => `${s.in === "cookie" ? "cookie" : "en-tête"} ${code(s.name)}`,
  mutualTLS: () => "certificat client mTLS",
};

function securityHtml(spec, op) {
  const reqs = op.security ?? spec.security ?? [];
  if (reqs.length === 0) return "<p>Aucune authentification : route ouverte sans session.</p>";
  const schemes = spec.components?.securitySchemes ?? {};
  const alt = reqs.map((r) => {
    const names = Object.keys(r);
    if (!names.length) return "<li>sans authentification</li>";
    return `<li>${names
      .map((n) => {
        const s = schemes[n] ?? fail(`schéma de sécurité inconnu : ${n}`);
        return `<strong>${(SCHEME_LABELS[s.type] ?? (() => esc(s.type)))(s)}</strong> : ${esc(s.description ?? "")}`;
      })
      .join("<br>avec ")}</li>`;
  });
  return `<p>${reqs.length > 1 ? "L'une des formes suivantes :" : "Exigée :"}</p><ul class="api-liste">${alt.join("")}</ul>`;
}

function limitsHtml(spec, entry) {
  const { op, params } = entry;
  const limits = spec["x-cloison-body-limits"] ?? {};
  const max = op["x-cloison-max-body"];
  const bulk = params.filter((p) => p.in === "header" && /^CloisonOS-API-Force-(Create|Delete)$/i.test(p.name));
  const rows = [];
  if (op.requestBody) rows.push(`<li>Corps : ${max ? `${bytes(max)} au plus` : limits.object ? `${bytes(limits.object)} au plus (objet)` : "limite de la route"}, ${code("413 payload_too_large")} au-delà.</li>`);
  else rows.push(`<li>Aucun corps attendu${limits.object ? ` ; un corps de plus de ${bytes(limits.object)} est refusé (${code("413")}) avant le routage et l'authentification` : ""}.</li>`);
  if (bulk.length) rows.push(`<li>Opération groupée admise : ${bulk.map((p) => code(`${p.name}: true`)).join(" ou ")}, jusqu'à ${bytes(limits.bulk ?? limits.absolute)}.</li>`);
  else rows.push(`<li>Opération groupée : non admise ; ${code("CloisonOS-API-Force-Create")} et ${code("CloisonOS-API-Force-Delete")} n'ouvrent ici aucune limite.</li>`);
  if (limits.absolute) rows.push(`<li>Plafond absolu de tout corps : ${bytes(limits.absolute)}.</li>`);
  return `<ul class="api-liste">${rows.join("")}</ul>`;
}

function pathExample(spec, entry, hints) {
  return entry.path.replace(/\{([^}]+)\}/g, (_, n) => {
    const p = entry.params.find((x) => x.in === "path" && x.name === n) ?? fail(`${entry.slug} : paramètre de chemin ${n} non déclaré`);
    const v = hints[`parametres.${n}`] ?? example(spec, p.schema, hints);
    return encodeURIComponent(checked(spec, p.schema, v, `paramètre ${n}`));
  });
}

function requestExample(spec, v, entry, hints, body) {
  const base = serverPath(spec);
  const path = `${base}${pathExample(spec, entry, hints)}`;
  const reqs = entry.op.security ?? spec.security ?? [];
  const bearer = reqs.some((r) => "bearer" in r);
  const lines = [`${entry.method.toUpperCase()} ${path} HTTP/1.1`, `Host: ${EXAMPLE_HOST}`, "Accept: application/json"];
  if (bearer) lines.push("Authorization: Bearer <jeton>");
  if (body !== undefined) lines.push("Content-Type: application/json");
  const http = `${lines.join("\n")}${body !== undefined ? `\n\n${json(body)}` : ""}`;
  const curl = [`curl --fail-with-body -X ${entry.method.toUpperCase()} \\`];
  if (bearer) curl.push(`  -H "Authorization: Bearer $CLOISON_TOKEN" \\`);
  if (body !== undefined) curl.push(`  --json '${JSON.stringify(body).replace(/'/g, "'\\''")}' \\`);
  else curl.push(`  -H "Accept: application/json" \\`);
  curl.push(`  "https://${EXAMPLE_HOST}${path}"`);
  return `::: code-group\n\n\`\`\`http [HTTP]\n${http}\n\`\`\`\n\n\`\`\`sh [curl]\n${curl.join("\n")}\n\`\`\`\n\n:::\n\n`;
}

// Préfixe des chemins : celui de servers (/api/v0), sinon /api/<version>.
const serverPath = (spec) => {
  const u = spec.servers?.[0]?.url ?? `/api/${spec.info.version}`;
  return u.startsWith("/") ? u.replace(/\/$/, "") : new URL(u).pathname.replace(/\/$/, "");
};

// ---------------------------------------------------------------------------
// Pages.

const sidebar = [];
const allCodes = new Map(); // code -> { status, type, description, versions: [{v, routes}] }

for (const v of versions) {
  const { spec } = v;
  const hintsFile = join(API_DIR, v.version, "exemples.json");
  const hintsDoc = existsSync(hintsFile) ? JSON.parse(readFileSync(hintsFile, "utf8")) : {};
  const hints = hintsDoc.valeurs ?? {};
  const overrides = hintsDoc.operations ?? {};
  const ops = operations(spec);
  const codes = problems(spec);
  const base = serverPath(spec);
  const vUrl = `/api/${v.version}/`;
  for (const id of Object.keys(overrides)) if (!ops.some((e) => e.op.operationId === id)) fail(`exemples.json : opération inconnue ${id}`);

  // Codes communs à toutes les routes (components/responses non rattachées).
  const common = Object.values(spec.components?.responses ?? {}).flatMap((r) => responseCodes(spec, r));
  for (const [c, p] of codes) {
    if (!kb[c]) fail(`api/problemes.json : aucune entrée pour le code ${c} (${v.version})`);
    const e = allCodes.get(c) ?? { ...p, versions: [] };
    if (e.status !== p.status || e.type !== p.type) fail(`code ${c} : statut ou type différent selon les versions`);
    e.versions.push({ v, routes: [], common: common.includes(c) });
    allCodes.set(c, e);
  }

  // Une page par route.
  const routeLinks = [];
  for (const entry of ops) {
    const { op, method, path, slug, params } = entry;
    const url = `${vUrl}routes/${slug}`;
    const full = `${base}${path}`;
    const override = overrides[op.operationId] ?? {};
    let md = frontmatter({
      title: `${method.toUpperCase()} ${full}`,
      description: `${op.summary ?? op.operationId} : ${method.toUpperCase()} ${full}, API CloisonOS ${v.version}, paramètres, schémas, sécurité, exemples et erreurs.`,
      outline: [2, 3],
      head: head(v),
    });
    md += preview(v);
    md += `# ${mdText(op.summary ?? `${method.toUpperCase()} ${full}`)}\n\n`;
    md += `<div class="api-route">${methodBadge(method)}<code class="api-chemin">${esc(full)}</code></div>\n\n`;
    md += `<div class="api-description">${para(op.description)}<p class="api-meta">API ${esc(v.version)} · étiquette ${(op.tags ?? []).map(code).join(", ") || "aucune"} · ${code(`operationId: ${op.operationId}`)}${method === "get" ? ` · admet aussi ${code("HEAD")}` : ""}</p></div>\n\n`;

    md += `## Sécurité\n\n<div class="api-bloc">${securityHtml(spec, op)}</div>\n\n`;

    md += `## Paramètres\n\n`;
    md += params.length
      ? `<div class="api-schema"><ul class="api-arbre">${params.map((p) => item(spec, p.name, { ...resolve(spec, p.schema), description: p.description ?? resolve(spec, p.schema).description, $ref: undefined }, { required: !!p.required, where: LOCATIONS[p.in] ?? p.in })).join("")}</ul></div>\n\n`
      : `<p>Aucun paramètre ; tout paramètre de requête est refusé (${`<a href="${problemUrl("invalid_parameter")}">invalid_parameter</a>`}).</p>\n\n`;

    md += `## Corps de la requête\n\n`;
    let body;
    if (op.requestBody) {
      const rb = resolve(spec, op.requestBody);
      md += `<div class="api-bloc">${para(rb.description)}<p>${rb.required ? "Obligatoire" : "Facultatif"} ; ${Object.keys(rb.content ?? {}).map(code).join(", ")}.</p></div>\n\n`;
      const media = rb.content?.["application/json"];
      if (media?.schema) {
        md += `${schemaBlock(spec, media.schema)}\n\n`;
        body = checked(spec, media.schema, override.requete ?? example(spec, media.schema, hints), `${slug} : corps de la requête`);
      }
    } else md += `<p>Aucun.</p>\n\n`;

    md += `## Limites et opérations groupées\n\n${limitsHtml(spec, entry)}\n\n`;
    md += `## Exemple de requête\n\n${requestExample(spec, v, entry, hints, body)}`;

    md += `## Réponses\n\n`;
    const errorRows = [];
    for (const [status, resp0] of Object.entries(op.responses ?? {})) {
      const resp = resolve(spec, resp0);
      const st = Number(status);
      const respCodes = responseCodes(spec, resp);
      if (st >= 400) {
        for (const c of respCodes) {
          const p = codes.get(c) ?? fail(`${slug} : code ${c} sans variante Problem`);
          if (p.status !== st) fail(`${slug} : ${c} déclaré sous ${st} au lieu de ${p.status}`);
          errorRows.push([st, c, p.description]);
          allCodes.get(c).versions.find((x) => x.v === v).routes.push({ url, method, full, summary: op.summary });
        }
        continue;
      }
      md += `### ${status} ${mdText(statusText(st))}\n\n<div class="api-bloc">${para(resp.description)}`;
      const headers = Object.entries(resp.headers ?? {});
      if (headers.length) {
        md += `<p>En-têtes :</p><ul class="api-liste">${headers.map(([n, h]) => `<li>${code(n)} : ${esc(h.description ?? resolve(spec, h).description ?? "")}</li>`).join("")}</ul>`;
      }
      md += `</div>\n\n`;
      for (const [type, media] of Object.entries(resp.content ?? {})) {
        if (!media.schema) continue;
        md += `${schemaBlock(spec, media.schema)}\n\n`;
        const ex = checked(spec, media.schema, override.reponses?.[status] ?? example(spec, media.schema, hints), `${slug} : réponse ${status}`);
        md += `\`\`\`http [Exemple]\nHTTP/1.1 ${status} ${statusText(st)}\nContent-Type: ${type}\nCache-Control: no-store\n\n${json(ex)}\n\`\`\`\n\n`;
      }
      if (!resp.content) md += `<p>Aucun corps.</p>\n\n`;
    }
    for (const c of common) if (codes.has(c)) errorRows.push([codes.get(c).status, c, `${codes.get(c).description} Commune à toutes les routes.`]);

    md += `### Erreurs\n\n<p>Corps ${code("application/problem+json")} (RFC 9457) ; les clients ne lisent que ${code("code")} et le statut. Chaque code renvoie à sa page.</p>\n\n`;
    md += `<table class="api-erreurs"><thead><tr><th>Statut</th><th>Code</th><th>Sens</th></tr></thead><tbody>${errorRows
      .sort((a, b) => a[0] - b[0])
      .map(([st, c, d]) => `<tr><td><span class="${statusClass(st)}">${st}</span></td><td><a href="${problemUrl(c)}"><code>${esc(c)}</code></a></td><td>${esc(d)}</td></tr>`)
      .join("")}</tbody></table>\n`;

    write(join(OUT, v.version, "routes", `${slug}.md`), md);
    routeLinks.push({ entry, url });
  }

  // Page de la version.
  const tags = spec.tags ?? [];
  const byTag = new Map(tags.map((t) => [t.name, []]));
  for (const r of routeLinks) {
    const t = r.entry.op.tags?.[0] ?? "autres";
    if (!byTag.has(t)) byTag.set(t, []);
    byTag.get(t).push(r);
  }
  let md = frontmatter({
    title: `API ${v.version}`,
    description: `API CloisonOS ${v.version} : routes, sécurité, limites des corps, codes d'erreur et spécification OpenAPI téléchargeable, en lecture seule.`,
    head: head(v),
  });
  md += preview(v);
  md += `# ${mdText(spec.info.title)} ${mdText(v.version)}\n\n`;
  md += `<div class="api-description"><p><strong>${esc(spec.info.summary ?? "")}</strong></p>${para(spec.info.description)}</div>\n\n`;
  md += `## Révision\n\n| Élément | Valeur |\n|---|---|\n| Version | \`${v.version}\` |\n| Source | ${sourceLabel(v)} |\n| OpenAPI | ${spec.openapi} |\n| Empreinte SHA-256 | \`${v.sha256}\` |\n| Importée le | ${v.importe_le} |\n\n`;
  md += `<p class="api-telecharger"><a href="/api/${v.version}/openapi.json" download="cloisonos-api-${v.version}.json" target="_blank" rel="noopener">Télécharger la spécification (openapi.json)</a> : identique à celle de la source, sauf ${code("servers")}, ramené à l'adresse d'exemple fictive ${code(`https://${EXAMPLE_HOST}${base}`)}. L'appliance sert la sienne à ${code(`${base}/openapi.json`)}, après authentification.</p>\n\n`;
  md += `## Routes\n\n`;
  const groups = [];
  for (const [t, list] of byTag) {
    if (!list.length) continue;
    const tag = tags.find((x) => x.name === t);
    md += `### ${mdText(t)}\n\n${tag?.description ? `<p>${esc(tag.description)}</p>` : ""}<table class="api-routes"><tbody>${list
      .map((r) => `<tr><td>${methodBadge(r.entry.method)}</td><td><a href="${r.url}"><code>${esc(base + r.entry.path)}</code></a></td><td>${esc(r.entry.op.summary ?? "")}</td></tr>`)
      .join("")}</tbody></table>\n\n`;
    groups.push({ text: `${v.version} · ${t}`, collapsed: false, items: list.map((r) => ({ text: `${r.entry.method.toUpperCase()} ${esc(r.entry.path).replace(/\//g, "/<wbr>")}`, link: r.url })) });
  }
  md += `## Sécurité\n\n<ul class="api-liste">${Object.entries(spec.components?.securitySchemes ?? {})
    .map(([n, s]) => `<li><strong>${(SCHEME_LABELS[s.type] ?? (() => esc(n)))(s)}</strong> (${code(n)}) : ${esc(s.description ?? "")}</li>`)
    .join("")}</ul>\n\n`;
  const limits = spec["x-cloison-body-limits"];
  if (limits) {
    const L = { session: "session", object: "objet", bulk: "opération groupée", absolute: "plafond absolu" };
    md += `## Limites des corps\n\n<table><thead><tr><th>Cas</th><th>Limite</th></tr></thead><tbody>${Object.entries(limits)
      .map(([k, n]) => `<tr><td>${esc(L[k] ?? k)}</td><td>${esc(bytes(n))}</td></tr>`)
      .join("")}</tbody></table>\n\n`;
  }
  const bulkParams = Object.values(spec.components?.parameters ?? {}).filter((p) => p.in === "header");
  if (bulkParams.length) {
    md += `## En-têtes d'opération groupée\n\n<div class="api-schema"><ul class="api-arbre">${bulkParams.map((p) => item(spec, p.name, { ...resolve(spec, p.schema), description: p.description }, { where: "en-tête" })).join("")}</ul></div>\n\n`;
  }
  md += `## Erreurs\n\n<table class="api-erreurs"><thead><tr><th>Statut</th><th>Code</th><th>Sens</th></tr></thead><tbody>${[...codes.values()]
    .sort((a, b) => a.status - b.status)
    .map((p) => `<tr><td><span class="${statusClass(p.status)}">${p.status}</span></td><td><a href="${problemUrl(p.code)}"><code>${esc(p.code)}</code></a></td><td>${esc(p.description)}</td></tr>`)
    .join("")}</tbody></table>\n`;
  write(join(OUT, v.version, "index.md"), md);

  // Spécification publiée : servers ramené à l'adresse d'exemple fictive.
  const published = { ...spec, servers: [{ url: `https://${EXAMPLE_HOST}${base}`, description: "Adresse d'exemple fictive : remplacer appliance.example par l'adresse de votre appliance." }] };
  write(join(PUBLIC_OUT, v.version, "openapi.json"), `${json(published)}\n`);

  sidebar.push({ text: `API ${v.version}${v.apercu ? " (aperçu)" : ""}`, link: vUrl, items: groups });
}

// ---------------------------------------------------------------------------
// Base de connaissances des erreurs : une page par code (cible des type).

const anyPreview = (e) => e.versions.every((x) => x.v.apercu);
for (const [c, e] of allCodes) {
  const k = kb[c];
  const generic = e.type === "about:blank";
  const latest = e.versions.at(-1).v;
  const variant = latest.spec.components.schemas[`Problem.${c}`];
  const ex = { type: e.type, title: statusText(e.status), status: e.status, detail: k.exemple?.detail ?? e.description, code: c };
  if (k.exemple?.errors) ex.errors = k.exemple.errors;
  if (k.exemple?.max_bytes !== undefined) ex.max_bytes = k.exemple.max_bytes;
  checked(latest.spec, variant, ex, `erreur ${c}`);
  const headers = Object.entries(k.exemple?.entetes ?? {}).map(([n, val]) => `${n}: ${val}`);

  let md = frontmatter({
    title: `Erreur ${c} (${e.status})`,
    description: `Erreur ${c} de l'API CloisonOS, statut ${e.status} : ${k.titre}. Sens, informations renvoyées, causes courantes et conduite à tenir.`,
    outline: [2, 3],
    head: [...(anyPreview(e) ? [["meta", { name: "robots", content: "noindex" }]] : []), ...e.versions.map((x) => ["meta", { name: "cloison-api-spec", content: `${x.v.version} sha256:${x.v.sha256}` }])],
  });
  if (anyPreview(e)) md += preview(e.versions[0].v);
  md += `# ${mdText(k.titre)}\n\n`;
  md += `<div class="api-route"><span class="${statusClass(e.status)}">${e.status} ${esc(statusText(e.status))}</span><code class="api-chemin">${esc(c)}</code></div>\n\n`;
  md += `| Élément | Valeur |\n|---|---|\n| Code | \`${c}\` |\n| Statut HTTP | ${e.status} ${statusText(e.status)} |\n| \`type\` | \`${e.type}\`${generic ? " (erreur générique, sans page liée par l'API)" : ""} |\n| Versions de l'API | ${e.versions.map((x) => `[${x.v.version}](/api/${x.v.version}/)`).join(", ")} |\n\n`;
  md += `## Sens\n\n<div class="api-bloc">${para(e.description)}</div>\n\n`;
  md += `## Informations renvoyées\n\n${k.informations.map((s) => `- ${s}`).join("\n")}\n\n`;
  md += `## Causes courantes\n\n${k.causes.map((s) => `- ${s}`).join("\n")}\n\n`;
  md += `## Conduite à tenir\n\n### CLI\n\n${k.conduite.cli}\n\n### Interface web\n\n${k.conduite.web}\n\n### Automatisation\n\n${k.conduite.automatisation}\n\n`;
  md += `## Exemple\n\n\`\`\`http\nHTTP/1.1 ${e.status} ${statusText(e.status)}\nContent-Type: application/problem+json\nCache-Control: no-store\n${headers.map((h) => `${h}\n`).join("")}\n${json(ex)}\n\`\`\`\n\n`;
  md += `## Routes concernées\n\n`;
  for (const x of e.versions) {
    md += `<p><strong>API ${esc(x.v.version)}</strong>${x.common ? " : toutes les routes." : ""}</p>`;
    if (x.routes.length) md += `<table class="api-routes"><tbody>${x.routes.map((r) => `<tr><td>${methodBadge(r.method)}</td><td><a href="${r.url}"><code>${esc(r.full)}</code></a></td><td>${esc(r.summary ?? "")}</td></tr>`).join("")}</tbody></table>`;
    else if (!x.common) md += `<p>Aucune route ne la déclare.</p>`;
    md += `\n\n`;
  }
  write(join(OUT, "problemes", `${c}.md`), md);
}

if (allCodes.size) {
  const list = [...allCodes.values()].sort((a, b) => a.status - b.status || a.code.localeCompare(b.code));
  let md = frontmatter({
    title: "Codes d'erreur de l'API",
    description: "Base de connaissances des erreurs de l'API CloisonOS (RFC 9457) : une page par code, cible du champ type des réponses d'erreur.",
    head: list.some((e) => !anyPreview(e)) ? undefined : [["meta", { name: "robots", content: "noindex" }]],
  });
  if (list.every(anyPreview)) md += preview(list[0].versions[0].v);
  md += `# Codes d'erreur de l'API\n\n`;
  md += `<p>Toute erreur de l'API est un document ${code("application/problem+json")} (RFC 9457) portant un ${code("code")} stable, seul lu par les clients. Son champ ${code("type")} renvoie à la page du code ci-dessous (${code(`${PROBLEM_BASE}<code>`)}) ; ${code("about:blank")} pour les erreurs génériques, sans information complémentaire.</p>\n\n`;
  md += `<table class="api-erreurs"><thead><tr><th>Statut</th><th>Code</th><th>Erreur</th><th>Versions</th></tr></thead><tbody>${list
    .map((e) => `<tr><td><span class="${statusClass(e.status)}">${e.status}</span></td><td><a href="${problemUrl(e.code)}"><code>${esc(e.code)}</code></a></td><td>${esc(kb[e.code].titre)}</td><td>${e.versions.map((x) => esc(x.v.version)).join(", ")}</td></tr>`)
    .join("")}</tbody></table>\n`;
  write(join(OUT, "problemes", "index.md"), md);
  sidebar.push({
    text: "Codes d'erreur",
    link: "/api/problemes/",
    collapsed: true,
    items: list.map((e) => ({ text: `${e.status} ${e.code}`, link: problemUrl(e.code) })),
  });
}

// Accueil de l'API.
{
  let md = frontmatter({
    title: "Documentation de l'API",
    description: "Documentation en ligne de l'API de l'appliance CloisonOS, en lecture seule : versions, routes, schémas, sécurité et codes d'erreur.",
    head: versions.length && versions.every((v) => v.apercu) ? [["meta", { name: "robots", content: "noindex" }]] : undefined,
  });
  md += `# Documentation de l'API\n\n`;
  md += `L'appliance CloisonOS s'administre entièrement par son API : la CLI \`cloison\`, l'interface web, le provider OpenTofu et la collection Ansible en sont des clients. Cette documentation, produite depuis la spécification OpenAPI 3.1 de chaque version publiée, est la seule de l'API : l'appliance n'en sert aucune.\n\n`;
  md += `Elle est **en lecture seule** : des pages statiques, sans aucun appel vers une appliance. Les exemples emploient l'adresse fictive \`https://${EXAMPLE_HOST}\`, à remplacer par celle de votre appliance.\n\n`;
  md += `## Versions\n\n`;
  if (versions.length) {
    md += `| Version | Révision | Routes | Spécification |\n|---|---|---|---|\n`;
    for (const v of versions) {
      md += `| [${v.version}](/api/${v.version}/) | ${sourceLabel(v)} | ${operations(v.spec).length} | <a href="/api/${v.version}/openapi.json" download="cloisonos-api-${v.version}.json" target="_blank" rel="noopener">openapi.json</a> |\n`;
    }
    md += `\nChaque version garde ses pages et ses adresses (\`/api/v0/\`, puis \`/api/v1/\`…) ; une version publiée n'est jamais réécrite par la suivante.\n\n`;
    if (versions.some((v) => v.apercu)) md += `::: warning Aperçu\nLes versions marquées « aperçu » viennent de l'état courant d'une branche, pas d'une version publiée : elles ne servent qu'à la relecture et la construction publique du site les exclut.\n:::\n\n`;
  } else {
    md += `Aucune version de l'API n'est encore publiée : les pages de l'API paraîtront avec la première version de \`cloisonos\`.\n\n`;
  }
  if (allCodes.size) md += `## Erreurs\n\nChaque code d'erreur a sa page, cible du champ \`type\` des réponses d'erreur : [codes d'erreur de l'API](/api/problemes/).\n`;
  write(join(OUT, "index.md"), md);
}

write(
  join(GENERATED, "api.json"),
  `${json({ publication, sidebar: [{ text: "API", items: [{ text: "Accueil de l'API", link: "/api/" }] }, ...sidebar] })}\n`,
);
console.log(
  `API : ${versions.length} version(s)${publication ? " (construction publique, aperçus exclus)" : ""}, ` +
    `${versions.reduce((n, v) => n + operations(v.spec).length, 0)} route(s), ${allCodes.size} code(s) d'erreur`,
);
