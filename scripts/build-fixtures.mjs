// Bundles the React and Vue fixture pages into test-pages/dist/.
import * as esbuild from 'esbuild';

await esbuild.build({
  entryPoints: {
    react: 'test-pages/src/react.jsx',
    vue: 'test-pages/src/vue.js',
    'widgets-react': 'test-pages/src/widgets-react.jsx',
    'widgets-vue': 'test-pages/src/widgets-vue.js',
  },
  loader: { '.ttf': 'empty', '.woff': 'empty', '.woff2': 'empty', '.eot': 'empty' },
  outdir: 'test-pages/dist',
  bundle: true,
  format: 'iife',
  jsx: 'automatic',
  minify: true,
  define: {
    'process.env.NODE_ENV': '"production"',
    __VUE_OPTIONS_API__: 'false',
    __VUE_PROD_DEVTOOLS__: 'false',
    __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: 'false',
  },
  // Some libraries read process.env.* in ways define can't rewrite.
  banner: { js: 'var process = globalThis.process || { env: { NODE_ENV: "production" } };' },
  logLevel: 'info',
});
