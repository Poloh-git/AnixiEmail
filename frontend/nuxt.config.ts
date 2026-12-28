export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  ssr: false,
  devtools: { enabled: false },
  css: ['@fontsource-variable/golos-text/index.css', '~/assets/style.css'],
  app: {
    head: {
      title: 'AnixiEmail',
      htmlAttrs: { lang: 'ru' },
      link: [
        { rel: 'icon', href: '/mark.svg', type: 'image/svg+xml' },
        { rel: 'preload', as: 'image', href: '/coast.webp' }
      ]
    }
  },
  nitro: {
    devProxy: { '/api': { target: 'http://127.0.0.1:3001/api' } }
  }
})
