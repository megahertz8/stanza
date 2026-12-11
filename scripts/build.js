import esbuild from 'esbuild';

await esbuild.build({
  entryPoints: ['src/app.js'],
  bundle: true,
  outfile: 'src/bundle.js',
  format: 'iife',
  platform: 'browser',
  target: 'chrome130',
  legalComments: 'none',
  logLevel: 'warning',
});
