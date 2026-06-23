/* ============================================================
   optimize-assets.mjs
   - Converts images/src/*.{jpg,png} → images/img/*.webp (resized)
   - Builds a 1200x630 og.jpg for social sharing
   - Rewrites all root *.html to:
       · use the .webp assets
       · carry width/height (CLS) + decoding="async"
       · preload the hero image (LCP)
       · add a JS-safety flag, skip-link, manifest link
       · add BreadcrumbList JSON-LD on sub-pages
       · point footer Impressum/Datenschutz to the real pages
   Idempotent: safe to run multiple times.
   ============================================================ */
import { readdir, readFile, writeFile, mkdir } from 'node:fs/promises';
import { join, dirname, basename, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = join(ROOT, 'images', 'src');
const OUT = join(ROOT, 'images', 'img');
const SITE = 'https://www.syndicut-boeblingen.de';

// width caps / quality per asset
const HERO = new Set(['hero-cut', 'hero-shop']);          // crisp LCP candidates
const cfgFor = (base) => {
  if (base === 'logo') return { width: 256, quality: 90 };
  if (HERO.has(base))  return { width: 1920, quality: 80 };
  return { width: 1600, quality: 74 };
};

const BREADCRUMB = {
  'ueber-uns.html':   'Über uns',
  'leistungen.html':  'Leistungen',
  'team.html':        'Team',
  'galerie.html':     'Galerie',
  'bewertungen.html': 'Bewertungen',
  'kontakt.html':     'Kontakt',
};

async function convertImages() {
  await mkdir(OUT, { recursive: true });
  const files = (await readdir(SRC)).filter(f => /\.(jpe?g|png)$/i.test(f));
  const dims = {};
  for (const f of files) {
    const base = basename(f, extname(f));
    const { width, quality } = cfgFor(base);
    const info = await sharp(join(SRC, f))
      .resize({ width, withoutEnlargement: true })
      .webp({ quality, effort: 5 })
      .toFile(join(OUT, base + '.webp'));
    dims[base] = { w: info.width, h: info.height };
    console.log(`  webp  ${base}.webp  ${info.width}x${info.height}  ${(info.size/1024).toFixed(0)}KB`);
  }
  // social share image
  const og = await sharp(join(SRC, 'hero-cut.jpg'))
    .resize(1200, 630, { fit: 'cover', position: 'attention' })
    .jpeg({ quality: 82 })
    .toFile(join(OUT, 'og.jpg'));
  console.log(`  ogimg og.jpg  1200x630  ${(og.size/1024).toFixed(0)}KB`);
  return dims;
}

function rewriteHtml(html, file, dims) {
  // 1) repoint every image reference to the optimized webp
  for (const base of Object.keys(dims)) {
    if (base === 'logo') continue;
    html = html.split(`images/src/${base}.jpg`).join(`images/img/${base}.webp`);
    html = html.split(`images/src/${base}.png`).join(`images/img/${base}.webp`);
  }
  html = html.split('images/src/logo.png').join('images/img/logo.webp');

  // 2) favicon type + manifest + apple icon (idempotent)
  html = html.replace('type="image/png" href="images/img/logo.webp"', 'type="image/webp" href="images/img/logo.webp"');
  if (!html.includes('rel="manifest"')) {
    html = html.replace(
      /(<link rel="icon"[^>]*>)/,
      '$1\n<link rel="manifest" href="site.webmanifest">\n<link rel="apple-touch-icon" href="images/img/logo.webp">'
    );
  }

  // 3) width/height + decoding on <img src="images/img/NAME.webp"  (lookahead = idempotent)
  html = html.replace(/<img src="images\/img\/([a-z0-9-]+)\.webp"(?!\s+width)/gi, (m, base) => {
    const d = dims[base];
    return d ? `<img src="images/img/${base}.webp" width="${d.w}" height="${d.h}" decoding="async"` : m;
  });

  // 4) JS-safety flag right after charset (so reveal CSS only hides when JS is on)
  if (!html.includes("classList.add('js')")) {
    html = html.replace(
      '<meta charset="UTF-8">',
      '<meta charset="UTF-8">\n<script>document.documentElement.classList.add(\'js\')</script>'
    );
  }

  // 5) skip-link + #main target
  if (!html.includes('class="skip-link"')) {
    html = html.replace(/(<body[^>]*>)/, '$1\n<a class="skip-link" href="#main">Zum Inhalt springen</a>');
    html = html.replace('<section', '<section id="main"'); // first section only
  }

  // 6) preload hero (first non-logo webp) + breadcrumb JSON-LD, injected before </head>
  let inject = '';
  if (!html.includes('rel="preload" as="image"')) {
    const m = html.match(/images\/img\/(?!logo)([a-z0-9-]+)\.webp/i);
    if (m) inject += `\n<link rel="preload" as="image" href="${m[0]}">`;
  }
  const crumb = BREADCRUMB[file];
  if (crumb && !html.includes('"BreadcrumbList"')) {
    inject += `\n<script type="application/ld+json">${JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Start', item: SITE + '/' },
        { '@type': 'ListItem', position: 2, name: crumb, item: `${SITE}/${file}` },
      ],
    })}</script>`;
  }
  if (inject) html = html.replace('</head>', inject + '\n</head>');

  // 7) real legal links in footer
  html = html.replace('href="kontakt.html">Impressum', 'href="impressum.html">Impressum');
  html = html.replace('href="kontakt.html">Datenschutz', 'href="datenschutz.html">Datenschutz');

  // 8) absolute og:image → dedicated jpg
  html = html.replace(/(<meta property="og:image" content=")[^"]*(">)/, `$1${SITE}/images/img/og.jpg$2`);

  return html;
}

async function run() {
  console.log('• Converting images …');
  const dims = await convertImages();
  console.log('• Rewriting HTML …');
  const htmlFiles = (await readdir(ROOT)).filter(f => f.endsWith('.html'));
  for (const file of htmlFiles) {
    const p = join(ROOT, file);
    const before = await readFile(p, 'utf8');
    const after = rewriteHtml(before, file, dims);
    if (after !== before) { await writeFile(p, after); console.log(`  patched  ${file}`); }
    else console.log(`  skipped  ${file} (no change)`);
  }
  console.log('✓ Done.');
}
run().catch(e => { console.error(e); process.exit(1); });
