import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

// The WinterAid backend lives on AWS API Gateway, which currently does not
// return CORS headers to browser origins. During `npm run dev` and
// `npm run preview` the frontend therefore calls same-origin `/api/*` paths
// and the Vite server proxies them server-side to the gateway, which bypasses
// browser CORS. Production builds read the full gateway URL from
// VITE_API_BASE_URL (.env.production), where CORS must be enabled AWS-side.

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '')

  const proxyTarget =
    env.VITE_PROXY_TARGET ||
    'https://9muoedwqe9.execute-api.ap-south-1.amazonaws.com'

  const apiProxy = {
    '/api': {
      target: proxyTarget,
      changeOrigin: true,
      rewrite: (path) => path.replace(/^\/api/, ''),
    },
  }

  return {
    plugins: [react()],
    server: {
      proxy: apiProxy,
    },
    preview: {
      proxy: apiProxy,
    },
  }
})
