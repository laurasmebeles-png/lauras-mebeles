import { enabledLangs, langPrefix, languagesForPage } from './i18n.mjs';

export const launchOrigin = 'https://laurasmebeles.lv';
const xml = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&apos;');

export function sitemap(records, origin, { launch = false, language } = {}) {
  const base = new URL(origin);
  if (!['http:', 'https:'].includes(base.protocol) || base.pathname !== '/' || base.search || base.hash || base.username || base.password) throw Error('Sitemap requires a site origin');
  const paths = new Set(records.filter(record => !record.reviewOnly && !record.notFound && (launch || record.indexable)).map(record => record.path));
  const entries = [];
  for (const path of [...paths].sort()) {
    const available = languagesForPage(path).filter(lang => records.some(record => record.path === path && record.lang === lang && !record.reviewOnly && !record.notFound && (launch || record.indexable)));
    const url = lang => `${base.origin}${langPrefix(lang)}/${path ? path + '/' : ''}`;
    for (const lang of available) {
      if (language && lang !== language) continue;
      const alternates = available.length > 1 ? [...available.map(other => `    <xhtml:link rel="alternate" hreflang="${other}" href="${xml(url(other))}"/>`), ...(available.includes('lv') ? [`    <xhtml:link rel="alternate" hreflang="x-default" href="${xml(url('lv'))}"/>`] : [])] : [];
      entries.push(`  <url>\n    <loc>${xml(url(lang))}</loc>${alternates.length ? '\n' + alternates.join('\n') : ''}\n  </url>`);
    }
  }
  const stylesheet = language ? '<?xml-stylesheet type="text/css" href="/sitemap.css"?>\n' : '';
  return `<?xml version="1.0" encoding="UTF-8"?>\n${stylesheet}<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">${entries.length ? '\n' + entries.join('\n') : ''}\n</urlset>\n`;
}

export function sitemapIndex(files, origin) {
  const entries = files.map(file => `  <sitemap>\n    <loc>${xml(new URL(file, origin).href)}</loc>\n  </sitemap>`);
  return ['<?xml version="1.0" encoding="UTF-8"?>', '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">', ...entries, '</sitemapindex>', ''].join('\n');
}

export function languageForPath(pathname) {
  const first = pathname.split('/')[1];
  return enabledLangs.includes(first) ? first : 'lv';
}

export function indexingEnabled(env, siteUrl) {
  if (env.SITE_INDEXING !== 'true' || env.VERCEL_ENV !== 'production') return false;
  if (siteUrl !== launchOrigin || env.SITE_URL?.replace(/\/+$/, '') !== launchOrigin) {
    throw new Error('Public indexing requires SITE_URL=' + launchOrigin);
  }
  return true;
}

export function publicPageSchema({ lang, path, title }) {
  const home = launchOrigin + langPrefix(lang) + '/';
  if (!path) {
    return {
      '@context': 'https://schema.org', '@type': 'Organization',
      '@id': launchOrigin + '/#organization', name: 'Lauras mēbeles',
      url: launchOrigin + '/', logo: launchOrigin + '/images/logo.png'
    };
  }
  const homeName = { lv: 'Sākums', en: 'Home', ru: 'Главная', no: 'Hjem' }[lang];
  return {
    '@context': 'https://schema.org', '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: homeName, item: home },
      { '@type': 'ListItem', position: 2, name: title.split(' | ')[0], item: home + path + '/' }
    ]
  };
}
