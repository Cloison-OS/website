import { existsSync, readFileSync } from 'node:fs'
import { defineConfig, type DefaultTheme, type HeadConfig } from 'vitepress'

const github = 'https://github.com/Cloison-OS'
const site = 'https://cloison-os.fr'
const themeColor = '#0A1C40' // marine de la charte (docs/brand)

// Vérification Google Search Console : renseigner ici le jeton fourni par la
// Search Console (méthode « balise HTML », attribut content seul), ou le
// passer à la construction : GOOGLE_SITE_VERIFICATION=... npm run docs:build
// Vide = aucune balise émise.
const googleSiteVerification = process.env.GOOGLE_SITE_VERIFICATION ?? ''

// Barre latérale de la documentation de l'API, produite avec ses pages par
// scripts/api-pages.mjs (npm run api, lancé par docs:build et docs:dev).
const apiGenerated = new URL('./generated/api.json', import.meta.url)
const apiSidebar: DefaultTheme.SidebarItem[] = existsSync(apiGenerated)
  ? JSON.parse(readFileSync(apiGenerated, 'utf8')).sidebar
  : []

// Pages traduites : chemin français <-> chemin anglais (sans extension).
const translations: Record<string, string> = {
  '': 'en/',
  securite: 'en/security',
}

const descriptions = {
  fr: 'Distribution routeur/pare-feu souveraine dérivée de FreeBSD',
  en: 'Sovereign router/firewall distribution derived from FreeBSD',
}

// index.md -> /, securite.md -> /securite, en/index.md -> /en/ (cleanUrls).
const urlPath = (relativePath: string) =>
  relativePath.replace(/(^|\/)index\.md$/, '$1').replace(/\.md$/, '')

// Données structurées (schema.org) communes à toutes les pages.
const jsonLd = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Organization',
      '@id': `${site}/#organization`,
      name: 'CloisonOS',
      url: `${site}/`,
      logo: {
        '@type': 'ImageObject',
        url: `${site}/icon-512.png`,
        width: 512,
        height: 512,
      },
      sameAs: [github],
    },
    {
      '@type': 'WebSite',
      '@id': `${site}/#website`,
      name: 'CloisonOS',
      url: `${site}/`,
      description: descriptions.fr,
      inLanguage: ['fr-FR', 'en-GB'],
      publisher: { '@id': `${site}/#organization` },
    },
  ],
}

export default defineConfig({
  title: 'CloisonOS',
  lang: 'fr-FR',
  description: descriptions.fr,
  titleTemplate: ':title | CloisonOS',
  cleanUrls: true,
  lastUpdated: false,
  sitemap: { hostname: site },
  head: [
    ['meta', { name: 'referrer', content: 'no-referrer' }],
    ['meta', { name: 'theme-color', content: themeColor }],
    ['link', { rel: 'icon', href: '/favicon.ico', sizes: '48x48' }],
    ['link', { rel: 'icon', href: '/favicon.svg', type: 'image/svg+xml' }],
    ['link', { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' }],
    ['link', { rel: 'manifest', href: '/site.webmanifest' }],
    ['meta', { property: 'og:site_name', content: 'CloisonOS' }],
    ['meta', { property: 'og:type', content: 'website' }],
    ['meta', { property: 'og:image', content: `${site}/og-image.png` }],
    ['meta', { property: 'og:image:type', content: 'image/png' }],
    ['meta', { property: 'og:image:width', content: '1200' }],
    ['meta', { property: 'og:image:height', content: '630' }],
    ['meta', { property: 'og:image:alt', content: 'Logo CloisonOS' }],
    ['meta', { name: 'twitter:card', content: 'summary_large_image' }],
    ['meta', { name: 'twitter:image', content: `${site}/og-image.png` }],
    ['script', { type: 'application/ld+json' }, JSON.stringify(jsonLd)],
    ...(googleSiteVerification
      ? [['meta', { name: 'google-site-verification', content: googleSiteVerification }] as HeadConfig]
      : []),
  ],

  // Balises propres à chaque page : URL canonique, versions linguistiques,
  // Open Graph et Twitter Card.
  transformPageData(pageData, { siteConfig }) {
    const path = urlPath(pageData.relativePath)
    const url = `${site}/${path}`
    const en = path.startsWith('en/') || path === 'en'
    const fallback = en ? descriptions.en : descriptions.fr
    const description = pageData.frontmatter.description ?? fallback
    const title =
      pageData.frontmatter.titleTemplate === false
        ? pageData.title
        : `${pageData.title} | ${siteConfig.site.title}`

    const head: HeadConfig[] = [
      ['link', { rel: 'canonical', href: url }],
      ['meta', { property: 'og:url', content: url }],
      ['meta', { property: 'og:title', content: title }],
      ['meta', { property: 'og:description', content: description }],
      ['meta', { property: 'og:locale', content: en ? 'en_GB' : 'fr_FR' }],
      ['meta', { property: 'og:locale:alternate', content: en ? 'fr_FR' : 'en_GB' }],
      ['meta', { name: 'twitter:title', content: title }],
      ['meta', { name: 'twitter:description', content: description }],
    ]

    const fr = en ? Object.keys(translations).find((k) => translations[k] === path) : path
    if (fr !== undefined && translations[fr] !== undefined) {
      head.push(
        ['link', { rel: 'alternate', hreflang: 'fr', href: `${site}/${fr}` }],
        ['link', { rel: 'alternate', hreflang: 'en', href: `${site}/${translations[fr]}` }],
        ['link', { rel: 'alternate', hreflang: 'x-default', href: `${site}/${fr}` }],
      )
    }

    pageData.frontmatter.head ??= []
    pageData.frontmatter.head.push(...head)
  },

  // Page 404 (générée sans passer par transformPageData) : description
  // explicite et exclusion de l'index.
  transformHtml(code, id) {
    if (!id.endsWith('/404.html')) return
    return code.replace(
      '<meta name="description" content="Not Found">',
      '<meta name="description" content="Page introuvable sur le site de CloisonOS.">' +
        '<meta name="robots" content="noindex">',
    )
  },

  locales: {
    root: {
      label: 'Français',
      lang: 'fr-FR',
      description: descriptions.fr,
      themeConfig: {
        nav: [
          { text: 'API', link: '/api/', activeMatch: '^/api/' },
          { text: 'Sécurité', link: '/securite' },
          { text: 'Dépôts', link: github },
        ],
        footer: {
          message: 'Publié sous licence BSD-2-Clause.',
          copyright: '© 2026 Jonathan GENTILHOMME',
        },
        sidebar: { '/api/': apiSidebar },
        docFooter: { prev: 'Page précédente', next: 'Page suivante' },
        outline: { label: 'Sur cette page' },
        darkModeSwitchLabel: 'Apparence',
        returnToTopLabel: 'Retour en haut',
        langMenuLabel: 'Langue',
      },
    },
    en: {
      label: 'English',
      lang: 'en-GB',
      link: '/en/',
      description: descriptions.en,
      themeConfig: {
        nav: [
          // Documentation de l'API en français seulement (website#9).
          { text: 'API (in French)', link: '/api/' },
          { text: 'Security', link: '/en/security' },
          { text: 'Repositories', link: github },
        ],
        footer: {
          message: 'Released under the BSD-2-Clause licence.',
          copyright: '© 2026 Jonathan GENTILHOMME',
        },
      },
    },
  },

  themeConfig: {
    // Icône simplifiée (affichée à 24 px) ; alt vide : le nom du site suit
    // immédiatement en texte, l'image est décorative.
    logo: { src: '/favicon.svg', alt: '', width: 24, height: 24 },
    search: {
      provider: 'local',
      options: {
        locales: {
          root: {
            translations: {
              button: { buttonText: 'Rechercher', buttonAriaLabel: 'Rechercher' },
              modal: {
                displayDetails: 'Afficher la liste détaillée',
                resetButtonTitle: 'Effacer la recherche',
                backButtonTitle: 'Fermer la recherche',
                noResultsText: 'Aucun résultat pour',
                footer: { selectText: 'choisir', navigateText: 'naviguer', closeText: 'fermer' },
              },
            },
          },
        },
      },
    },
    // Le menu des langues mène à l'accueil de l'autre langue : les chemins
    // traduits diffèrent (securite, en/security) et l'API n'existe qu'en
    // français ; un lien vers le même chemin dans l'autre langue serait mort.
    i18nRouting: false,
    socialLinks: [{ icon: 'github', link: github }],
  },
})
