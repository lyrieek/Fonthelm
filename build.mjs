import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { build } from 'vite';

const VIRTUAL_DUCKDB_BINDINGS = '\0duckdb-bindings-proxy';

function duckdbBindingsPlugin() {
  return {
    name: 'duckdb-bindings-proxy',
    enforce: 'pre',
    resolveId(id) {
      if (id === '@duckdb/node-bindings') {
        return VIRTUAL_DUCKDB_BINDINGS;
      }
      return null;
    },
    load(id) {
      if (id === VIRTUAL_DUCKDB_BINDINGS) {
        return [
          "import { createRequire } from 'node:module';",
          'const require = createRequire(import.meta.url);',
          "export default require('./duckdb.node');",
        ].join('\n');
      }
      return null;
    },
  };
}

function copyDuckDBNativeFiles(outDir) {
  const rootRequire = createRequire(import.meta.url);
  const nodeApiEntry = rootRequire.resolve('@duckdb/node-api');
  const bindingsEntry = createRequire(nodeApiEntry).resolve('@duckdb/node-bindings');
  const platformPkg = `@duckdb/node-bindings-${process.platform}-${process.arch}`;
  const nativeNodePath = createRequire(bindingsEntry).resolve(`${platformPkg}/duckdb.node`);
  const nativeDir = path.dirname(nativeNodePath);

  for (const file of fs.readdirSync(nativeDir)) {
    if (/\.(node|dll|so|dylib)$/i.test(file)) {
      fs.copyFileSync(path.join(nativeDir, file), path.join(outDir, file));
    }
  }
}

const distDir = path.resolve('dist');
fs.rmSync(distDir, { recursive: true, force: true });

// 1. Build client bundle -> dist/client
await build();

// 2. Build standalone server bundle -> dist/index.mjs
await build({
  configFile: false,
  publicDir: false,
  mode: 'production',
  define: {
    'process.env.NODE_ENV': JSON.stringify('production'),
  },
  ssr: {
    noExternal: true,
  },
  plugins: [duckdbBindingsPlugin()],
  build: {
    ssr: 'server/index.ts',
    outDir: 'dist',
    emptyOutDir: false,
    target: 'node22',
    minify: true,
    rollupOptions: {
      external: ['@fastify/vite', 'vite', './duckdb.node'],
      output: {
        format: 'esm',
        entryFileNames: 'index.mjs',
        codeSplitting: false,
      },
    },
  },
});

// 3. Copy native DuckDB binaries & generate dist/start.cmd
copyDuckDBNativeFiles(distDir);

fs.writeFileSync(
  path.join(distDir, 'start.cmd'),
  `@echo off\r\ncd /d "%~dp0"\r\nset NODE_ENV=production\r\nnode index.mjs\r\n`,
);

console.log('Standalone build complete in dist/');
