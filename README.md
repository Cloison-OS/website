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

## Logo et images

Les SVG de `docs/public/` (`favicon.svg` : icône simplifiée, `logo.svg` : icône détaillée, `logo-horizontal.svg`) sont copiés de la charte (`docs/brand/svg` du dépôt `docs`). `npm run images` (`scripts/generate-images.mjs`, rendu par `@resvg/resvg-js`, dépendance de développement) en dérive `favicon.ico` (16, 32, 48 px), `apple-touch-icon.png` (180 px), `icon-192.png`, `icon-512.png` (manifeste `site.webmanifest`) et `og-image.png` (1200x630). Les fichiers produits sont versionnés : le build ne les régénère pas.

## Référencement

`docs/.vitepress/config.mts` émet pour chaque page : URL canonique, liens `hreflang` FR/EN, Open Graph, Twitter Card, données structurées JSON-LD (`Organization`, `WebSite`) et `theme-color`. Le plan du site (`sitemap.xml`) est généré au build ; `robots.txt` le référence.

Vérification Google Search Console : renseigner `googleSiteVerification` dans `config.mts`, ou définir `GOOGLE_SITE_VERIFICATION` au build ; la balise `google-site-verification` n'est émise que si la valeur est non vide.

## CI

`.github/workflows/ci.yml`, à chaque PR et sur `main` : signatures du registre npm (`npm audit signatures`), vulnérabilités critiques, build (échoue sur les liens internes morts), puis `npm run check` (fichiers attendus, favicons et dimensions des images, manifeste, et sur chaque page HTML : `lang`, titre et description uniques, canonique, Open Graph, JSON-LD lisible, `alt` sur les images, un seul `h1`). Ce dernier échoue aussi quand `security.txt` expire dans moins de 30 jours : le renouveler (champ `Expires`, au plus un an).

## Publication

Chaque push sur `main` déclenche `.github/workflows/pages.yml`. Les actions sont fixées par SHA.

## Licence

[BSD-2-Clause](LICENSE).
