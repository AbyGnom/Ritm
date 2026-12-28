import {build} from 'esbuild';
await build({entryPoints:['visual/pulse.js'],outfile:'js/pulse.bundle.js',bundle:true,minify:true,format:'iife',target:'es2020',legalComments:'eof',loader:{'.bin':'binary','.glb':'binary','.webp':'dataurl'}});
