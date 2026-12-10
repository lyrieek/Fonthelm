import esbuild from 'esbuild';
import { writeFileSync } from 'node:fs';

const entryPoints = [
  'server/index.ts',
  'server/db.ts',
  'server/fontService.ts',
  'server/routes/fonts.ts',
];

await esbuild.build({
  entryPoints,
  bundle: false,
  platform: 'node',
  format: 'esm',
  outdir: 'dist',
  tsconfig: 'tsconfig.json',
  logLevel: 'info',
});

writeFileSync(
  'start.bat',
  `@echo off
set NODE_ENV=production
node.exe dist\\index.js
`,
);

console.log('start.bat generated');
