import { defineConfig } from 'vite'
export default defineConfig({
  base: './',
  build: { chunkSizeWarningLimit: 700 },
  optimizeDeps: {
    include: [
      'three',
      'three/addons/utils/BufferGeometryUtils.js',
      'three/addons/modifiers/TessellateModifier.js',
      'three/addons/lights/RectAreaLightUniformsLib.js',
    ],
  },
  server: { watch: { ignored: ['**/output/**', '**/.studio/**', '**/film/**'] } },
})
