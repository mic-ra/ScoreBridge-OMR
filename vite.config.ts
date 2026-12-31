import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

function readPackageVersion(): string {
  try {
    const pkgPath = path.resolve(import.meta.dirname, 'package.json');
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf-8')) as { version?: unknown };
    if (typeof pkg.version === 'string' && pkg.version.trim()) {
      return pkg.version.trim().replace(/^v/i, '');
    }
  } catch {
    // Fallback below
  }
  return '3.2.1';
}

export default defineConfig(() => {
  const appVersion = readPackageVersion();
  const appTitle = `ScoreBridge OMR - ${appVersion}`;

  return {
    define: {
      'import.meta.env.VITE_APP_VERSION': JSON.stringify(appVersion),
    },
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'inject-app-title-version',
        transformIndexHtml(html) {
          return html
            .replace(/<title>[^<]*<\/title>/, `<title>${appTitle}</title>`)
            .replace(
              /(<meta\s+property="og:title"\s+content=")[^"]*(")/,
              `$1${appTitle}$2`
            );
        },
      },
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(import.meta.dirname, 'dist');
          const srcAssets = path.resolve(import.meta.dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
      // Serve and bundle local tesseract.js Web Worker + LSTM WASM core scripts
      // under /tesseract/ so offline Tauri WebView OCR works with zero CDN calls.
      {
        name: 'bundle-offline-tesseract-assets',
        configureServer(server) {
          const allowed = new Map<string, string>([
            [
              'worker.min.js',
              path.resolve(import.meta.dirname, 'node_modules/tesseract.js/dist/worker.min.js'),
            ],
            [
              'tesseract-core-relaxedsimd-lstm.wasm.js',
              path.resolve(
                import.meta.dirname,
                'node_modules/tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js'
              ),
            ],
            [
              'tesseract-core-simd-lstm.wasm.js',
              path.resolve(
                import.meta.dirname,
                'node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm.js'
              ),
            ],
            [
              'tesseract-core-lstm.wasm.js',
              path.resolve(
                import.meta.dirname,
                'node_modules/tesseract.js-core/tesseract-core-lstm.wasm.js'
              ),
            ],
          ]);
          server.middlewares.use('/tesseract', (req, res, next) => {
            const cleanName = String(req.url || '').split('?')[0].replace(/^\/+/, '');
            const target = allowed.get(cleanName);
            if (!target || !fs.existsSync(target)) {
              next();
              return;
            }
            res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
            res.setHeader('X-Content-Type-Options', 'nosniff');
            fs.createReadStream(target).pipe(res);
          });
        },
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distTesseractDir = path.resolve(import.meta.dirname, 'dist/tesseract');
          const filesToCopy: Array<[string, string]> = [
            [
              'worker.min.js',
              path.resolve(import.meta.dirname, 'node_modules/tesseract.js/dist/worker.min.js'),
            ],
            [
              'tesseract-core-relaxedsimd-lstm.wasm.js',
              path.resolve(
                import.meta.dirname,
                'node_modules/tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js'
              ),
            ],
            [
              'tesseract-core-simd-lstm.wasm.js',
              path.resolve(
                import.meta.dirname,
                'node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm.js'
              ),
            ],
            [
              'tesseract-core-lstm.wasm.js',
              path.resolve(
                import.meta.dirname,
                'node_modules/tesseract.js-core/tesseract-core-lstm.wasm.js'
              ),
            ],
          ];
          fs.mkdirSync(distTesseractDir, {recursive: true});
          for (const [name, srcPath] of filesToCopy) {
            if (!fs.existsSync(srcPath)) {
              throw new Error(`Offline Tesseract asset missing: ${srcPath}`);
            }
            fs.copyFileSync(srcPath, path.join(distTesseractDir, name));
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
