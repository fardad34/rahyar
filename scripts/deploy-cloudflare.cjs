'use strict';
const {execFileSync} = require('node:child_process');
const {cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync} = require('node:fs');
const {tmpdir} = require('node:os');
const {join} = require('node:path');
const {gzipSync} = require('node:zlib');

const assets = mkdtempSync(join(tmpdir(), 'rahyar-worker-'));
try {
  execFileSync(process.execPath, ['scripts/build.cjs', '--cloudflare'], {stdio: 'inherit'});
  cpSync('dist', assets, {recursive: true});
  const regions = join(assets, 'regions-na.json');
  writeFileSync(regions + '.gz', gzipSync(readFileSync(regions)));
  rmSync(regions);
  const revision = execFileSync('git', ['rev-parse', 'HEAD'], {encoding: 'utf8'}).trim();
  execFileSync(process.execPath, [
    'node_modules/wrangler/bin/wrangler.js', 'deploy', '--assets', assets,
    '--var', 'COMMIT_REF:' + revision, ...process.argv.slice(2)
  ], {stdio: 'inherit'});
} finally {
  rmSync(assets, {recursive: true, force: true});
}
