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
  const pages = new Set([...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]));
  assert.equal(pages.size, 60);
  assert.equal(xml, await readFile(new URL('../docs/migration/sitemap-launch.xml', import.meta.url), 'utf8'));
  assert.equal(await read('robots.txt'), 'User-agent: *\nAllow: /\nSitemap: ' + launchOrigin + '/sitemap.xml\n');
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
    const schema = JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)[1]);
    if (schema['@type'] === 'BreadcrumbList') assert.equal(schema.itemListElement.at(-1).item, url);
    else assert.equal(schema['@type'], 'Organization');
    assert.equal(html.includes('name="google-site-verification"'), url === launchOrigin + '/');
    if (file.endsWith('privatuma-politika/index.html')) {
      const policy = html.match(/<div class="section privacy-document">([\s\S]*?)<\/main>/)[1];
      for (const provider of ['Google Analytics 4', 'Google Tag Manager', 'Cloudflare Turnstile', 'Resend']) {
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
  assert.equal(excluded, 174 * 4 + 5);
  console.log('Public rehearsal passed: 60 indexable pages, 696 gallery pages and 5 errors excluded.');
} finally {
  await rm(cwd, { recursive: true, force: true });
}
