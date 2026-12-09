import {mkdir,copyFile} from 'node:fs/promises';
await mkdir('dist/src',{recursive:true});
for(const p of ['index.html','og.png','src/tap.css','src/tap.js','src/dsp.js','src/worklet.js'])await copyFile(p,'dist/'+p);
