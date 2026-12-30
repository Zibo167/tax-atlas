import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  base: '/',
  plugins: [react(), tailwindcss()],
  build: {
    rolldownOptions: {
      output: {
        // Keep the reference corpus cacheable independently of UI changes.
        codeSplitting: {
          groups: [
            { name: 'knowledge', test: /data[/\\]knowledge[/\\]/ },
            { name: 'react', test: /node_modules[/\\](?:react|react-dom|scheduler)[/\\]/ },
          ],
        },
      },
    },
  },
})
