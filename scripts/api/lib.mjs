// Fonctions communes au générateur des pages de l'API (scripts/api-pages.mjs),
// à son import (scripts/api-import.mjs) et aux contrôles du site
// (scripts/check-site.mjs). Node seulement, aucune dépendance.
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { STATUS_CODES } from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
export const API_DIR = join(ROOT, "api");
export const MANIFEST = join(API_DIR, "versions.json");
export const SITE = "https://cloison-os.fr";
// Base des URI des erreurs : la valeur de type (RFC 9457) émise par l'API.
export const PROBLEM_BASE = `${SITE}/api/problemes/`;
// Seule adresse publiée dans servers : fictive (website#9).
export const EXAMPLE_HOST = "appliance.example";

export const sha256 = (b) => createHash("sha256").update(b).digest("hex");

// Construction publique : variable CLOISON_API_PUBLICATION=1 (workflow Pages)
// ou option --publication. Les aperçus (versions non publiées) en sont exclus.
export const isPublication = (argv = process.argv) =>
  argv.includes("--publication") || process.env.CLOISON_API_PUBLICATION === "1";

export function loadManifest({ allowMissing = false } = {}) {
  if (!existsSync(MANIFEST)) {
    if (allowMissing) return { versions: [] };
    throw new Error(`${MANIFEST} absent : importer une version (scripts/api-import.mjs)`);
  }
  const m = JSON.parse(readFileSync(MANIFEST, "utf8"));
  if (!Array.isArray(m.versions)) throw new Error("api/versions.json : tableau versions attendu");
  return m;
}

// Versions documentées par une construction, avec leur spécification lue et
// vérifiée (empreinte du manifeste).
export function loadVersions({ publication = isPublication() } = {}) {
  const manifest = loadManifest();
  return manifest.versions
    .filter((v) => !(publication && v.apercu))
    .map((v) => {
      const bytes = readFileSync(join(API_DIR, v.fichier));
      if (sha256(bytes) !== v.sha256) throw new Error(`${v.fichier} : empreinte différente de api/versions.json`);
      const spec = JSON.parse(bytes.toString("utf8"));
      if (spec.info?.version !== v.version) throw new Error(`${v.fichier} : info.version ${spec.info?.version} au lieu de ${v.version}`);
      return { ...v, spec };
    });
}

// ---------------------------------------------------------------------------
// Lecture de la spécification.

export const METHODS = ["get", "put", "post", "delete", "options", "head", "patch", "trace"];

export function resolve(spec, node) {
  let n = node;
  const seen = new Set();
  while (n && typeof n.$ref === "string") {
    if (seen.has(n.$ref)) throw new Error(`$ref circulaire : ${n.$ref}`);
    seen.add(n.$ref);
    if (!n.$ref.startsWith("#/")) throw new Error(`$ref externe non pris en charge : ${n.$ref}`);
    const target = n.$ref
      .slice(2)
      .split("/")
      .map((s) => s.replace(/~1/g, "/").replace(/~0/g, "~"))
      .reduce((o, k) => o?.[k], spec);
    if (target === undefined) throw new Error(`$ref introuvable : ${n.$ref}`);
    // OpenAPI 3.1 : description et summary voisins d'un $ref l'emportent.
    const { $ref, ...siblings } = n;
    n = Object.keys(siblings).length ? { ...target, ...siblings, $ref: target.$ref } : target;
    if (n.$ref === undefined) delete n.$ref;
  }
  return n;
}

export const refName = (node) => (typeof node?.$ref === "string" ? node.$ref.split("/").pop() : null);

// Page d'une route : /api/<version>/routes/<méthode>-<chemin>, par exemple
// GET /enclaves/{enclave}/automatic -> get-enclaves-enclave-automatic.
export const routeSlug = (method, path) =>
  [method, ...path.split("/").filter(Boolean).map((s) => s.replace(/[{}]/g, "").replace(/[^A-Za-z0-9]+/g, "-"))]
    .join("-")
    .toLowerCase();

export function operations(spec) {
  const out = [];
  const seen = new Map();
  for (const [path, item] of Object.entries(spec.paths ?? {})) {
    for (const method of METHODS) {
      const op = item[method];
      if (!op) continue;
      const slug = routeSlug(method, path);
      if (seen.has(slug)) throw new Error(`deux routes pour une même page (${slug}) : ${seen.get(slug)} et ${method.toUpperCase()} ${path}`);
      seen.set(slug, `${method.toUpperCase()} ${path}`);
      const params = [...(item.parameters ?? []), ...(op.parameters ?? [])].map((p) => resolve(spec, p));
      out.push({ method, path, op, slug, params });
    }
  }
  return out;
}

// Codes d'erreur d'une version : variantes Problem.<code> (statut et type en
// const), et énumération du champ code. Échoue sur toute incohérence.
export function problems(spec) {
  const schemas = spec.components?.schemas ?? {};
  const enumCodes = resolve(spec, schemas.Problem)?.properties?.code?.enum ?? [];
  const out = new Map();
  for (const [name, schema] of Object.entries(schemas)) {
    if (!name.startsWith("Problem.")) continue;
    const code = name.slice("Problem.".length);
    const props = Object.assign({}, ...(schema.allOf ?? []).map((s) => resolve(spec, s).properties ?? {}));
    const c = props.code?.const;
    const status = props.status?.const;
    const type = props.type?.const;
    if (c !== code) throw new Error(`${name} : code ${c} au lieu de ${code}`);
    if (!Number.isInteger(status)) throw new Error(`${name} : statut absent`);
    if (type !== "about:blank" && type !== `${PROBLEM_BASE}${code}`) {
      throw new Error(`${name} : type ${type} hors de la base ${PROBLEM_BASE} (écart à caler entre l'API et le site)`);
    }
    out.set(code, { code, status, type, schemaName: name, schema, description: schema.description ?? "" });
  }
  for (const c of enumCodes) if (!out.has(c)) throw new Error(`code ${c} énuméré sans variante Problem.${c}`);
  for (const c of out.keys()) if (!enumCodes.includes(c)) throw new Error(`Problem.${c} absent de l'énumération de Problem.code`);
  return out;
}

// Codes d'erreur d'une réponse (schéma direct ou oneOf/anyOf de variantes).
export function responseCodes(spec, response) {
  const r = resolve(spec, response);
  const codes = [];
  for (const media of Object.values(r.content ?? {})) {
    const s = media.schema;
    for (const alt of s?.oneOf ?? s?.anyOf ?? [s]) {
      const n = refName(alt);
      if (n?.startsWith("Problem.")) codes.push(n.slice("Problem.".length));
    }
  }
  return codes;
}

export const statusText = (s) => STATUS_CODES[s] ?? "";

// ---------------------------------------------------------------------------
// Validation (sous-ensemble de JSON Schema 2020-12 employé par la
// spécification) : sert à vérifier que chaque exemple publié est conforme.

const FORMATS = {
  uuid: /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/,
  "date-time": /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/,
  uri: /^[A-Za-z][A-Za-z0-9+.-]*:\S+$/,
};

const typeOf = (v) => (v === null ? "null" : Array.isArray(v) ? "array" : Number.isInteger(v) ? "integer" : typeof v);

export function validate(spec, schema, value, where = "#") {
  const s = resolve(spec, schema);
  const errs = [];
  const err = (m) => errs.push(`${where} : ${m}`);
  if (s === true || s === undefined) return errs;
  if (s === false) return [`${where} : aucune valeur admise`];
  if (s.type) {
    const types = [s.type].flat();
    const t = typeOf(value);
    if (!types.includes(t) && !(t === "integer" && types.includes("number"))) err(`type ${t} au lieu de ${types.join("|")}`);
  }
  if ("const" in s && JSON.stringify(s.const) !== JSON.stringify(value)) err(`valeur différente de ${JSON.stringify(s.const)}`);
  if (s.enum && !s.enum.some((e) => JSON.stringify(e) === JSON.stringify(value))) err(`valeur hors énumération`);
  if (typeof value === "string") {
    const len = [...value].length;
    if (s.minLength !== undefined && len < s.minLength) err(`moins de ${s.minLength} caractères`);
    if (s.maxLength !== undefined && len > s.maxLength) err(`plus de ${s.maxLength} caractères`);
    if (s.pattern && !new RegExp(s.pattern, "u").test(value)) err(`motif ${s.pattern} non respecté`);
    if (s.format && FORMATS[s.format] && !FORMATS[s.format].test(value)) err(`format ${s.format} non respecté`);
  }
  if (typeof value === "number") {
    if (s.minimum !== undefined && value < s.minimum) err(`inférieur à ${s.minimum}`);
    if (s.maximum !== undefined && value > s.maximum) err(`supérieur à ${s.maximum}`);
  }
  if (Array.isArray(value)) {
    if (s.maxItems !== undefined && value.length > s.maxItems) err(`plus de ${s.maxItems} éléments`);
    if (s.minItems !== undefined && value.length < s.minItems) err(`moins de ${s.minItems} éléments`);
    if (s.items) value.forEach((v, i) => errs.push(...validate(spec, s.items, v, `${where}/${i}`)));
  }
  if (typeOf(value) === "object") {
    for (const r of s.required ?? []) if (!(r in value)) err(`champ ${r} obligatoire absent`);
    for (const [k, v] of Object.entries(value)) {
      if (s.properties?.[k]) errs.push(...validate(spec, s.properties[k], v, `${where}/${k}`));
      else if (s.additionalProperties === false && !inAllOf(spec, s, k)) err(`champ ${k} non prévu`);
    }
  }
  for (const sub of s.allOf ?? []) errs.push(...validate(spec, sub, value, where));
  if (s.anyOf && !s.anyOf.some((sub) => validate(spec, sub, value, where).length === 0)) err("aucune forme de anyOf");
  if (s.oneOf) {
    const n = s.oneOf.filter((sub) => validate(spec, sub, value, where).length === 0).length;
    if (n !== 1) err(`${n} formes de oneOf au lieu d'une`);
  }
  if (s.not && validate(spec, s.not, value, where).length === 0) err("valeur exclue (not)");
  return errs;
}

// Un champ déclaré par une autre branche d'allOf n'est pas « inconnu ».
const inAllOf = (spec, s, k) => (s.allOf ?? []).some((sub) => resolve(spec, sub).properties?.[k]);

// ---------------------------------------------------------------------------
// Exemples : valeur conforme au schéma, tirée de const, puis des indications
// (api/<version>/exemples.json : par « Schéma.champ » puis par « champ »),
// sinon d'enum, du format, du motif et des bornes. Le générateur vérifie chaque
// exemple par validate() : un exemple non conforme fait échouer la construction.

const PATTERN_SAMPLES = [
  [/^\^\[A-Za-z0-9_-\]\{(\d+)\}\$$/, (n) => "q3Zr8VwXk2pLm9TfYb4Hc7NdJs6GeA1uKo5RiWx0E_-".slice(0, Number(n)).padEnd(Number(n), "a")],
  [/^\^#\(\/\.\*\)\?\$$/, () => "#/transport"],
];

export function example(spec, schema, hints = {}, ctx = {}) {
  const s = resolve(spec, schema);
  const name = refName(schema) ?? ctx.schemaName;
  const key = ctx.prop && ctx.parent ? `${ctx.parent}.${ctx.prop}` : null;
  if ("const" in s) return s.const;
  if (key && key in hints) return structuredClone(hints[key]);
  if (ctx.prop && ctx.prop in hints) return structuredClone(hints[ctx.prop]);
  if (s.examples?.length) return structuredClone(s.examples[0]);
  if (s.enum) return s.enum[0];
  if (s.default !== undefined) return s.default;
  if (s.allOf) {
    const merged = s.allOf.map((sub) => resolve(spec, sub));
    const base = merged.find((m) => m.type === "object") ?? {};
    const props = {};
    for (const m of merged) for (const [k, v] of Object.entries(m.properties ?? {})) props[k] = { ...resolve(spec, props[k] ?? {}), ...v };
    const required = [...new Set(merged.flatMap((m) => m.required ?? []))];
    return example(spec, { ...base, properties: props, required, allOf: undefined }, hints, { schemaName: refName(s.allOf[0]) ?? name, ...ctx });
  }
  if (s.oneOf || s.anyOf) {
    // Première forme, complétée par ce que porte le schéma englobant (type…).
    const { oneOf, anyOf, ...outer } = s;
    return example(spec, { ...outer, ...resolve(spec, (oneOf ?? anyOf)[0]) }, hints, ctx);
  }
  const type = [s.type].flat()[0];
  if (type === "object") {
    const out = {};
    for (const [k, v] of Object.entries(s.properties ?? {})) {
      const required = (s.required ?? []).includes(k);
      const hk = `${name}.${k}`;
      if (hints[hk] === null && !required) continue; // champ facultatif omis
      out[k] = example(spec, v, hints, { prop: k, parent: name });
    }
    return out;
  }
  if (type === "array") {
    if (!s.items) return [];
    return [example(spec, s.items, hints, { ...ctx, schemaName: refName(s.items) })];
  }
  if (type === "integer" || type === "number") {
    if (s.minimum !== undefined && s.minimum > 0) return s.minimum;
    if (s.maximum !== undefined && s.maximum < 1) return s.maximum;
    return 1;
  }
  if (type === "boolean") return true;
  if (type === "string") {
    if (s.format === "uuid") return "019b59e8-2c41-7e82-8a19-3c7b5d0f2a41";
    if (s.format === "date-time") return "2026-12-27T09:41:07Z";
    if (s.format === "uri") return "https://appliance.example/";
    for (const [re, f] of PATTERN_SAMPLES) {
      const m = s.pattern?.match(re);
      if (m) return f(...m.slice(1));
    }
    return "texte".padEnd(s.minLength ?? 0, "x");
  }
  return null;
}

// ---------------------------------------------------------------------------
// Échappement : HTML (contenu et attributs), et accolades pour que Vue
// n'interprète rien du texte de la spécification ({{ … }}).

export const esc = (s) =>
  String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
    .replace(/\{/g, "&#123;")
    .replace(/\}/g, "&#125;");

// Texte d'un titre Markdown : caractères actifs neutralisés.
export const mdText = (s) => String(s).replace(/([\\`*_[\]<>{}#|!~])/g, "\\$1");
