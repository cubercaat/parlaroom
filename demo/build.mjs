// Builds dist/parlaroom-preview.html: the whole front-end + in-browser mock server in one file.
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
const root = path.resolve(import.meta.dirname, '..');
const pub = path.join(root, 'public');
const out = await build({
  entryPoints: [path.join(root, 'demo/entry.js')], bundle: true, format: 'iife', write: false, minify: true,
  platform: 'browser', target: 'es2020', define: { 'process.env': '{}' }, logLevel: 'warning',
});
let fonts = fs.readFileSync(path.join(pub, 'css/fonts.css'), 'utf8')
  .replace(/url\(\/fonts\/([^)]+)\)/g, (_, f) => `url(data:font/woff2;base64,${fs.readFileSync(path.join(pub, 'fonts', f)).toString('base64')})`);
const css = fs.readFileSync(path.join(pub, 'css/app.css'), 'utf8');
const favicon = `data:image/svg+xml;base64,${fs.readFileSync(path.join(pub, 'favicon.svg')).toString('base64')}`;
const faces = Object.fromEntries(fs.readdirSync(path.join(pub, 'personas')).filter((f) => f.endsWith('.jpg')).map((f) => [f.slice(0, -4), `data:image/jpeg;base64,${fs.readFileSync(path.join(pub, 'personas', f)).toString('base64')}`]));
const models = Object.fromEntries((process.env.LIVE_FACES ? fs.readdirSync(path.join(pub, 'models')) : []).filter((f) => f.endsWith('.glb')).map((f) => [f.slice(0, -4), `data:model/gltf-binary;base64,${fs.readFileSync(path.join(pub, 'models', f)).toString('base64')}`]));
const js = `window.__FACE_URIS__=${JSON.stringify(faces)};\nwindow.__MODEL_URIS__=${JSON.stringify(models)};\n` + out.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Parlaroom — preview</title>
<meta name="claude:search" content="Clickable preview of Parlaroom, a voice-first website for practising foreign languages. Visitors sign up, pick a language and level, talk with an AI partner whose temper they choose, join voice rooms of up to five learners, and track speaking time and mistakes. Yellow and deep indigo design with a talking sun orb.">
<link rel="icon" href="${favicon}">
<style>${fonts}\n${css}</style>
</head>
<body>
<div id="app"></div>
<script>${js}</script>
</body>
</html>`;
fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
fs.writeFileSync(path.join(root, 'dist/parlaroom-preview.html'), html);
console.log('dist/parlaroom-preview.html', (html.length / 1024).toFixed(0), 'KB');
