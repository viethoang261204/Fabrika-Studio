import fs from 'node:fs'
import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

const root = path.resolve(import.meta.dirname, 'src')

// Chép thư mục media (icon, âm thanh) của scratch-blocks vào public để workspace dùng.
fs.cpSync(
  path.resolve(import.meta.dirname, 'node_modules/scratch-blocks/media'),
  path.join(root, 'public/scratch-media'),
  { recursive: true },
)

export default defineConfig({
  root,
  base: './',
  plugins: [tailwindcss()],
  build: {
    outDir: path.resolve(import.meta.dirname, 'dist'),
    emptyOutDir: true,
    chunkSizeWarningLimit: 4000,
  },
})
