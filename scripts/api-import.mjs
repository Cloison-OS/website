// Import de la spécification OpenAPI d'une version de l'API (dépôt cloisonos)
// dans api/<version>/openapi.json, et mise à jour du manifeste api/versions.json.
// Node seulement, aucune dépendance.
//
// La documentation publiée vient d'une version publiée de cloisonos : une
// étiquette, jamais l'état courant de main (website#9). Usage :
//
//   node scripts/api-import.mjs --etiquette v0.1.0
//       télécharge apispec/openapi.json de l'étiquette sur GitHub ;
//   node scripts/api-import.mjs --depot ../cloisonos --ref v0.1.0
//       le lit dans un clone local (git show), sans réseau ;
//   node scripts/api-import.mjs --depot ../cloisonos --ref main --apercu
//       aperçu d'une version non publiée : marqué comme tel dans le
//       manifeste, affiché sur chaque page et exclu de la construction
//       publique (CLOISON_API_PUBLICATION=1, workflow Pages) ;
//   node scripts/api-import.mjs --verifier [--en-ligne]
//       contrôle les empreintes des fichiers importés et, avec --en-ligne,
//       que le fichier de chaque étiquette est identique à celui de GitHub.
//
// La version (v0, v1…) est lue dans info.version de la spécification.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { parseArgs } from "node:util";
import { API_DIR, MANIFEST, loadManifest, sha256 } from "./api/lib.mjs";

const REPO = "Cloison-OS/cloisonos";
const SPEC_PATH = "apispec/openapi.json";
const raw = (tag) => `https://raw.githubusercontent.com/${REPO}/refs/tags/${encodeURIComponent(tag)}/${SPEC_PATH}`;

const { values: opt } = parseArgs({
  options: {
    etiquette: { type: "string" },
    depot: { type: "string" },
    ref: { type: "string" },
    apercu: { type: "boolean", default: false },
    verifier: { type: "boolean", default: false },
    "en-ligne": { type: "boolean", default: false },
  },
});

const die = (m) => {
  console.error(`::error::${m}`);
  process.exit(1);
};

const fetchTag = async (tag) => {
  const r = await fetch(raw(tag), { redirect: "error" });
  if (!r.ok) die(`${raw(tag)} : HTTP ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
};

if (opt.verifier) {
  const manifest = loadManifest();
  let n = 0;
  for (const v of manifest.versions) {
    const file = readFileSync(join(API_DIR, v.fichier));
    if (sha256(file) !== v.sha256) die(`${v.fichier} : empreinte différente du manifeste`);
    if (opt["en-ligne"] && v.source.etiquette) {
      const remote = await fetchTag(v.source.etiquette);
      if (sha256(remote) !== v.sha256) die(`${v.version} : ${v.fichier} diffère du fichier de l'étiquette ${v.source.etiquette}`);
      n++;
    }
  }
  console.log(`spécifications importées conformes au manifeste (${manifest.versions.length} version(s) ; ${n} comparée(s) à leur étiquette)`);
  process.exit(0);
}

let data, source;
if (opt.etiquette) {
  if (opt.depot || opt.ref || opt.apercu) die("--etiquette exclut --depot, --ref et --apercu");
  data = await fetchTag(opt.etiquette);
  source = { depot: REPO, chemin: SPEC_PATH, etiquette: opt.etiquette, reference: opt.etiquette, commit: null };
} else if (opt.depot && opt.ref) {
  const git = (...a) => execFileSync("git", ["-C", opt.depot, ...a], { maxBuffer: 16 << 20 });
  const commit = git("rev-parse", "--verify", `${opt.ref}^{commit}`).toString().trim();
  let tag = null;
  try {
    git("rev-parse", "--verify", "--quiet", `refs/tags/${opt.ref}`);
    tag = opt.ref;
  } catch {
    tag = null;
  }
  if (!tag && !opt.apercu) die(`${opt.ref} n'est pas une étiquette : seule une version publiée se documente (--apercu pour un aperçu local)`);
  if (tag && opt.apercu) die("--apercu est réservé à une référence qui n'est pas une étiquette");
  data = git("show", `${commit}:${SPEC_PATH}`);
  source = { depot: REPO, chemin: SPEC_PATH, etiquette: tag, reference: opt.ref, commit };
} else {
  die("indiquer --etiquette, ou --depot et --ref (voir l'en-tête du script)");
}

let spec;
try {
  spec = JSON.parse(data.toString("utf8"));
} catch (e) {
  die(`spécification illisible : ${e.message}`);
}
if (!/^3\.1\.\d+$/.test(spec.openapi ?? "")) die(`OpenAPI 3.1 attendu, reçu ${spec.openapi}`);
const version = spec.info?.version;
if (!/^v\d+$/.test(version ?? "")) die(`info.version illisible (${version}) : v0, v1… attendu`);

const fichier = `${version}/openapi.json`;
mkdirSync(dirname(join(API_DIR, fichier)), { recursive: true });
writeFileSync(join(API_DIR, fichier), data);

const manifest = loadManifest({ allowMissing: true });
const entry = {
  version,
  fichier,
  sha256: createHash("sha256").update(data).digest("hex"),
  source,
  apercu: opt.apercu,
  importe_le: new Date().toISOString().slice(0, 10),
};
manifest.versions = [...manifest.versions.filter((v) => v.version !== version), entry].sort(
  (a, b) => Number(a.version.slice(1)) - Number(b.version.slice(1)),
);
writeFileSync(MANIFEST, `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`${version} importée depuis ${source.etiquette ?? `${source.reference} (aperçu)`}${source.commit ? ` @ ${source.commit.slice(0, 12)}` : ""} : ${fichier}`);
