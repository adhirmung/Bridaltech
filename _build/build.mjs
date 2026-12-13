// ═══════════════════════════════════════════════════════════════
//  BRIDALTECH PORTFOLIO BUILD
//  Netlify runs this on every publish (see netlify.toml).
//
//  It reads /albums.js, asks Cloudinary for the photos tagged
//  "portfolio" (and one tag per album), and writes plain HTML so
//  Google sees every photo without running any script:
//    /portfolio/index.html          the portfolio page
//    /portfolio/<album>/index.html  one page per album
//    /portfolio-sitemap.xml         those pages plus every photo
//
//  If Cloudinary can't be reached, the build stops with an error
//  and Netlify keeps the previous version of the site live.
// ═══════════════════════════════════════════════════════════════

import { readFile, writeFile, mkdir, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SITE = 'https://bridaltech.co.za';
const CLOUD = 'dsdysjman';
const MOMENTS_TAG = 'portfolio';
// Lets a local test point at a stand-in for Cloudinary's list API.
const LIST_BASE = process.env.CLOUDINARY_LIST_BASE || `https://res.cloudinary.com/${CLOUD}/image/list`;
const UPLOAD_BASE = `https://res.cloudinary.com/${CLOUD}/image/upload`;
const WIDTHS = [400, 800, 1200, 1600];

// ── helpers ─────────────────────────────────────────────────────
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const slugify = (s) => String(s).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
  .replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

// One pass, so text inside a value is never treated as a marker.
const fill = (tpl, vals) => tpl.replace(/\{\{([A-Z_]+)\}\}/g, (m, k) => {
  if (!(k in vals)) throw new Error(`Template marker {{${k}}} has no value`);
  return vals[k];
});
const dropBlock = (html, name) => html.replace(new RegExp(`<!--${name}_BEGIN-->[\\s\\S]*?<!--${name}_END-->\\n?`), '');
const keepBlock = (html, name) => html.replace(`<!--${name}_BEGIN-->\n`, '').replace(`<!--${name}_END-->\n`, '');

const cdn = (img, width) => `${UPLOAD_BASE}/f_auto,q_auto,c_limit,w_${width}/${img.public_id}`;
const imgUrlForSitemap = (img) => `${UPLOAD_BASE}/f_auto,q_auto,c_limit,w_1600/${img.public_id}`;

function altFor(img, fallback) {
  const c = img.context && (img.context.custom || img.context);
  const alt = c && (c.alt || c.caption);
  return alt ? String(alt) : fallback;
}

// A responsive <img>: Cloudinary picks the format and quality, the
// browser picks the size. width/height stop the page jumping as it loads.
function cdnImg(img, { alt, sizes, eager = false }) {
  const srcset = WIDTHS.map((w) => `${cdn(img, w)} ${w}w`).join(', ');
  const dims = img.width && img.height ? ` width="${img.width}" height="${img.height}"` : '';
  const loading = eager ? ' fetchpriority="high"' : ' loading="lazy"';
  return `<img src="${cdn(img, 800)}" srcset="${srcset}" sizes="${sizes}"${dims} alt="${esc(alt)}"${loading} decoding="async">`;
}

function localImg(path, { alt, eager = false }) {
  const loading = eager ? ' fetchpriority="high"' : ' loading="lazy"';
  return `<img src="${esc(path)}" alt="${esc(alt)}"${loading} decoding="async">`;
}

async function listTag(tag, { required }) {
  const url = `${LIST_BASE}/${encodeURIComponent(tag)}.json`;
  let res;
  try {
    res = await fetch(url, { signal: AbortSignal.timeout(20000) });
  } catch (err) {
    throw new Error(`Could not reach Cloudinary for tag "${tag}": ${err.message}`);
  }
  if (res.status === 404 && !required) return []; // no photos with this tag yet
  if (!res.ok) throw new Error(`Cloudinary answered ${res.status} for tag "${tag}" (${url})`);
  const data = await res.json();
  return Array.isArray(data.resources) ? data.resources : [];
}

async function loadAlbums() {
  const src = await readFile(join(ROOT, 'albums.js'), 'utf8');
  const sandbox = {};
  vm.runInNewContext(`${src}\n;globalThis.__albums = albums;`, sandbox, { timeout: 1000 });
  const list = sandbox.__albums;
  if (!Array.isArray(list)) throw new Error('albums.js must define `const albums = [ ... ]`');
  const seen = new Set();
  return list.map((a, i) => {
    if (!a || !a.title) throw new Error(`Album ${i + 1} in albums.js has no title`);
    const slug = slugify(a.slug || a.title);
    if (seen.has(slug)) throw new Error(`Two albums in albums.js share the page name "${slug}"`);
    seen.add(slug);
    return { ...a, slug, tag: a.tag || `album-${slug}` };
  });
}

function describe(a) {
  const kind = a.category ? `${a.category} wedding` : 'wedding';
  return `${kind}${a.venue ? ` at ${a.venue}` : ''}${a.year ? `, ${a.year}` : ''}`;
}

// ── build ───────────────────────────────────────────────────────
async function main() {
  const albums = await loadAlbums();
  const moments = await listTag(MOMENTS_TAG, { required: true });
  for (const a of albums) a.photos = await listTag(a.tag, { required: false });

  const portfolioTpl = await readFile(join(ROOT, '_build/templates/portfolio.html'), 'utf8');
  const albumTpl = await readFile(join(ROOT, '_build/templates/album.html'), 'utf8');

  // Start clean so a removed album's page doesn't linger.
  await rm(join(ROOT, 'portfolio'), { recursive: true, force: true });
  await mkdir(join(ROOT, 'portfolio'), { recursive: true });

  const sitemapEntries = [];

  // ── album pages ──
  for (const a of albums) {
    const url = `${SITE}/portfolio/${a.slug}/`;
    const fallbackAlt = `${cap(describe(a))}: ${a.title}, photographed by Bridaltech Photography, Durban`;
    const coverIsCdn = /^https?:\/\//.test(a.thumbnail || '');
    const coverPath = a.thumbnail ? (coverIsCdn ? a.thumbnail : `/${a.thumbnail.replace(/^\/+/, '')}`) : (a.photos[0] ? cdn(a.photos[0], 1600) : '');
    const coverAlt = `${a.title}, ${describe(a)}, photographed by Bridaltech Photography, Durban`;
    const cover = a.thumbnail ? localImg(coverPath, { alt: coverAlt, eager: true })
      : a.photos[0] ? cdnImg(a.photos[0], { alt: altFor(a.photos[0], coverAlt), sizes: '100vw', eager: true }) : '';

    let html = albumTpl;
    html = a.photos.length ? keepBlock(html, 'PHOTOS') : dropBlock(html, 'PHOTOS');
    html = a.link ? keepBlock(html, 'GALLERY_LINK') : dropBlock(html, 'GALLERY_LINK');
    const ogImage = coverIsCdn || !a.thumbnail ? coverPath : `${SITE}${coverPath}`;

    const jsonLd = {
      '@context': 'https://schema.org',
      '@type': 'ImageGallery',
      name: `${a.title}: ${describe(a)}`,
      url,
      author: { '@type': 'Organization', name: 'Bridaltech Photography', url: `${SITE}/` },
      ...(coverPath ? { image: ogImage } : {}),
      breadcrumb: {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE}/` },
          { '@type': 'ListItem', position: 2, name: 'Portfolio', item: `${SITE}/portfolio/` },
          { '@type': 'ListItem', position: 3, name: a.title, item: url },
        ],
      },
    };

    html = fill(html, {
      TITLE: esc(a.title),
      DESCRIPTION: esc(`${a.title}: ${describe(a)} photographed by Bridaltech Photography, Indian wedding photographers in Durban, KwaZulu-Natal.`),
      URL: url,
      OG_IMAGE: esc(ogImage),
      JSON_LD: `<script type="application/ld+json">\n${JSON.stringify(jsonLd, null, 2).replace(/</g, '\\u003c')}\n</script>`,
      CATEGORY_LABEL: esc(a.category ? `${a.category} wedding` : 'Wedding'),
      SUBTITLE: esc([a.venue, a.year, a.note].filter(Boolean).join(' · ') || cap(describe(a))),
      COVER: cover,
      PHOTOS: a.photos.map((p) => `    <div class="g-cell">${cdnImg(p, { alt: altFor(p, fallbackAlt), sizes: '(max-width: 680px) 100vw, (max-width: 1100px) 50vw, 33vw' })}</div>`).join('\n'),
      GALLERY_LINK: esc(a.link || ''),
    });

    await mkdir(join(ROOT, 'portfolio', a.slug), { recursive: true });
    await writeFile(join(ROOT, 'portfolio', a.slug, 'index.html'), html);

    const images = [];
    if (coverPath) images.push(ogImage);
    for (const p of a.photos) images.push(imgUrlForSitemap(p));
    sitemapEntries.push({ loc: url, images, priority: '0.7' });
  }

  // ── portfolio page ──
  const cards = albums.map((a, i) => {
    const alt = `${a.title}, ${describe(a)}, photographed by Bridaltech Photography, Durban`;
    const img = a.thumbnail
      ? localImg(/^https?:\/\//.test(a.thumbnail) ? a.thumbnail : `/${a.thumbnail.replace(/^\/+/, '')}`, { alt, eager: i < 3 })
      : a.photos[0] ? cdnImg(a.photos[0], { alt: altFor(a.photos[0], alt), sizes: '(max-width: 680px) 100vw, (max-width: 1100px) 50vw, 33vw', eager: i < 3 }) : '';
    const meta = [a.venue, a.note].filter(Boolean).map(esc).join('  ·  ');
    return `    <a class="album-card" href="/portfolio/${a.slug}/">
      ${img}
      ${a.year ? `<div class="album-year">${esc(a.year)}</div>` : ''}
      <div class="album-info">
        ${a.category ? `<div class="album-category">${esc(a.category)}</div>` : ''}
        <h3 class="album-title">${esc(a.title)}</h3>
        <div class="album-meta">${meta}</div>
        <div class="album-view-btn">View Album</div>
      </div>
    </a>`;
  }).join('\n');

  const momentAlt = 'Indian wedding moment photographed by Bridaltech Photography, Durban KZN';
  const momentsHtml = moments.map((p) => `    <div class="g-cell">${cdnImg(p, { alt: altFor(p, momentAlt), sizes: '(max-width: 680px) 100vw, (max-width: 1100px) 50vw, 33vw' })}</div>`).join('\n');

  const portfolioLd = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: 'Indian Wedding Portfolio | Bridaltech Photography',
    url: `${SITE}/portfolio/`,
    hasPart: albums.map((a) => ({ '@type': 'ImageGallery', name: a.title, url: `${SITE}/portfolio/${a.slug}/` })),
  };

  let page = moments.length ? keepBlock(portfolioTpl, 'MOMENTS') : dropBlock(portfolioTpl, 'MOMENTS');
  page = fill(page, {
    SITE,
    JSON_LD: `<script type="application/ld+json">\n${JSON.stringify(portfolioLd, null, 2).replace(/</g, '\\u003c')}\n</script>`,
    ALBUM_COUNT: String(albums.length),
    ALBUM_WORD: albums.length === 1 ? 'album' : 'albums',
    ALBUM_CARDS: cards,
    MOMENTS: momentsHtml,
  });
  await writeFile(join(ROOT, 'portfolio', 'index.html'), page);

  sitemapEntries.unshift({
    loc: `${SITE}/portfolio/`,
    images: moments.map(imgUrlForSitemap),
    priority: '0.9',
  });

  // ── portfolio + image sitemap ──
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${sitemapEntries.map((e) => `  <url>
    <loc>${esc(e.loc)}</loc>
    <changefreq>weekly</changefreq>
    <priority>${e.priority}</priority>
${e.images.map((src) => `    <image:image><image:loc>${esc(src)}</image:loc></image:image>`).join('\n')}
  </url>`).join('\n')}
</urlset>
`.replace(/\n\n/g, '\n');
  await writeFile(join(ROOT, 'portfolio-sitemap.xml'), xml);

  console.log(`Built portfolio: ${albums.length} album page(s), ${moments.length} moment photo(s), ` +
    `${albums.reduce((n, a) => n + a.photos.length, 0)} album photo(s).`);
}

main().catch((err) => {
  console.error(`Portfolio build failed: ${err.message}`);
  process.exit(1);
});
