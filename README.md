# website

Site public de CloisonOS : <https://cloison-os.fr>, généré avec [VitePress](https://vitepress.dev) et publié sur GitHub Pages.

## Développement

```sh
npm ci --ignore-scripts
npm run docs:dev      # serveur local
npm run docs:build    # site statique dans docs/.vitepress/dist
npm run check         # contrôles du site généré (pages, security.txt, robots.txt, sitemap)
```

Contenu en français à la racine de `docs/`, traduction anglaise sous `docs/en/`.

## CI

`.github/workflows/ci.yml`, à chaque PR et sur `main` : signatures du registre npm (`npm audit signatures`), vulnérabilités critiques, build (échoue sur les liens internes morts), puis `npm run check`. Ce dernier échoue aussi quand `security.txt` expire dans moins de 30 jours : le renouveler (champ `Expires`, au plus un an).

## Publication

Chaque push sur `main` déclenche `.github/workflows/pages.yml`. Les actions sont fixées par SHA.

## Licence

[BSD-2-Clause](LICENSE).
