import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: { host:'127.0.0.1', port:5173, strictPort:true, headers:{'X-AutoClean-Dev':'1'} },
  resolve: { alias: { '@': new URL('./src',import.meta.url).pathname.replace(/^\/(?=[A-Za-z]:)/,'') } },
})
