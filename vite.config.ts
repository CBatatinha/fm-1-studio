import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  base: './',
  plugins: [
    react(),
    tailwind(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'FM-1 Studio',
        short_name: 'FM-1 Studio',
        start_url: './',
        display: 'standalone',
        theme_color: '#151517',
        background_color: '#151517',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          {
            src: 'icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable',
          },
        ],
      },
      workbox: { globPatterns: ['**/*.{html,js,css,json,png,svg,md}'] },
    }),
  ],
})
