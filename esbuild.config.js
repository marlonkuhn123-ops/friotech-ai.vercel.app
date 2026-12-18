const esbuild = require('esbuild');
const path = require('path');
const fs = require('fs');
require('dotenv').config();

const isProduction = process.env.NODE_ENV === 'production';

// A chave GEMINI_API_KEY fica exclusivamente no servidor (Vercel Function /api/gemini)
// e NUNCA deve ser embutida no bundle público do navegador.
console.log('🔒 Build seguro: GEMINI_API_KEY mantida apenas no servidor (/api/gemini).');

const define = {
  'process.env.NODE_ENV': JSON.stringify(process.env.NODE_ENV || 'production'),
  'process.env.GEMINI_TEXT_MODEL': JSON.stringify(process.env.GEMINI_TEXT_MODEL || ''),
  'process.env.GEMINI_SUPPORT_MODEL': JSON.stringify(process.env.GEMINI_SUPPORT_MODEL || ''),
  'process.env.GEMINI_SUPPORT_FALLBACK_MODEL': JSON.stringify(process.env.GEMINI_SUPPORT_FALLBACK_MODEL || ''),
};

const buildOptions = {
  entryPoints: [path.resolve(__dirname, 'index.tsx')],
  bundle: true,
  outfile: path.resolve(__dirname, 'dist/index.js'), // ✅ fixo
  minify: true, // Forçar minificação para performance mobile
  treeShaking: true,
  sourcemap: !isProduction,
  platform: 'browser',
  format: 'esm',
  jsx: 'automatic',
  loader: {
    '.tsx': 'tsx',
    '.ts': 'ts',
    '.js': 'js',
    '.jsx': 'jsx',
    '.json': 'json',
  },
  define,
  logLevel: 'info',
};

function copyHtmlToDist() {
  const htmlPath = path.resolve(__dirname, 'index.html');
  const distHtmlPath = path.resolve(__dirname, 'dist/index.html');

  let html = fs.readFileSync(htmlPath, 'utf8');

  // ✅ sempre aponta pro index.js que existe
  html = html.replace(
    /<script\s+type="module"\s+src="[^"]+"><\/script>/i,
    '<script type="module" src="/index.js"></script>'
  );

  // ✅ manifest sempre na raiz
  html = html.replace(
    /<link\s+rel="manifest"\s+href="[^"]+"\s*>/i,
    '<link rel="manifest" href="/manifest.json">'
  );

  fs.mkdirSync(path.resolve(__dirname, 'dist'), { recursive: true });
  fs.writeFileSync(distHtmlPath, html);
}

function copyPublicAssets() {
  const publicDir = path.resolve(__dirname, 'public');
  const distDir = path.resolve(__dirname, 'dist');
  if (!fs.existsSync(publicDir)) return;

  fs.cpSync(publicDir, distDir, { recursive: true });
}

esbuild
  .build(buildOptions)
  .then(() => {
    copyHtmlToDist();
    copyPublicAssets();
    console.log('Build OK: dist/index.html + dist/index.js');
  })
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
