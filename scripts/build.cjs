'use strict';
const {buildSync}=require('esbuild');
buildSync({entryPoints:['src/cloud-client.js'],bundle:true,platform:'browser',format:'iife',target:['safari16'],outfile:'dist/vendor/rahyar-cloud.js',minify:true,legalComments:'eof'});
buildSync({entryPoints:['src/trip-pdf.js'],bundle:true,platform:'browser',format:'esm',target:['safari16'],outfile:'dist/vendor/rahyar-trip-pdf.js',minify:true,legalComments:'eof'});
buildSync({entryPoints:['src/seelane-beta.js'],bundle:true,platform:'browser',format:'iife',target:['safari15'],outfile:'dist/vendor/seelane-beta.js',minify:true,legalComments:'eof'});
console.log('Built shared reporting client; existing application remains classic JavaScript.');

const {readdirSync,statSync,writeFileSync,readFileSync}=require('node:fs');
const {join}=require('node:path');
function files(dir){return readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?files(join(dir,e.name)):[join(dir,e.name)]);}
const {mkdirSync,copyFileSync,cpSync}=require('node:fs');
copyFileSync('node_modules/hls.js/dist/hls.min.js','dist/vendor/hls.min.js');
copyFileSync('node_modules/hls.js/LICENSE','dist/vendor/hls-LICENSE');
mkdirSync('dist/vendor/leaflet',{recursive:true});
for(const file of ['leaflet.js','leaflet.css'])copyFileSync('node_modules/leaflet/dist/'+file,'dist/vendor/leaflet/'+file);
cpSync('node_modules/leaflet/dist/images','dist/vendor/leaflet/images',{recursive:true});
copyFileSync('node_modules/leaflet/LICENSE','dist/vendor/leaflet/LICENSE');
const release=process.env.COMMIT_REF;
if(/^[a-f0-9]{40}$/i.test(release||'')){
 const page=readFileSync('dist/index.html','utf8');
 writeFileSync('dist/index.html',page.replace(/(<meta name="rahyar-release" content=")[^"]+/, (_match,prefix)=>prefix+release));
}
writeFileSync('dist/road-test.html',require('./recovery-entry.cjs').recoveryHTML(readFileSync('dist/index.html','utf8')));
const assets=files('dist').filter(p=>!p.endsWith('.json')&&!p.endsWith('offline-manifest.json')&&!p.endsWith('/_headers')&&!p.endsWith('/_redirects'));
writeFileSync('dist/offline-manifest.json',JSON.stringify({version:require('node:crypto').createHash('sha256').update(assets.map(p=>p+require('node:crypto').createHash('sha256').update(readFileSync(p)).digest('hex')).join('|')).digest('hex').slice(0,16),files:assets.map(p=>p.replace(/^dist\//,'')),bytes:assets.reduce((n,p)=>n+statSync(p).size,0)}));
