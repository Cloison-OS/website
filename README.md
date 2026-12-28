# website

Site public de CloisonOS : <https://cloison-os.fr>, généré avec [VitePress](https://vitepress.dev) et publié sur GitHub Pages.

## Développement

```sh
npm ci --ignore-scripts
npm run docs:dev      # serveur local
npm run docs:build    # site statique dans docs/.vitepress/dist
npm run check         # contrôles du site généré (voir ci-dessous)
npm run images        # régénère favicons, icônes et image Open Graph
```

Contenu en français à la racine de `docs/`, traduction anglaise sous `docs/en/`. Chaque page porte un `title` et une `description` uniques dans son frontmatter.

## Documentation de l'API

Pages de l'API (`/api/`) et base de connaissances des erreurs (`/api/problemes/<code>`, cible du champ `type` des erreurs RFC 9457), produites depuis la spécification OpenAPI de `cloisonos`, en lecture seule : pages statiques, aucun appel, aucun outil tiers (website#8, website#9).

- `api/versions.json` : versions documentées (étiquette ou aperçu, commit, empreinte SHA-256) ; `api/<version>/openapi.json` : la spécification importée, octet pour octet ; `api/<version>/exemples.json` : valeurs des exemples ; `api/problemes.json` : causes et conduite à tenir pour chaque code d'erreur.
- Import d'une version publiée : `npm run api:import -- --etiquette v0.1.0` (ou `-- --depot ../cloisonos --ref v0.1.0`, sans réseau). Un aperçu de l'état d'une branche (`-- --depot ../cloisonos --ref main --apercu`) est marqué sur chaque page et **exclu de la construction publique**.
- `npm run api` (lancé par `docs:dev` et `docs:build`, `scripts/api-pages.mjs`) produit `docs/api/`, `docs/public/api/<version>/openapi.json` (champ `servers` ramené à `https://appliance.example`) et la barre latérale : arborescence générée, non versionnée. Chaque exemple est vérifié contre son schéma ; un code d'erreur sans entrée dans `api/problemes.json` fait échouer la construction.
- Construction publique (workflow Pages) : `CLOISON_API_PUBLICATION=1`, versions publiées seulement.
- Adresses : `/api/` (accueil, versions), `/api/<version>/` (version, téléchargement de `openapi.json`), `/api/<version>/routes/<méthode>-<chemin>` (une page par route), `/api/problemes/<code>` (une page par code). Une version publiée garde ses adresses.

## Logo et images

Les SVG de `docs/public/` (`favicon.svg` : icône simplifiée, `logo.svg` : icône détaillée, `logo-horizontal.svg`) sont copiés de la charte (`docs/brand/svg` du dépôt `docs`). `npm run images` (`scripts/generate-images.mjs`, rendu par `@resvg/resvg-js`, dépendance de développement) en dérive `favicon.ico` (16, 32, 48 px), `apple-touch-icon.png` (180 px), `icon-192.png`, `icon-512.png` (manifeste `site.webmanifest`) et `og-image.png` (1200x630). Les fichiers produits sont versionnés : le build ne les régénère pas.

## Référencement

`docs/.vitepress/config.mts` émet pour chaque page : URL canonique, liens `hreflang` FR/EN, Open Graph, Twitter Card, données structurées JSON-LD (`Organization`, `WebSite`) et `theme-color`. Le plan du site (`sitemap.xml`) est généré au build ; `robots.txt` le référence.

Vérification Google Search Console : renseigner `googleSiteVerification` dans `config.mts`, ou définir `GOOGLE_SITE_VERIFICATION` au build ; la balise `google-site-verification` n'est émise que si la valeur est non vide.

## CI

`.github/workflows/ci.yml`, à chaque PR et sur `main` : signatures du registre npm (`npm audit signatures`), vulnérabilités critiques, build (échoue sur les liens internes morts), puis `npm run check` (fichiers attendus, favicons et dimensions des images, manifeste, et sur chaque page HTML : `lang`, titre et description uniques, canonique, Open Graph, JSON-LD lisible, `alt` sur les images, un seul `h1` ; documentation de l'API : une page par route et par code d'erreur des versions visées, produite depuis leur spécification (empreinte), aucune page en trop, `openapi.json` publié identique à la source hors `servers` ; liens internes et ancres de toutes les pages). Avant le build : `npm audit` (aucune vulnérabilité admise) et empreintes des spécifications importées, comparées à leur étiquette sur GitHub ; après : build et contrôles de la construction publique, sans les aperçus. Ce dernier échoue aussi quand `security.txt` expire dans moins de 30 jours : le renouveler (champ `Expires`, au plus un an).

## Publication

Chaque push sur `main` déclenche `.github/workflows/pages.yml` (construction publique : aucun aperçu de l'API). Les actions sont fixées par SHA.

## Licence

[BSD-2-Clause](LICENSE). Le nom CloisonOS et ses logos en sont exclus : voir [MARQUES.md](MARQUES.md).
