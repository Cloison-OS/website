import { defineConfig } from 'vitepress'

const github = 'https://github.com/Cloison-OS'

export default defineConfig({
  title: 'CloisonOS',
  cleanUrls: true,
  lastUpdated: false,
  sitemap: { hostname: 'https://cloison-os.fr' },
  head: [
    ['meta', { name: 'referrer', content: 'no-referrer' }],
  ],

  locales: {
    root: {
      label: 'Français',
      lang: 'fr-FR',
      description: 'Distribution routeur/firewall souveraine dérivée de FreeBSD',
      themeConfig: {
        nav: [
          { text: 'Sécurité', link: '/securite' },
          { text: 'Dépôts', link: github },
        ],
        footer: {
          message: 'Publié sous licence BSD-2-Clause.',
          copyright: '© 2026 Jonathan GENTILHOMME',
        },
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
      description: 'Sovereign router/firewall distribution derived from FreeBSD',
      themeConfig: {
        nav: [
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
    search: { provider: 'local' },
    socialLinks: [{ icon: 'github', link: github }],
  },
})
