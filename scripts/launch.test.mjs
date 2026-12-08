import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { indexingEnabled, launchOrigin } from './seo.mjs';

// Exercise the actual build without replacing the preview files in the checkout.
const root = new URL('../', import.meta.url);
const cwd = await mkdtemp(join(tmpdir(), 'lauras-launch-'));
const env = {
  PATH: process.env.PATH, SITE_URL: launchOrigin, VERCEL_ENV: 'production', SITE_INDEXING: 'true',
  CONTACT_ENABLED: 'true', CONTACT_ALLOWED_ORIGINS: launchOrigin,
  CONTACT_FROM: 'sender@example.invalid', CONTACT_TO: 'team@example.invalid',
  CONTACT_REPLY_TO: 'team@example.invalid', TURNSTILE_SITE_KEY: 'fixture-public-key',
  TURNSTILE_SECRET_KEY: 'fixture-private-key', RESEND_API_KEY: 'fixture-resend-key',
  GTM_CONTAINER_ID: 'GTM-5WR48KBH', GTM_CONSENT_CATEGORIES: 'analytics'
};
const read = file => readFile(join(cwd, 'dist', file), 'utf8');
try {
  assert.equal(indexingEnabled({ ...env, VERCEL_ENV: 'preview' }, launchOrigin), false);
  assert.equal(indexingEnabled({ ...env, SITE_INDEXING: 'false' }, launchOrigin), false);
  assert.throws(() => indexingEnabled(env, 'https://example.com'));
  for (const dir of ['src', 'scripts', 'lib', 'content/contact', 'public']) {
    await cp(new URL(dir, root), join(cwd, dir), { recursive: true });
  }
  await mkdir(join(cwd, 'docs/migration'), { recursive: true });
  for (const script of ['generate-pages', 'build']) {
    execFileSync(process.execPath, ['scripts/' + script + '.mjs'], { cwd, env });
  }
  const xml = await read('sitemap.xml');
  const locations = source => [...source.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);
  assert.match(xml, /<sitemapindex /);
  const files = ['page-sitemap.xml', 'page-sitemap-en.xml', 'page-sitemap-ru.xml', 'page-sitemap-no.xml'];
  assert.deepEqual(locations(xml), files.map(file => launchOrigin + '/' + file));
  const pages = new Set();
  const inventory = await readFile(new URL('../docs/migration/sitemap-launch.xml', import.meta.url), 'utf8');
  for (const file of files) {
    const child = await read(file);
    const lang = file.match(/-(en|ru|no)\.xml$/)?.[1] || 'lv';
    const entries = [...child.matchAll(/<url>[\s\S]*?<\/url>/g)];
    assert.equal(entries.length, 15);
    for (const [entry] of entries) {
      const [url] = locations(entry);
      assert.equal(new URL(url).pathname.match(/^\/(en|ru|no)\//)?.[1] || 'lv', lang);
      assert.ok(inventory.includes(entry), url);
      pages.add(url);
    }
  }
  assert.equal(pages.size, 60);
  const beforePhotos = new Set();
  const afterPhotos = new Set();
  for (const prefix of ['', 'en/', 'ru/', 'no/']) {
    const comparisons = await read(prefix + 'iedvesmai/index.html');
    for (const [, stage, photo] of comparisons.matchAll(/<img class="ba-(before|after)" src="([^"]+)"/g)) {
      (stage === 'before' ? beforePhotos : afterPhotos).add(photo);
    }
  }
  assert.ok(beforePhotos.has('/images/iedvesmai/ramja-virtuve-pirms.webp'));
  assert.ok(beforePhotos.has('/images/iedvesmai/stura-virtuve-img-9281.webp'));
  assert.ok(afterPhotos.size > 0);
  for (const photo of afterPhotos) assert.ok(!beforePhotos.has(photo), photo);
  const robotsGroups = (await read('robots.txt')).trimEnd().split('\n\n');
  assert.deepEqual(robotsGroups, [
    'User-agent: *\nAllow: /',
    ['User-agent: Googlebot', 'User-agent: Googlebot-Image', ...[...beforePhotos].sort().map(photo => 'Disallow: ' + photo)].join('\n'),
    'Sitemap: ' + launchOrigin + '/sitemap.xml'
  ]);
  const preferredImages = new Map([
    ['/', 'sakums.jpg'], ['/virtuves/', 'virtuves.jpg'], ['/iedvesmai/', 'iedvesmai-pec.jpg']
  ]);
  let main = 0, excluded = 0;
  for (const file of await readdir(join(cwd, 'dist'), { recursive: true })) {
    if (!file.endsWith('.html')) continue;
    const html = await read(file);
    const url = launchOrigin + '/' + file.replace(/index\.html$/, '');
    if (!pages.has(url)) {
      assert.match(html, /name="robots" content="noindex,/);
      excluded++;
      continue;
    }
    main++;
    assert.match(html, /name="robots" content="index,follow"/);
    assert.ok(html.includes('rel="canonical" href="' + url + '"'));
    assert.ok(html.includes('property="og:url" content="' + url + '"'));
    assert.equal((html.match(/<link rel="alternate" hreflang="/g) || []).length, 5);
    assert.doesNotMatch(html, /fixture-private-key|fixture-resend-key/);
    const schemas = [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)].map(match => JSON.parse(match[1]));
    const [schema] = schemas;
    if (schema['@type'] === 'BreadcrumbList') assert.equal(schema.itemListElement.at(-1).item, url);
    else assert.equal(schema['@type'], 'Organization');
    const path = new URL(url).pathname.replace(/^\/(en|ru|no)\//, '/');
    const webPages = schemas.filter(item => item['@type'] === 'WebPage');
    if (preferredImages.has(path)) {
      const image = launchOrigin + '/images/og/' + preferredImages.get(path);
      assert.equal(webPages.length, 1, url);
      assert.equal(webPages[0].url, url);
      assert.equal(webPages[0].primaryImageOfPage, image);
      assert.ok(html.includes('property="og:image" content="' + image + '"'), url);
    } else {
      assert.equal(webPages.length, 0, url);
    }
    assert.equal(html.includes('name="google-site-verification"'), url === launchOrigin + '/');
    if (file.endsWith('privatuma-politika/index.html')) {
      const policy = html.match(/<div class="section privacy-document">([\s\S]*?)<\/main>/)[1];
      for (const provider of ['Google Analytics 4', 'Google Tag Manager', 'Tunt', 'Cloudflare Turnstile', 'Resend']) {
        assert.ok(policy.includes(provider), file + ' must name ' + provider);
      }
      assert.ok(policy.includes('_ga_*'), file);
      assert.doesNotMatch(policy, /Meta Pixel|LinkedIn Insight Tag/);
    }
    if (html.includes('id="lead-form"')) {
      assert.match(html, /"enabled":true,"siteKey":"fixture-public-key"/);
      assert.doesNotMatch(html, /class="form-demo"/);
    }
  }
  assert.equal(main, 60);
  assert.equal(excluded, 174 * 4 + 5 + 1);
  assert.ok(!pages.has(launchOrigin + '/tunt-counter.html'));
  console.log('Public rehearsal passed: 60 indexable pages; 696 gallery pages, 5 errors and the Tunt frame excluded.');
} finally {
  await rm(cwd, { recursive: true, force: true });
}
