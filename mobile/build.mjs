// Copies the website into the app and adds the phone parts. Run by "npm run sync".
import { cp, readFile, writeFile, rm } from 'node:fs/promises';
import { build } from 'esbuild';
const www = new URL('www/', import.meta.url), HOME = 'https://unplugg-feeds.netlify.app';
await rm(www, { recursive: true, force: true }); await cp(new URL('../public/', import.meta.url), www, { recursive: true });
await build({ entryPoints: [new URL('native.js', import.meta.url).pathname], outfile: new URL('native.js', www).pathname, bundle: true, format: 'esm', target: 'es2022', external: ['./app.js'], minify: true });
const csp = /Content-Security-Policy = "(.*)"/.exec(await readFile(new URL('../netlify.toml', import.meta.url), 'utf8'))[1].replace(/ ?frame-ancestors [^;]*;/, '').replace("connect-src 'self'", `connect-src 'self' ${HOME}`);
const f = new URL('index.html', www), page = await readFile(f, 'utf8'), out = page.replace('<meta charset="utf-8">', `<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="${csp}">`).replace('src="app.js"', 'src="native.js"').replace('initial-scale=1"', 'initial-scale=1, viewport-fit=cover"').replace('<html lang="en">', '<html lang="en" class="native">');
for (const s of [csp, 'src="native.js"', 'viewport-fit', 'class="native"']) if (!out.includes(s)) throw new Error('index.html changed, update build.mjs: ' + s);
await writeFile(f, out); console.log('Copied the site into www');
