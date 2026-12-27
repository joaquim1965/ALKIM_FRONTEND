// vite.config.js

import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';

// El icono de ALKIM (A blanca sobre rojo) es solo para producción. En desarrollo
// (`npm run dev`) se deja el de Vite, para distinguir de un vistazo la pestaña
// local de la de app.alkim.es (27/09/2026).
const iconoSoloEnProduccion = {
  name: 'icono-solo-en-produccion',
  apply: 'serve',
  transformIndexHtml: (html) => html
    .replace('href="/favicon.svg"', 'href="/vite.svg"')
    .replace(/\s*<link rel="apple-touch-icon"[^>]*>/, ''),
};

export default defineConfig(({ mode, command }) => {
  // Carga las variables de entorno
  const env = loadEnv(mode, process.cwd());

  // Los certificados solo existen en el PC y solo los necesita el servidor de
  // desarrollo (`serve`). En `vite build` (Vercel) no se leen: antes fallaba con
  // ENOENT './certificates/localhost.key' al tener VITE_HTTPS=true (23/11/2026).
  const isHttps = env.VITE_HTTPS === 'true' && command === 'serve';
  const host = env.VITE_HOST;
  const port = env.VITE_PORT;

  // Configuración HTTPS
  const httpsConfig = isHttps
    ? {
        key: fs.readFileSync('./certificates/localhost.key'), // Ruta al archivo .key
        cert: fs.readFileSync('./certificates/localhost.crt'), // Ruta al archivo .crt
      }
    : false;

  // Devuelve la configuración final basada en el entorno
  return {
    plugins: [react(), iconoSoloEnProduccion],
    server: {
      https: httpsConfig,
      port,
      host,
      strictPort: true, // Fija el puerto para evitar cambios automáticos
      // Acceso desde fuera por el túnel de Cloudflare (03/12/2026): dev.alkim.es → este servidor
      // (localhost:4430). Vite bloquea los nombres que no conoce; el acceso lo controla Cloudflare
      // Access (solo los correos autorizados). La recarga en caliente va por wss://dev.alkim.es.
      allowedHosts: ['dev.alkim.es'],
      // ⚠ Cada familia de rutas del backend necesita SU línea aquí.
      //
      // Lo que no esté en esta lista no llega al backend: se lo queda el
      // servidor de desarrollo y devuelve el index.html de la aplicación. Como
      // eso no es JSON, la pantalla que llamaba se queda sin datos y sin poder
      // decir por qué — que es lo que pasó con `/situacion`, y costó tres
      // diagnósticos equivocados (26/08/2026).
      proxy: {
        '^/situacion(/|\\?|$)': { target: 'https://localhost:3000', secure: false, changeOrigin: true },
        '^/auth(/|\\?|$)': { target: 'https://localhost:3000', secure: false, changeOrigin: true },
        '^/i18n(/|\\?|$)': { target: 'https://localhost:3000', secure: false, changeOrigin: true },
        '^/api(/|\\?|$)': { target: 'https://localhost:3000', secure: false, changeOrigin: true },
        '^/sql(/|\\?|$)': { target: 'https://localhost:3000', secure: false, changeOrigin: true },
        '^/users(/|\\?|$)': { target: 'https://localhost:3000', secure: false, changeOrigin: true },
        '^/tables(/|\\?|$)': { target: 'https://localhost:3000', secure: false, changeOrigin: true },
        '^/theme(/|\\?|$)': { target: 'https://localhost:3000', secure: false, changeOrigin: true },
        '^/bancos(/|\\?|$)': { target: 'https://localhost:3000', secure: false, changeOrigin: true },
        '^/gestion-bancos(/|\\?|$)': { target: 'https://localhost:3000', secure: false, changeOrigin: true },
        '^/permissions(/|\\?|$)': { target: 'https://localhost:3000', secure: false, changeOrigin: true },
        '^/crawler(/|\\?|$)': { target: 'https://localhost:3000', secure: false, changeOrigin: true },
        '^/health(/|\\?|$)': { target: 'https://localhost:3000', secure: false, changeOrigin: true },
        '^/companies(/|\\?|$)': { target: 'https://localhost:3000', secure: false, changeOrigin: true },
        '^/files(/|\\?|$)':  { target: 'https://localhost:3000', secure: false, changeOrigin: true },
        // API de Fiscalidad. No «/fiscalidad»: esa es la ruta de la pantalla.
        '^/fiscal(/|\\?|$)': { target: 'https://localhost:3000', secure: false, changeOrigin: true },
        // Tareas programadas (27/09/2026). La pantalla es «/sistema/tareas».
        '^/tareas(/|\\?|$)': { target: 'https://localhost:3000', secure: false, changeOrigin: true },
        // Calendario (04/10/2026). La pantalla es «/gestion/calendario».
        '^/calendario(/|\\?|$)': { target: 'https://localhost:3000', secure: false, changeOrigin: true },
        // Cartera y Terceros (04/10/2026): faltaban y en local no llegaban al backend.
        '^/propiedades(/|\\?|$)': { target: 'https://localhost:3000', secure: false, changeOrigin: true },
        // Firmas (19/12/2026). No choca con la página /firmar.
        '^/firmas(/|\\?|$)': { target: 'https://localhost:3000', secure: false, changeOrigin: true },
        '^/recibos(/|\\?|$)': { target: 'https://localhost:3000', secure: false, changeOrigin: true },
        // Recibos del banco (23/12/2026). La pantalla es «/tesoreria/recibos-banco»; «/recibos» no lo cubre (va con «-banco»).
        '^/recibos-banco(/|\\?|$)': { target: 'https://localhost:3000', secure: false, changeOrigin: true },
        // Beneficio anual (22/12/2026). La pantalla es «/conta/beneficio».
        '^/beneficio(/|\\?|$)': { target: 'https://localhost:3000', secure: false, changeOrigin: true },
        // Suministros de las propiedades (21/12/2026). La pantalla es «/cartera/suministros».
        '^/suministros(/|\\?|$)': { target: 'https://localhost:3000', secure: false, changeOrigin: true },
        // Conciliaciones (13/12/2026). La pantalla es «/tesoreria/conciliaciones».
        '^/conciliaciones(/|\\?|$)': { target: 'https://localhost:3000', secure: false, changeOrigin: true },
        '^/terceros(/|\\?|$)': { target: 'https://localhost:3000', secure: false, changeOrigin: true },
        '^/avisos(/|\\?|$)': { target: 'https://localhost:3000', secure: false, changeOrigin: true },
        // Proveedores de IA (05/10/2026). La pantalla es «/sistema/ia».
        '^/ia(/|\\?|$)': { target: 'https://localhost:3000', secure: false, changeOrigin: true },
        // Asistente de IA (24/12/2026).
        '^/asistente(/|\\?|$)': { target: 'https://localhost:3000', secure: false, changeOrigin: true },
        // Parámetros del sistema (01/11/2026). La pantalla es «/aux/parametros».
        '^/parametros-sistema(/|\\?|$)': { target: 'https://localhost:3000', secure: false, changeOrigin: true }
      }
    },
    build: {
      outDir: mode === 'production' ? 'dist' : 'dev-dist', // Diferente carpeta de salida según el entorno
      // noVNC (pantalla remota para grabar guiones) usa `await` de primer nivel,
      // que necesita es2022. Lo soportan todos los navegadores actuales (27/09/2026).
      target: 'es2022',
    },
    optimizeDeps: {
      exclude: ['lucide-react'], // Exclusión de dependencias específicas
      // Vite 8 (27/12/2026) ya no usa esbuild para las dependencias: quitado esbuildOptions { target: 'es2022' }
      // (el objetivo por defecto de Vite 8 ya es más moderno).
    },
  };
});
