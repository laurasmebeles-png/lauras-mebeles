import { copyFile, readFile, writeFile, mkdir, rm } from 'node:fs/promises';
import { categories, projects, inspirationProjects } from '../src/catalog.mjs';
import { config as i18nConfig, enabledLangs, defaultLang, langPrefix, loadDicts, translateHtml, mapProjects, hasLanguagePage, languagesForPage } from './i18n.mjs';
import { sitemap, sitemapIndex, launchOrigin, indexingEnabled, publicPageSchema } from './seo.mjs';
import { contactMarkup } from './contact-markup.mjs';
import { removeStaleGalleryPages } from './generated-gallery.mjs';
import { trackingConfig } from '../src/tracking-config.mjs';
const root = new URL('../', import.meta.url);
// Valodu mapes ir ģenerētas. Noņem iepriekšējās versijas, lai nepaliktu vairs neieslēgtas lapas.
for (const lang of Object.keys(i18nConfig.languages).filter(lang => lang !== defaultLang)) {
  await rm(new URL(`public/${lang}/`, root), { recursive:true, force:true });
}
const source = await readFile(new URL('src/home.html', root), 'utf8');
let privacyContent = await readFile(new URL('src/privacy.html', root), 'utf8');
const cookieSettings = await readFile(new URL('src/cookie-settings.html', root), 'utf8');
const tracking = trackingConfig();
const trackingNotices = [];
await copyFile(new URL('src/tunt-counter.html', root), new URL('public/tunt-counter.html', root));
if (tracking.services.tunt) trackingNotices.push('Ja atļaujat analītiku, Tunt skaita lapu skatījumus. Tunt saņem apskatītās lapas adresi un nosaukumu, jūsu IP adresi, kā arī informāciju par pārlūku un ekrāna izmēriem. Tunt var izmantot sīkdatnes.');
// This project's reviewed GTM container includes GA4. Other containers may use different tags.
const usesGa4 = tracking.services.ga4 || (tracking.services.gtm === 'GTM-5WR48KBH' && tracking.enabled.analytics);
if (usesGa4) {
  trackingNotices.push('Ja atļaujat analītiku, Google Analytics 4 reģistrē apskatītās lapas, vietnes valodu un klikšķus uz tālruņa numura vai e-pasta adreses. Uzskaitām arī to, kad sākat aizpildīt kontaktformu un kad vietne pieņem pieteikumu. Kopā ar pieteikuma faktu uzskaitām izvēlēto mēbeļu kategoriju. Jūsu vārdu, kontaktinformāciju un ziņas tekstu no formas analītikai nenosūtām.');
  trackingNotices.push('Google Analytics izmanto sīkdatnes _ga un _ga_*, lai atšķirtu apmeklētājus un sasaistītu darbības viena apmeklējuma laikā. Google noteiktais noklusējuma termiņš ir divi gadi. Jūsu pārlūks var tās dzēst agrāk.');
}
if (tracking.services.meta) trackingNotices.push('Ar jūsu piekrišanu Meta Pixel palīdz novērtēt reklāmu rezultātus.');
if (tracking.services.linkedin) trackingNotices.push('Ar jūsu piekrišanu LinkedIn Insight Tag palīdz novērtēt reklāmu rezultātus.');
if (tracking.services.gtm && tracking.enabled.analytics) trackingNotices.push('Ar jūsu piekrišanu Google Tag Manager pārvalda analītikas rīku ielādi.');
if (tracking.services.gtm && tracking.enabled.marketing) trackingNotices.push('Ar jūsu piekrišanu Google Tag Manager pārvalda reklāmas rīku ielādi.');
const formEnabled = process.env.CONTACT_ENABLED === 'true';
privacyContent = privacyContent
  .replace('<!--tracking-tools-->', trackingNotices.map(notice => `<p>${notice}</p>`).join(''))
  .replace('<!--contact-providers-->', formEnabled ? `
    <p>Kad iesniedzat kontaktformu, ar Resend starpniecību nosūtām jūsu pieteikumu mūsu komandai pa e-pastu. Ja norādāt savu e-pasta adresi, uz to nosūtām arī apstiprinājumu.</p>
    <p>Lai aizsargātu kontaktformu pret surogātpastu, izmantojam Cloudflare Turnstile. Pārbaudē Cloudflare apstrādā jūsu IP adresi un tehniskus datus par pārlūku.</p>` : '')
  .replace('<!--contact-transfers-->', formEnabled ? `
    <p>Apstrādājot kontaktformas pieteikumus un aizsargājot formu pret surogātpastu, arī Resend un Cloudflare var apstrādāt datus ārpus Eiropas Ekonomikas zonas.</p>
    <ul>
      <li><a href="https://resend.com/legal/dpa">Resend datu apstrādes noteikumi</a></li>
      <li><a href="https://www.cloudflare.com/turnstile-privacy-policy/">Cloudflare Turnstile privātuma noteikumi</a></li>
    </ul>` : '');
const reviews = JSON.parse(await readFile(new URL('src/reviews.json',root),'utf8'));
const nativeReviews = JSON.parse(await readFile(new URL('src/reviews.native.json',root),'utf8'));
const kitchenGuide = await readFile(new URL('src/virtuves-padomi.html', root), 'utf8');
const kitchenGroups = JSON.parse(await readFile(new URL('src/gallery-kitchens.json',root),'utf8'));
const galleryReviewIds = JSON.parse(await readFile(new URL('src/gallery-review-ids.json',root),'utf8'));
// Kanoniskā adrese: SITE_URL (palaišanai: https://laurasmebeles.lv), citādi Vercel produkcijas adrese, citādi lokāli.
const previewHost = process.env.VERCEL_ENV === 'preview' && (process.env.VERCEL_BRANCH_URL || process.env.VERCEL_URL);
const siteUrl = ((previewHost && `https://${previewHost}`) || process.env.SITE_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : 'http://127.0.0.1:4173')).replace(/\/+$/,'');
const indexPublicPages = indexingEnabled(process.env, siteUrl);
const siteName = 'Lauras mēbeles';
const pageRecords = [];
const dicts = await loadDicts();
const reviewTranslations = {};
for (const lang of enabledLangs.filter(lang => lang !== defaultLang)) {
  try { reviewTranslations[lang] = JSON.parse(await readFile(new URL(`src/i18n/reviews.${lang}.json`, root), 'utf8')); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
}
const pageProjectIds = new Map(enabledLangs.map(lang => [lang, new Set()]));
const appKeys = [...new Set([
  ...[...(await readFile(new URL('public/app.js',root),'utf8')).matchAll(/\bT\((['`])((?:\\.|(?!\1).)*)\1\)/g)].map(m=>m[2]),
  'Aizvērt izvēlni', 'Apturēt bilžu maiņu', 'Turpināt bilžu maiņu'
])];
const homeCard = ['sakums', 'Melna virtuve ar stikla vitrīnām, koka toņa virsmu un apaļu ēdamgaldu'];
const livingAreaCard = ['iedvesmai', 'Virtuve bēšos toņos ar akmens raksta sienas paneli un dzīvojamo zonu'];
const shareCards = new Map([
  ...categories.map(category => [category.path, [category.path, category.heroAlt]]),
  ['cenas', ['cenas', 'Gaiša stūra virtuve ar rāmja fasādēm']],
  ['par-mums', ['par-mums', 'Lauras mēbeļu darbinieks pie iekārtas uzņēmuma ražotnē']],
  ['iedvesmai', ['iedvesmai-pec', 'Gaiša virtuve ar rāmja fasādēm']],
  ['musu-darbi', livingAreaCard],
  ['pakalpojumi', livingAreaCard]
]);
const preferredImagePages = new Set(['', 'virtuves', 'iedvesmai']);
const esc = s => String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const arrow = '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14m-6-6 6 6-6 6"/></svg>';
const reviewPath = '/virtuves-mebeles-atsauksmes-virtuves-iekartas/';
const section = id => { const start=source.indexOf(`<section id="${id}"`); const end=source.indexOf('</section>',start)+10; if(start<0) throw Error(`Missing section ${id}`); return source.slice(start,end); };
const head = source.slice(0, source.indexOf('<body>'));
const top = source.match(/<div class="topline">[\s\S]*?<\/div>/)[0];
const header = `<a class="skip" href="#saturs">Pāriet uz saturu</a>${top}
<header class="header"><a href="/" class="brand" aria-label="Lauras mēbeles, sākums"><img src="/images/logo.png" alt="Lauras mēbeles" width="171" height="68"></a>
<button class="menu-toggle" aria-label="Atvērt izvēlni" aria-expanded="false" aria-controls="navigation">Izvēlne <span aria-hidden="true">☰</span></button>
<nav id="navigation" aria-label="Galvenā navigācija"><details class="service-menu"><summary>Pakalpojumi</summary><div class="service-submenu"><a href="/pakalpojumi/">Visi pakalpojumi</a>${categories.map(c=>`<a href="/${c.path}/">${esc(c.label)}</a>`).join('')}</div></details><a href="/iedvesmai/">Iedvesmai</a><a href="/musu-darbi/">Mūsu darbi</a><a href="/cenas/">Cenas</a><a href="/par-mums/">Par mums</a><a href="${reviewPath}">Atsauksmes</a><a href="/kontakti/">Kontakti</a><a class="button button-small" href="/kontakti/#pieteikums" data-event="cta_click" data-location="header">Sazināties ar mums ${arrow}</a></nav></header>`;
const privacyLinks = '<div class="footer-privacy"><a href="/privatuma-politika/">Privātuma politika</a><a href="/privatuma-politika/#sikdatnes" data-cookie-open>Sīkdatņu iestatījumi</a></div>';
const footer = source.match(/<footer>[\s\S]*?<\/footer>/)[0].replace('href="#mebeles"','href="/pakalpojumi/"').replace('>Mēbeles</a>','>Pakalpojumi</a>').replace('href="#darbi"','href="/musu-darbi/"').replace('href="#pieteikums"','href="/kontakti/#pieteikums"').replace('<span>Dizaina uzmetums 02 · LV</span>',privacyLinks).replace('<a href="#" aria-label="Lauras mēbeles, uz sākumu">','<a href="/" aria-label="Lauras mēbeles, uz sākumu">').replace(/<details class="event-debug">[\s\S]*?<\/details>/,'').replace(/<div><a href="\/pakalpojumi\/">Pakalpojumi<\/a>[\s\S]*?Sazināties<\/a><\/div>/,'<div><a href="/pakalpojumi/">Pakalpojumi</a><a href="/iedvesmai/">Iedvesmai</a><a href="/musu-darbi/">Mūsu darbi</a><a href="/cenas/">Cenas</a><a href="/cenas/#jautajumi">Biežākie jautājumi</a><a href="/par-mums/">Par mums</a><a href="/kontakti/">Kontakti</a></div>');
const dialog = `<dialog id="project-dialog" aria-labelledby="dialog-title"><button class="dialog-close" aria-label="Aizvērt projektu">×</button><img id="dialog-image" alt="" width="1600" height="1067"><div class="photo-controls"><button type="button" id="photo-prev" aria-label="Iepriekšējais foto">←</button><p id="photo-count" aria-live="polite"></p><button type="button" id="photo-next" aria-label="Nākamais foto">→</button></div><div class="dialog-body"><p class="eyebrow">Lauras mēbeļu projekts</p><h2 id="dialog-title"></h2><p id="dialog-description"></p></div></dialog>`;
const cta = (title='Iepatikās kāds no mūsu darbiem?',text='Pastāstiet, kādas mēbeles vēlaties savām mājām.') => `<aside class="project-cta"><div><h2>${esc(title)}</h2><p>${esc(text)}</p></div><a class="button" href="/kontakti/#pieteikums" data-event="cta_click" data-location="gallery">Saņemt cenas piedāvājumu ${arrow}</a></aside>`;
const crumbs = label => `<p class="breadcrumbs"><a href="/">Sākums</a><span>/</span>${esc(label)}</p>`;
const pageIntro = (label,title,text,eyebrow=label,extraClass='') => `<section class="section page-intro${extraClass?` ${extraClass}`:''}">${crumbs(label)}<p class="eyebrow">${esc(eyebrow)}</p><h1>${esc(title)}</h1>${text?`<p>${esc(text)}</p>`:''}</section>`;
const card = p => `<article class="project" data-category="${p.categories.join(' ')}"><button class="project-open" data-project="${p.id}" data-photo="${p.before?1:0}" aria-label="Atvērt projektu: ${esc(p.title)}"><img src="/images/${p.photos[0]}" alt="${esc(p.title)}" width="800" height="600" loading="lazy"><span class="project-zoom" aria-hidden="true">${arrow}</span>${(p.photos.length+(p.before?1:0))>1?`<span class="photo-badge">${p.photos.length+(p.before?1:0)} foto</span>`:''}</button><div class="project-caption"><h3>${esc(p.title)}</h3><p>${esc(p.description)}</p></div></article>`;
const kText = text => { const m=String(text).match(/^(.+?[.!?])\s+([\s\S]+)$/); return m?`<div class="kcase-text"><p>${esc(m[1])}</p><details><summary>Lasīt vairāk</summary><p>${esc(m[2])}</p></details></div>`:`<div class="kcase-text"><p>${esc(text)}</p></div>`; };
const kcase = p => { const shots=p.photos.slice(0,2).map((f,i)=>[f,'',i+(p.before?1:0)]); return `<article class="kcase"><div class="kcase-media">${shots.map(([f,l,i])=>`<figure${l==='Pirms'?' class="is-before"':''}><button class="kcase-open" data-project="${p.id}" data-photo="${i}" aria-label="Atvērt projektu: ${esc(p.title)}${l?', '+l.toLowerCase():''}"><img src="/images/${f}" alt="${esc(p.title)}${l?', '+l.toLowerCase():''}" width="900" height="675" loading="lazy"></button>${l?`<figcaption>${l}</figcaption>`:''}</figure>`).join('')}</div><h3>${esc(p.title)}</h3>${kText(p.description)}</article>`; };
const baItem = (p, heading='h2') => `<article class="ba"><div class="ba-frame" data-ba><img class="ba-after" src="/images/${p.photos[0]}" alt="${esc(p.title)}, pēc" width="900" height="675" loading="lazy"><img class="ba-before" src="/images/${p.before}" alt="${esc(p.title)}, pirms" width="900" height="675" loading="lazy"><span class="ba-tag ba-tag-before">Pirms</span><span class="ba-tag ba-tag-after">Pēc</span><span class="ba-handle" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 7-5 5 5 5M15 7l5 5-5 5"/></svg></span><input class="ba-range" type="range" min="0" max="100" value="50" aria-label="Salīdzināt virtuvi pirms un pēc: ${esc(p.title)}"></div><${heading}>${esc(p.title)}</${heading}><button type="button" class="ba-more" data-project="${p.id}" data-photo="0">Skatīt visus foto (${p.photos.length+1})</button></article>`;
const baPage = () => pageIntro('Iedvesmai','Virtuves pirms un pēc','Apskatiet, kā mainījušās klientu virtuves. Pabīdiet attēlu atdalītāju, lai salīdzinātu pirms un pēc.','Iedvesmai')+`<section class="section section-tight inspiration-page"><div class="ba-grid">${[...projects.filter(p=>p.case&&p.before&&p.categories.includes('virtuve')),...inspirationProjects].map(p=>baItem(p)).join('')}</div><div class="gallery-bottom inspiration-gallery-bottom"><a class="nk-button nk-button-outline" href="/musu-darbi/?kategorija=virtuve" data-event="cta_click" data-location="inspiration_gallery">Apskatīt visus virtuves projektus ${arrow}</a></div></section>`;
const kcases = id => `<div class="kcases">${projects.filter(p=>p.case&&p.categories.includes(id)&&p.featured).map(kcase).join('')}</div>`;
import { readFileSync as _rf } from 'node:fs';
const imgSizes = JSON.parse(_rf(new URL('../src/image-sizes.json', import.meta.url), 'utf8'));
// Vecās galerijas secība un pagaidu projektu numuri ir atsevišķā failā.
// Kur vecais kadrs jau ir projektā, attiecīgā grupa papildina esošo ierakstu.
const usedKitchenIds = new Set(kitchenGroups.map(g=>g.existingId).filter(Boolean));
let galleryProjects = [
  ...kitchenGroups.map(g=>{
    const current = g.existingId ? projects.find(p=>p.id===g.existingId) : null;
    if(g.existingId && !current) throw Error(`Galerijas projekts nav atrasts: ${g.existingId}`);
    const photos = [...new Set([...g.photos,...(current?.photos||[])])];
    return { id:current?.id||`archive-${g.sourceGroup.toLowerCase()}`, reviewId:g.reviewId, reviewPoor:!!g.reviewPoor,
      categories:g.categories, title:current?.title||'Virtuves projekts',
      description:current?.description||'', photos, provisional:!current };
  }),
  ...projects.filter(p=>!usedKitchenIds.has(p.id)).map(p=>({ ...p, reviewId:galleryReviewIds[p.id], photos:[...new Set(p.photos)] }))
];
// Jura atlasīto projektu secība galerijā. Iekšējie atlases ID paliek nemainīgi; klienta skatā numurus nerādām.
// Mainām tikai vienas kategorijas projektus, lai vairāku kategoriju projektu vieta citos filtros nemainītos.
const moveGalleryProjects = (list, category, ids, insertAt) => {
  const slots = list.flatMap((p,i)=>p.categories.length===1&&p.categories[0]===category?[i]:[]);
  const categoryProjects = slots.map(i=>list[i]);
  const selectedIds = new Set(ids);
  const picked = categoryProjects.filter(p=>selectedIds.has(p.reviewId));
  const remaining = categoryProjects.filter(p=>!selectedIds.has(p.reviewId));
  const position = Math.max(0, Math.min(typeof insertAt==='function'?insertAt(remaining):insertAt,remaining.length));
  const reordered = [...remaining.slice(0,position),...picked,...remaining.slice(position)];
  const result = [...list];
  slots.forEach((slot,i)=>{ result[slot]=reordered[i]; });
  return result;
};
galleryProjects = moveGalleryProjects(galleryProjects,'virtuve',[179,58,60,59,68,69,72,74,189,185,181],24);
// 174. projekts pašreizējā galerijā nav; pārējos Jura nosauktos skapjus izceļam sākumā.
galleryProjects = moveGalleryProjects(galleryProjects,'skapis',[175,84,93,92,139,90,88,141,142,148,172],0);
galleryProjects = moveGalleryProjects(galleryProjects,'vannasistaba',[117,157,161,160,163,162],list=>list.findIndex(p=>p.reviewId===113)+1);
galleryProjects = moveGalleryProjects(galleryProjects,'viesistaba',[77,127],Infinity);
if(galleryProjects.some(p=>!Number.isInteger(p.reviewId)) || new Set(galleryProjects.map(p=>p.reviewId)).size!==galleryProjects.length) throw Error('Galerijas atlases numuri nav pilnīgi vai atkārtojas');
await removeStaleGalleryPages(root, galleryProjects.map(project => project.id));
const galleryCard = p => { const f=p.photos[0],s=imgSizes[f]||[900,675];
  return `<article class="gallery-project" data-category="${p.categories.join(' ')}"><a href="/musu-darbi/${p.id}/" aria-label="${esc(p.title)}"><span class="gallery-project-image"><img src="/images/${esc(f)}" alt="${esc(p.title)}" width="${s[0]}" height="${s[1]}" loading="lazy"><span class="gallery-project-count">${p.photos.length>1?`+${p.photos.length-1} foto`:'1 foto'}</span></span></a></article>`;
};
const galleryGrid = () => `<div class="gallery-projects">${galleryProjects.map(galleryCard).join('')}</div>`;
const galleryLightbox = `<dialog id="lightbox" class="lightbox" aria-label="Foto skats"><button class="lb-close" type="button" aria-label="Aizvērt">×</button><button class="lb-nav lb-prev" type="button" aria-label="Iepriekšējais foto">‹</button><img id="lb-img" alt=""><button class="lb-nav lb-next" type="button" aria-label="Nākamais foto">›</button><p id="lb-count" class="lb-count"></p></dialog>`;
const galleryDetail = p => {
  const photos=p.photos.map((f,i)=>{const s=imgSizes[f]||[900,675];return `<figure><button class="gphoto-open" type="button"><img src="/images/${esc(f)}" alt="${esc(p.title)}, foto ${i+1}" width="${s[0]}" height="${s[1]}" loading="lazy"></button></figure>`;}).join('');
  return `<section class="section gallery-detail-intro"><p class="breadcrumbs"><a href="/">Sākums</a><span>/</span><a href="/musu-darbi/">Mūsu darbi</a></p><h1>${esc(p.title)}</h1></section><section class="section section-tight gallery-detail-section"><div class="gallery-detail-photos">${photos}</div>${galleryLightbox}<p class="gallery-detail-back"><a class="text-link" href="/musu-darbi/?kategorija=${p.categories[0]}">Visi šīs kategorijas darbi ${arrow}</a></p></section>`;
};
const grid = list => `<div class="projects-grid uniform-grid">${list.map(card).join('')}</div>`;
// Pakalpojumu bloks: virtuves ir galvenais virziens (kolāža), pārējās kategorijas ir saraksts.
// Kolāžas foto izvēlēti tā, lai tie nesakristu ar sākumlapas hero un "Realizētie projekti" foto.
// Kad citai kategorijai būs 3+ foto, tai var pievienot kolāžu tāpat.
const featuredCategory = 'virtuve';
const featuredCollage = ['sala','gaisa','kompakta'];
const categoryCards = () => {
  const feat = categories.find(c=>c.id===featuredCategory);
  const shots = featuredCollage.map(id=>projects.find(p=>p.id===id)).map(p=>({src:p.photos[0],alt:p.title}));
  const rest = categories.filter(c=>c!==feat);
  const collage = shots.map((s,i)=>`<img src="/images/${s.src}" alt="${esc(s.alt)}" width="800" height="${i===0?1000:600}" loading="lazy">`).join('');
  const rows = rest.map(c=>`<li><a href="/${c.path}/" data-event="category_select" data-category="${c.id}"><div class="service-row-text"><h3>${esc(c.label)}</h3><p>${esc(c.short)}</p></div>${arrow}</a></li>`).join('');
  return `<div class="services-layout"><a class="service-feature" href="/${feat.path}/" data-event="category_select" data-category="${feat.id}"><div class="collage">${collage}</div><div class="service-feature-copy"><h3>${esc(feat.label)} ${arrow}</h3><p>${esc(feat.short)}</p></div></a><ul class="service-rows">${rows}</ul></div>`;
};
const reviewById = new Map([...reviews,...nativeReviews.reviews].map(r => [r.id,r]));
if (reviewById.size !== reviews.length + nativeReviews.reviews.length) throw Error('Duplicate review ID');
const selectReviews = ids => ids.map(id => { const review = reviewById.get(id); if (!review) throw Error(`Missing review ${id}`); return review; });
const homeReviewIds = ['google-karlina-gatere','facebook-dace-milberga','web-3'];
const pageReviewIds = [
  'google-karlina-gatere','facebook-dace-milberga','web-3',
  'google-julia-staudza','facebook-erlens-ernstsons','web-2',
  'google-kg-knutsson','facebook-lasma-cerina','web-1',
  'web-4','web-5','web-6'
];
const reviewsForLanguage = (lang, slot) => selectReviews(slot === 'home'
  ? nativeReviews.featured[lang] || homeReviewIds
  : [...nativeReviews.reviews.filter(r => r.displayLanguages.includes(lang)).map(r => r.id), ...pageReviewIds]);
const reviewMeta = r => r.source==='google'
  ? `<div class="review-meta"><span class="review-source"><span class="review-source-icon review-source-icon-google" aria-hidden="true">G</span>Google</span><span class="review-stars" role="img" aria-label="${r.rating} no 5 zvaigznēm">★★★★★</span></div>`
  : r.source==='facebook'
    ? `<div class="review-meta"><span class="review-source"><span class="review-source-icon review-source-icon-facebook" aria-hidden="true">f</span>Facebook</span><span class="review-recommendation">Iesaka Lauras mēbeles</span></div>`
    : `<div class="review-meta"><span class="review-source">Klienta atsauksme</span></div>`;
const reviewAvatar = `<span class="review-avatar" aria-hidden="true"><svg viewBox="0 0 40 40" focusable="false"><circle cx="20" cy="14" r="6"/><path d="M8 34c0-7 5-11 12-11s12 4 12 11"/></svg></span>`;
const reviewCard = (r, lang=defaultLang) => {
  if (r.displayLanguages && !r.displayLanguages.includes(lang)) throw Error(`Review ${r.id} is not available in ${lang}`);
  const originalLanguage = r.originalLanguage || defaultLang;
  const translated = lang === originalLanguage ? undefined : reviewTranslations[lang]?.[r.id];
  if (lang !== originalLanguage && !translated) throw Error(`Missing ${lang} review translation: ${r.id}`);
  const text = (translated || r.text).replace(/[\u2013\u2014]/g,'-');
  const sentenceEnd = [...text.matchAll(/[.!?](?=\s|$)/g)].map(m=>m.index+1).find(pos=>pos>=120&&pos<=220);
  const cut = text.length>230 ? (sentenceEnd || text.lastIndexOf(' ',200)) : 0;
  const head = cut>0?text.slice(0,cut).trimEnd():text;
  const rest = cut>0?text.slice(cut).trimStart():'';
  return `<article class="review-card" data-review-id="${r.id}" data-review-source="${r.source}"><div class="review-bubble">${reviewMeta(r)}${translated?`<p class="review-translation">${esc(dicts[lang]['Tulkots no latviešu valodas'])}</p>`:''}<blockquote lang="${lang}">${rest?`<p class="rm"><span class="rm-head">${esc(head)}</span><span class="rm-dots" aria-hidden="true"> …</span><span class="rm-tail" hidden> ${esc(rest)}</span> <button type="button" class="rm-btn" aria-expanded="false">Lasīt vairāk</button></p>`:`<p>${esc(text)}</p>`}</blockquote></div><p class="review-author">${reviewAvatar}<span>${esc(r.author)}</span></p></article>`;
};
const reviewGrid = slot => `<!--reviews:${slot}-->`;
const homeServices = `<section id="mebeles" class="section"><div class="section-heading"><div><p class="eyebrow">01 / Pakalpojumi</p><h2>Ko mēs izgatavojam?</h2></div><p>No virtuves līdz garderobei. Mēbeles, kas iederas jūsu mājās.</p></div>${categoryCards()}</section>`;
const homeProjects = `<section id="darbi" class="section projects-section"><div class="section-heading"><div><p class="eyebrow">02 / Realizētie projekti</p><h2>Iedvesma jūsu mājām.</h2></div><p>Virtuves, skapji un pārdomāti risinājumi īstās mājās.</p></div>${grid(['peleka','skapis','prieksnams'].map(id=>projects.find(p=>p.id===id)))}<div class="gallery-bottom"><a class="text-link" href="/musu-darbi/">Visi mūsu darbi ${arrow}</a></div></section>`;
const homeReviews = `<section id="atsauksmes" class="section reviews-section"><div class="section-heading"><div><p class="eyebrow">Klientu pieredze</p><h2>Ko saka mūsu klienti</h2></div><a class="text-link" href="${reviewPath}">Visas atsauksmes ${arrow}</a></div>${reviewGrid('home')}</section>`;
let home = source.slice(source.indexOf('<main id="saturs">')+18,source.indexOf('</main>'));
home=home.replace(section('mebeles'),homeServices).replace(section('darbi'),homeProjects);
const homePrice=`<section id="cenas" class="section home-price"><div class="home-price-box"><div><p class="eyebrow">Cenas</p><h2>Cik maksās jūsu mēbeles?</h2><p>Apskatiet virtuvju cenu piemērus vai pastāstiet par savu ieceri, un sagatavosim individuālu piedāvājumu. Cenā ietveram projektēšanu, piegādi un montāžu.</p></div><div class="home-price-actions"><a class="button" href="/cenas/">Apskatīt cenu piemērus</a><a class="text-link" href="/kontakti/#pieteikums">Pieteikt konsultāciju ${arrow}</a></div></div></section>`;
const homeProcess=`<section id="process" class="section home-process"><div class="section-heading"><div><p class="eyebrow">Kā mēs strādājam</p><h2>No sarunas<br>līdz montāžai</h2></div><p>Pietiek ar ideju. Pārējo izplānosim kopā.</p></div><ol class="process-short"><li>Konsultācija</li><li>Uzmērīšana</li><li>3D projekts</li><li>Tāme un līgums</li><li>Ražošana</li><li>Montāža</li></ol><div class="gallery-bottom"><a class="text-link" href="/par-mums/">Kā noris process ${arrow}</a></div></section>`;
home=home.replace(section('cenas'),homePrice).replace(section('process'),homeProcess).replace(section('jautajumi'),'');
const tile=(href,img,label,alt,ev='',size=[1200,800])=>`<a class="nk-tile" href="${href}"${ev}><img src="${img.startsWith('/')?img:`/images/home/${img}.webp`}" alt="${esc(alt)}" width="${size[0]}" height="${size[1]}" loading="lazy"><span class="nk-tile-label">${esc(label)}</span></a>`;
const nkHero=`<section class="nk-hero" aria-label="Lauras mēbeles" data-hero><div class="nk-hero-slides"><img class="is-active" src="/images/home/hero-2.webp" alt="Virtuve bēšos toņos ar akmens raksta sienas paneli un dzīvojamo zonu" width="2000" height="1335" fetchpriority="high"><picture><source media="(max-width:760px)" srcset="/images/home/hero-3m.webp"><img src="/images/home/hero-3.webp" alt="Melna virtuve ar stikla vitrīnām, koka toņa virsmu un apaļu ēdamgaldu" width="1254" height="702" loading="eager" data-duration="3900"></picture><img src="/images/virtuves/gaisa-stura-virtuve-ar-ramja-fasadem-3.webp" alt="Gaišas virtuves detaļas ar rāmja fasādēm un misiņa toņa izlietni" width="1400" height="1050" loading="eager"></div><div class="nk-hero-copy"><p class="nk-hero-since">ANNO 2008</p><h1 data-i18n-key="home.hero.title">Virtuves un citas mēbeles<span class="nk-hero-break"><br></span> pēc pasūtījuma</h1><div class="nk-hero-actions"><a class="nk-button" href="/virtuves/" data-event="cta_click" data-location="hero">Apskatīt virtuves</a><a class="nk-button nk-button-ghost" href="/kontakti/#pieteikums" data-event="cta_click" data-location="hero">Sazināties</a></div></div><button class="nk-hero-pause" type="button" aria-label="Apturēt bilžu maiņu" data-hero-pause><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path class="nk-hero-icon-pause" d="M9 6v12m6-12v12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path class="nk-hero-icon-play" d="m9 6 9 6-9 6z" fill="currentColor"/></svg></button></section>`;
const homeTiles=`<section id="mebeles" class="section nk-section"><h2 class="nk-heading">Ko mēs izgatavojam</h2><div class="nk-tiles nk-tiles-3">${tile('/virtuves/','/images/category/virtuve.webp','Virtuves iekārtas',categories.find(c=>c.id==='virtuve').heroAlt,' data-event="category_select" data-category="virtuve"',[1600,1066])}${tile('/skapji/','skapji','Iebūvējamie skapji','Iebūvējamais skapis līdz griestiem ar bēšām fasādēm un melniem rokturiem',' data-event="category_select" data-category="skapis"')}${tile('/vannasistabas-mebeles/','/images/category/vannasistaba.webp','Vannas istabas mēbeles',categories.find(c=>c.id==='vannasistaba').heroAlt,' data-event="category_select" data-category="vannasistaba"',[1100,1467])}</div><p class="nk-more"><a class="nk-button nk-button-outline" href="/pakalpojumi/">Visi mēbeļu veidi</a></p></section>`;
const homeManufacture=`<section class="section home-manufacture" aria-labelledby="home-manufacture-title"><div class="home-manufacture-copy"><p class="eyebrow">Pašu ražotne Rīgā</p><h2 id="home-manufacture-title">Mūsu klients maksā par kvalitāti!</h2><p>Mēbeļu detaļas izgatavojam paši savā ražotnē. Vienā adresē atrodas arī mūsu birojs ar ekspozīciju un noliktavas. Par pasūtījumu rūpējamies no projektēšanas līdz piegādei un montāžai.</p><a class="nk-link" href="/par-mums/#razotne">Iepazīstiet mūsu ražotni</a></div><div class="home-manufacture-media"><img src="/images/home/razotne-gatava-virtuve.jpg" alt="Gatava virtuve ar koka faktūras fasādēm un gaišu darba virsmu" width="1672" height="941" loading="lazy"></div></section>`;
const homeFeature=`<section id="darbi" class="section nk-feature"><div class="nk-feature-media"><img class="nk-feature-main" src="/images/virtuves/gaisa-virtuve-ar-pussalu-1.webp" alt="Gaiša virtuve ar pussalu, augstajiem skapjiem un sēdvietām pie letes" width="756" height="1008" loading="lazy"><img class="nk-feature-side" src="/images/virtuves/gaisa-virtuve-ar-pussalu-2.webp" alt="Tās pašas virtuves izlietnes zona un stiklotie augšējie skapji" width="756" height="1008" loading="lazy"></div><div class="nk-feature-text"><p class="nk-eyebrow nk-eyebrow-dark">Realizēts projekts</p><h2>Gaiša virtuve ar pussalu</h2><p>Gaišas fasādes un stiklotie augšējie skapji rada vieglu kopskatu. Pussala ar sēdvietām savieno virtuves darba zonu ar ēdamzonu.</p><p class="nk-feature-links"><a class="nk-link" href="/musu-darbi/">Visi mūsu darbi</a><a class="nk-link" href="/virtuves/">Virtuves pēc pasūtījuma</a></p></div></section>`;
const homeInspirationIds=['k01','k10','before-after-ramja-virtuve'];
const homeInspirationProjects=homeInspirationIds.map(id=>[...projects,...inspirationProjects].find(p=>p.id===id));
const homeInspiration=`<section class="section home-inspiration" aria-labelledby="home-inspiration-title"><div class="home-inspiration-head"><div><p class="eyebrow" data-i18n-key="home.inspiration.eyebrow">Iedvesmai</p><h2 id="home-inspiration-title">Virtuves pirms un pēc</h2></div><p>Pabīdiet attēlu atdalītāju, lai redzētu pārvērtības.</p></div><div class="ba-grid">${homeInspirationProjects.map(p=>baItem(p,'h3')).join('')}</div><div class="home-inspiration-action"><a class="nk-button nk-button-outline" href="/iedvesmai/" data-event="cta_click" data-location="home_inspiration">Apskatīt vēl</a></div></section>`;
const exportCountries=[['Vācija','de'],['Austrija','at'],['Nīderlande','nl'],['Lielbritānija','gb'],['Norvēģija','no'],['Somija','fi'],['Beļģija','be'],['Zviedrija','se'],['Igaunija','ee'],['Luksemburga','lu'],['Ungārija','hu']];
const homeExport=`<section class="section home-export" aria-labelledby="home-export-title"><div class="home-export-media"><img src="/images/home/eksports-norvegija.jpg" alt="Lauras mēbeļu furgons uz ceļa Norvēģijas kalnu ainavā" width="1152" height="2048" loading="lazy"></div><div class="home-export-copy"><p class="eyebrow">Ārpus Latvijas</p><h2 id="home-export-title">Mūsu eksporta pieredze</h2><p>Ārvalstu pasūtījumiem nodrošinām pilnu ciklu: projektēšanu, izgatavošanu savā ražotnē Rīgā, piegādi un montāžu.</p><ul class="home-export-countries">${exportCountries.map(([country,flag])=>`<li><img src="/flags/${flag}.svg" alt="" width="24" height="18" loading="lazy">${esc(country)}</li>`).join('')}</ul><a class="nk-link" href="/par-mums/">Vairāk par mums</a></div></section>`;
const homeTiles2=`<section class="section nk-section nk-section-sub"><div class="nk-tiles nk-tiles-sub">${tile('/cenas/','cenas','Cenas','Fasāžu un plātņu krāsu paraugu vēdekļi uz galda')}<a class="nk-tile nk-tile-text" href="/kontakti/"><span class="nk-tile-text-body"><span class="nk-tile-text-title">Kontakti</span><span>Pastāstiet par savu ieceri. Iesākumam pietiek ar ideju.</span><span class="nk-tile-text-contact">+371 2914 2364<br>+371 2947 2242<br>info@laurasmebeles.lv</span></span></a></div></section>`;
home=home.replace(/<section class="hero"[\s\S]*?<\/section>/,nkHero);
home=home.replace(/<section id="mebeles"[\s\S]*?<\/section>/,()=>homeTiles).replace(section('pieteikums'),'').replace(/<section id="darbi"[\s\S]*?<\/section>/,()=>homeFeature).replace(/<section id="cenas"[\s\S]*?<\/section>/,'').replace(/<section id="process"[\s\S]*?<\/section>/,'');
home=home.replace(/<section class="testimonial[\s\S]*?<\/section>/,homeReviews);
home=home.replace(homeTiles,homeTiles+homeManufacture).replace(homeFeature,homeFeature+homeInspiration+homeExport);
const statsBand=`<section class="stats-band" aria-label="Lauras mēbeļu pieredze un darba process"><dl>${[
  ['Kopš 2008. gada','Mēbeles pēc pasūtījuma',`<path d="M3 10a9 9 0 1 1 2.8 8.5M3 4v6h6"/><path d="M12 7v5l3 2"/>`],
  ['4 600+','Izgatavotas virtuves iekārtas',`<path d="M3 3v18h18v-5H8V3H3Z"/><path d="M3 7h2M3 11h2M3 15h2M7 21v-2M11 21v-2M15 21v-2m-3-7 1-4 6-6 3 3-6 6-4 1Zm5-8 3 3"/>`],
  ['Pašu ražotne Rīgā','Mēbeļu detaļas izgatavojam paši',`<path d="M3 21V8l9-5 9 5v13H3Z"/><path d="M8 21v-8h8v8M7 9h.01M12 9h.01M17 9h.01M8 17h8"/>`],
  ['Pilns process','No projekta līdz montāžai',`<path d="M4 12h16"/><circle cx="4" cy="12" r="2" fill="var(--paper)"/><circle cx="12" cy="12" r="2" fill="var(--paper)"/><circle cx="20" cy="12" r="2" fill="var(--paper)"/>`]
].map(([n,l,i])=>`<div><svg class="stat-icon" viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${i}</svg><dt${n==='Pašu ražotne Rīgā'?' data-i18n-key="home.stats.workshop.title"':''}>${n}</dt><dd><strong${n==='Pašu ražotne Rīgā'?' data-i18n-key="home.stats.workshop.description"':''}>${l}</strong></dd></div>`).join('')}</dl></section>`;
home=home.replace(/(<section class="nk-hero"[\s\S]*?<\/section>)/,`$1${statsBand}`);
home=home.replaceAll('href="#pieteikums"','href="/kontakti/#pieteikums"').replaceAll('href="#kontakti"','href="/kontakti/"').replaceAll('href="#cenas"','href="/cenas/"').replaceAll('href="#darbi"','href="/musu-darbi/"').replaceAll('href="#par-mums"','href="/par-mums/"');
home=home.replace(homeReviews,homeReviews+homeTiles2);
await save('', 'Virtuves un citas mēbeles pēc pasūtījuma | Lauras mēbeles',home,'Specializējamies virtuves mēbelēs. Savā ražotnē Rīgā izgatavojam arī skapjus un citas mēbeles pēc pasūtījuma. Apskatiet mūsu darbus un sazinieties ar mums.');
const topImg={virtuve:'virtuves.webp',skapis:'skapji.webp',vannasistaba:'vannasistabas.webp',prieksnams:'top-prieksnams.webp',viesistaba:'top-viesistaba.webp',citas:'top-citas.webp'};
const serviceGrid=()=>`<div class="nk-service-grid">${categories.map(c=>{const src=c.heroImage?`/images/${c.heroImage}`:`/images/home/${topImg[c.id]}`;const size=c.heroSize||imgSizes[c.heroImage]||[1000,1250];return `<a class="nk-service-card${c.heroAspect==='portrait'?' nk-service-card-portrait':''}" href="/${c.path}/" data-event="category_select" data-category="${c.id}"><img src="${src}" alt="${esc(c.heroAlt||`${c.label}, realizēts piemērs`)}" width="${size[0]}" height="${size[1]}" loading="lazy"><span class="nk-service-body"><h2>${esc(c.label)}</h2><p>${esc(c.short)}</p></span></a>`;}).join('')}</div>`;
await save('pakalpojumi','Mēbeles pēc pasūtījuma dažādām telpām | Lauras mēbeles',pageIntro('Pakalpojumi','Mēbeles katrai telpai','Projektējam un izgatavojam virtuves, skapjus un citas mēbeles pēc pasūtījuma. Pielāgojam tās jūsu telpas izmēriem, ikdienai un gaumei.').replace(/<p class="breadcrumbs">[\s\S]*?<\/p>/,'')+`<section class="section section-tight nk-services">${serviceGrid()}${cta('Sāksim ar jūsu ieceri')}</section>`,'Virtuves, skapji, priekšnama, vannas istabas un viesistabas mēbeles pēc pasūtījuma. Izvēlieties mēbeļu veidu un apskatiet mūsu darbus.');
for (const c of categories) {
  const heroSrc=c.heroImage?`/images/${c.heroImage}`:`/images/home/${topImg[c.id]}`;
  const heroSize=c.heroSize||imgSizes[c.heroImage]||[1000,1250];
  const body=`<section class="nk-cat-top"><div class="nk-cat-top-copy">${crumbs(c.label)}<h1>${esc(c.title)}</h1><p>${esc(c.intro)}</p>${c.notice?`<p class="nk-cat-note"><strong>Svarīgi!</strong> ${esc(c.notice)}</p>`:''}<div class="nk-cat-top-actions"><a class="nk-button nk-button-dark" href="/kontakti/#pieteikums">Saņemt cenas piedāvājumu</a><a class="nk-button nk-button-outline" href="/musu-darbi/?kategorija=${c.id}" data-event="cta_click" data-location="service_hero_gallery" data-category="${c.id}">Atvērt fotogaleriju</a></div></div><figure class="nk-cat-top-media nk-cat-top-media-${c.heroAspect||'portrait'}"><img src="${heroSrc}" alt="${esc(c.heroAlt||`${c.label}, realizēts piemērs`)}" width="${heroSize[0]}" height="${heroSize[1]}" fetchpriority="high"></figure></section>
  <section id="projekti" class="section projects-section"><div class="section-heading"><div><p class="eyebrow">${esc(c.label)} / Mūsu darbi</p><h2>${esc(c.works)}</h2></div></div>${kcases(c.id)}<div class="gallery-bottom service-gallery-bottom"><a class="nk-button nk-button-outline service-gallery-link" href="/musu-darbi/?kategorija=${c.id}" data-event="cta_click" data-location="service_gallery" data-category="${c.id}">${esc(c.gallery)} ${arrow}</a></div></section>
  ${c.extra?`<section class="section nk-extra"><h2>${esc(c.extra.title)}</h2><div class="nk-extra-cols">${c.extra.items.map(([t,p,img,alt])=>`<article class="nk-extra-item">${img?`<img src="/images/${esc(img)}" alt="${esc(alt)}" width="300" height="400" loading="lazy" decoding="async">`:''}<div><h3>${esc(t)}</h3><p>${esc(p)}</p></div></article>`).join('')}</div></section>`:''}
  <section class="section"><div class="section-heading"><div><p class="eyebrow"${c.id==='virtuve'?'':' data-i18n-key="category.planning.eyebrow"'}>Pirms pirmās sarunas</p><h2>${esc(c.discuss||'Ko pārrunāsim?')}</h2></div></div><div class="steps">${c.considerations.map(([title,text],i)=>`<article><span class="step-number">0${i+1}</span><h3>${esc(title)}</h3><p>${esc(text)}</p></article>`).join('')}</div><div class="service-price"><h3>${esc(c.priceTitle)}</h3><p>${esc(c.priceText)}</p><a class="text-link" href="/cenas/">Vairāk par cenu ${arrow}</a></div></section>`;
  await save(c.path,`${c.metaTitle||c.title} | Lauras mēbeles`,body,c.metaDesc||c.intro);
}
await save('musu-darbi','Mūsu darbi un mēbeļu fotogalerija | Lauras mēbeles',pageIntro('Mūsu darbi','Mūsu darbi','','Galerija','gallery-page-intro')+`<section class="section section-tight"><div class="filters" role="group" aria-label="Atlasīt projektus"><button data-filter="all" class="active" aria-pressed="true">Visi darbi</button>${categories.map(c=>`<button data-filter="${c.id}" aria-pressed="false">${esc(c.label)}</button>`).join('')}</div><p id="gallery-count" class="gallery-note" aria-live="polite"></p>${galleryGrid()}<button id="gallery-more" class="gallery-more" type="button" hidden>Rādīt vēl projektus</button></section>`,'Apskatiet mūsu izgatavotās virtuves, skapjus un citas mēbeles. Atlasiet darbus pēc mēbeļu veida un atrodiet idejas savām mājām.');
for (const p of galleryProjects) await save(`musu-darbi/${p.id}`,`${p.title} | Lauras mēbeles`,galleryDetail(p),'Apskatiet šī projekta fotogrāfijas.',{reviewOnly:true,ogPhoto:p.photos[0]});
await save('iedvesmai','Virtuves pirms un pēc | Lauras mēbeles',baPage(),'Apskatiet Lauras mēbeļu virtuves pirms un pēc mēbeļu izgatavošanas un uzstādīšanas. Salīdziniet reālus virtuves projektus un atrodiet idejas savām mājām.');
// "Par mums": vērtību punkti ar bildi, kas mainās ritinot (platā ekrānā); mobilajā katram punktam sava bilde.
// Punktam bez foto (pieredze) labajā pusē rāda lielu gadu skaitli. Komandas un darbnīcas foto vēl jāiegūst no klienta.
const values=[
  {title:'Pielāgoti risinājumi',text:'Katru mēbeli veidojam konkrētai telpai un ikdienas vajadzībām. Viens no mūsu projektiem apvieno virtuvi un nolaižamu gultu vienā telpā.',img:'gulta-atverta.webp',alt:'Virtuve un atvērta nolaižamā gulta vienā telpā',w:1400,h:1050},
  {title:'Kvalitāte un materiāli',text:'Fasādes, virsmas un detaļas veido kopējo iespaidu. Materiālus izvēlamies kopā ar jums, ņemot vērā vēlamo izskatu, ikdienas lietošanu un budžetu.',img:'materiali-b.webp',alt:'Gaiša virtuve ar rakstainu salas virsmu',w:800,h:1000},
  {title:'Uzmanība detaļām',text:'Pievēršam uzmanību pat vissīkākajām detaļām, lai mēbeles būtu pārdomātas gan izskatā, gan lietošanā.',img:'detala.webp',alt:'Mēbeļu detaļa tuvplānā',w:800,h:1000},
  {title:'Pieredze un ražotne',text:'Virtuves un citas mēbeles projektējam un izgatavojam savā ražotnē. Strādājam gan ar privātiem klientiem, gan ar dizaineriem un uzņēmumiem.',figure:'2008'}
];
const valuesBlock=`<section class="section about-rows">${values.map(v=>`<article class="about-row"><div class="about-row-media">${v.img?`<img src="/images/${v.img}" alt="${esc(v.alt)}" width="${v.w}" height="${v.h}" loading="lazy">`:`<div class="about-figure" aria-hidden="true"><span>${v.figure}</span></div>`}</div><div class="about-row-text"><h2>${esc(v.title)}</h2><p>${esc(v.text)}</p></div></article>`).join('')}</section>`;
const aboutProcess=`<section id="process" class="section"><div class="section-heading"><div><p class="eyebrow">Kā mēs strādājam</p><h2>No sarunas<br>līdz montāžai</h2></div><p>Izrunājam ieceri, saskaņojam risinājumu un vienojamies par izgatavošanu un uzstādīšanu.</p></div>${section('process').match(/<div class="steps">[\s\S]*<\/div>/)[0]}${cta('Pastāstiet par savu ieceri','Iesākumam pietiek ar ideju.')}</section>`;
const partnerIcons={des:`<path d="M3 21l3.5-.8L19 7.7 16.3 5 3.8 17.5 3 21Z"/><path d="m14.5 6.8 2.7 2.7"/>`,shop:`<path d="M4 9l1.5-5h13L20 9M4 9v11h16V9M4 9h16M9 20v-6h6v6"/>`,cup:`<path d="M5 8h12v6a5 5 0 0 1-5 5h-2a5 5 0 0 1-5-5V8Z"/><path d="M17 10h1.5a2.5 2.5 0 0 1 0 5H17M8 3v2M12 3v2"/>`,globe:`<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>`,build:`<path d="M4 21V5l8-2v18M12 8h8v13M4 21h16M8 8h1M8 12h1M8 16h1M15 12h1M15 16h1"/>`};
const partners=[
  ['Ilze Svence','Dizainere','des','ilze-svence.webp'],
  ['Vita Purcēna','Dizainere un mēbeļu projektētāja','des','vita-purcena.webp'],
  ['Veikals Electrolux','Sadarbības partneris','shop','electrolux.webp'],
  ['Hooligaan Bubble Tea & Coffee','Sadarbības partneris','cup','hooligan.webp'],
  ['Tison Bygg & Snickeri AB','Sadarbības partneris Zviedrijā','globe','tison.webp'],
  ['R.A.S.A. Co','Sadarbības partneris','build','rasa.webp'],
  ['Prenta','Sadarbības partneris','shop','prenta.webp'],
  ['DecoRiga','Sadarbības partneris','shop','decoriga.webp'],
  ['Korte','Sadarbības partneris','build','korte.webp'],
  ['ARI Stone','Sadarbības partneris','build','aristone.webp']
];
const partnersBlock=`<section class="section partners-section"><div class="section-heading"><div><p class="eyebrow">Sadarbība</p><h2>Mūsu sadarbības<br>partneri</h2></div><p>Mēbeles veidojam kopā ar dizaineriem un uzņēmumiem, kuri mums uzticas.</p></div><ul class="partner-list">${partners.map(([n,r,i])=>`<li><svg class="partner-icon" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${partnerIcons[i]}</svg><div><h3>${esc(n)}</h3><p>${esc(r)}</p></div></li>`).join('')}</ul><div class="export-row"><h3>Mūsu eksporta pieredze</h3><ul>${exportCountries.map(([c,f])=>`<li><img src="/flags/${f}.svg" alt="" width="20" height="15" loading="lazy">${esc(c)}</li>`).join('')}</ul></div></section>`;
const abIntro=`<section class="section ab-intro">${crumbs('Par mums')}<div class="ab-intro-grid"><div class="ab-intro-text"><p class="eyebrow">Par mums</p><h1>No pirmās skices līdz mēbelēm jūsu mājās</h1><p>Kopš 2008. gada projektējam un izgatavojam mēbeles pēc pasūtījuma. Mūsu specialitāte ir virtuves mēbeles, bet mūsu ražotnē top arī skapji un mēbeles citām telpām. Katru risinājumu pielāgojam konkrētai vietai un tam, kā jūs to lietosiet ikdienā.</p><p>Visu pasūtījuma ceļu nodrošinām paši: projektējam, izgatavojam mēbeļu detaļas savā ražotnē, piegādājam un uzstādām. Ražotne, noliktavas un birojs ar ekspozīciju atrodas vienuviet Matīsa ielā 78A, Rīgā. Strādājam gan ar privātiem klientiem, gan ar dizaineriem un uzņēmumiem, arī ārpus Latvijas.</p></div><div class="ab-intro-media"><img src="/images/par-mums/razotne-darbinieks.webp" alt="Lauras mēbeļu darbinieks pie iekārtas uzņēmuma ražotnē" width="840" height="1120"><img src="/images/par-mums/razotne-iekarta.webp" alt="Iekārta mēbeļu detaļu izgatavošanai Lauras mēbeļu ražotnē" width="840" height="1120"></div></div></section>`;
const abCards=[{t:'Pielāgoti risinājumi',x:'Katru mēbeli veidojam konkrētai telpai un ikdienas vajadzībām, lai uzglabāšana un izvietojums būtu ērti lietošanā.',i:'par-mums/pielagoti.webp',a:'Gaiša stūra virtuve ar aizvērtām un atvērtām durvīm un atvilktnēm'},{t:'Kvalitāte un materiāli',x:'Fasādes, virsmas un citas detaļas izvēlamies kopā ar jums, lai mēbeles būtu kvalitatīvas un atbilstu jūsu ikdienai.',i:'par-mums/materiali.webp',a:'Skapja fasāde ar rievotu joslu un izgaismotu griestu apmali, blakus marmora raksta akmens siena un virsma'},{t:'Uzmanība detaļām',x:'Pievēršam uzmanību pat vissīkākajām detaļām, lai mēbeles būtu pārdomātas gan izskatā, gan lietošanā.',i:'par-mums/detalas.webp',a:'Misiņa toņa jaucējkrāns, izlietne un rokturi uz akmens virsmas'}];
const abValues=`<section class="section ab-cards" aria-labelledby="ab-values-title"><div class="ab-cards-heading"><p class="eyebrow">Mūsu pieeja</p><h2 id="ab-values-title">Kas raksturo mūsu darbu</h2></div>${abCards.map(c=>{const s=c.w&&c.h?[c.w,c.h]:imgSizes[c.i]||[1400,1050];return `<article><img src="/images/${c.i}" alt="${esc(c.a)}" width="${s[0]}" height="${s[1]}" loading="lazy"><h3>${esc(c.t)}</h3><p>${esc(c.x)}</p></article>`;}).join('')}</section>`;
const abSteps=[['Konsultācija','Pārrunājam vēlmes, budžetu un telpas iespējas.'],['Uzmērīšana','Noskaidrojam telpas izmērus un tehnikas izvēli.'],['3D projekts','Pirms ražošanas varat novērtēt izkārtojumu, krāsas un materiālus.'],['Tāme un līgums','Vienojamies par projektu, cenu un izgatavošanas termiņu.'],['Ražošana','Mēbeļu detaļas izgatavojam savā ražotnē. Kad viss ir gatavs, sazināmies ar jums.'],['Montāža','Vienojamies par montāžas laiku un uzstādām mēbeles jūsu mājās.']];
const abProcessSteps=[['Pārrunājam un uzmērām','Noskaidrojam jūsu vēlmes, budžetu un telpas iespējas. Uzmērām telpu, lai varētu izstrādāt tai piemērotu risinājumu.'],['Projektējam un saskaņojam','Sagatavojam 3D projektu, izvēlamies materiālus un aprīkojumu. Pirms ražošanas vienojamies par cenu, izgatavošanas termiņu un noslēdzam līgumu.'],['Izgatavojam un uzstādām','Mēbeļu detaļas izgatavojam savā ražotnē un saskaņotajā laikā uzstādām mēbeles jūsu mājās.']];
const abProcess=`<section id="process" class="section ab-process"><p class="eyebrow">Kā mēs strādājam</p><h2>No sarunas līdz montāžai</h2><ol class="ab-process-steps">${abProcessSteps.map(([t,x])=>`<li class="ab-step"><h3>${t}</h3><p>${x}</p></li>`).join('')}</ol><div class="ab-aftercare"><h3>Garantija un palīdzība arī vēlāk</h3><p>Savām izgatavotajām mēbelēm nodrošinām garantiju un pēcgarantijas servisu. Ja laika gaitā nepieciešams remonts vai detaļas nomaiņa, sazinieties ar mums, un kopā atradīsim risinājumu.</p></div></section>`;
const abFactory=`<section id="razotne" class="section ab-factory" aria-labelledby="ab-factory-title"><div class="ab-factory-copy"><p class="eyebrow">Pašu ražotne Rīgā</p><h2 id="ab-factory-title">Izgatavojam paši</h2><p>Mēbeļu detaļas izgatavojam savā ražotnē Matīsa ielā. Paši pārraugām darbu no detaļu sagatavošanas līdz gatavai mēbelei.</p></div><div class="ab-factory-clips"><figure class="ab-factory-media"><video controls playsinline preload="none" poster="/images/par-mums/darbnica-darbs.webp" aria-label="Darbs Lauras mēbeļu ražotnē"><source src="/video/razotne-darbs.mp4" type="video/mp4">Jūsu pārlūks neatbalsta video atskaņošanu.</video><figcaption>Darbs ražotnē</figcaption></figure><figure class="ab-factory-media"><video controls playsinline preload="none" poster="/images/par-mums/razotne-iekarta.webp" aria-label="Iekārta darbībā Lauras mēbeļu ražotnē"><source src="/video/razotne-iekarta.mp4" type="video/mp4">Jūsu pārlūks neatbalsta video atskaņošanu.</video><figcaption>Ražošanas iekārta</figcaption></figure></div></section>`;
const abPartners=`<section class="section ab-partners" aria-labelledby="ab-partners-title"><div class="ab-partners-intro"><div><p class="eyebrow">Sadarbība</p><h2 id="ab-partners-title">Sadarbības partneri</h2></div><p class="ab-lead">Strādājam kopā ar dizaineriem un uzņēmumiem Latvijā un ārpus tās.</p></div><ul class="ab-partner-grid">${partners.map(([n,r,,img],i)=>`<li><div class="ab-partner-badge ab-partner-badge-${img.replace('.webp','')}${i<2?' ab-partner-badge-person':''}"><img src="/images/partneri/${img}" alt="" width="160" height="160" loading="lazy"></div><strong>${esc(n)}</strong>${i<2?`<span class="ab-partner-role">${esc(r)}</span>`:''}</li>`).join('')}</ul><div class="export-row"><h3>Mūsu eksporta pieredze</h3><ul>${exportCountries.map(([c,f])=>`<li><img src="/flags/${f}.svg" alt="" width="20" height="15" loading="lazy">${esc(c)}</li>`).join('')}</ul></div>${cta('Pastāstiet par savu ieceri','Iesākumam pietiek ar ideju.')}</section>`;
await save('par-mums','Par mums | Lauras mēbeles',`<div class="ab">${abIntro}${abProcess}${abFactory}${abValues}${abPartners}</div>`,'Lauras mēbeles kopš 2008. gada projektē un izgatavo virtuves mēbeles, skapjus un citas mēbeles pēc pasūtījuma savā ražotnē Rīgā.');
const pricingIntro = `<section class="section price-top">${crumbs('Cenas')}<div class="price-top-layout"><div class="price-top-main"><p class="eyebrow">Cenu piemēri</p><h1>Cik maksā virtuve pēc pasūtījuma?</h1><p>Pieci virtuves piemēri palīdz saprast iespējamo budžetu. Gala cena ir atkarīga no izmēriem, materiāliem un aprīkojuma.</p></div><div class="price-top-assurance"><p class="eyebrow">Skaidras izmaksas</p><h2>Kas iekļauts sākumcenā?</h2><p>Sākumcenā iekļauta projektēšana, izgatavošana, piegāde un montāža visā Latvijā. Pasūtījumiem ārvalstīs transporta un montāžas izmaksas aprēķinām atsevišķi. Gala cenu saskaņojam pirms izgatavošanas.</p></div></div></section>`;
const priceCta = example => `<a class="button price-example-cta" href="/kontakti/?piemers=${example}#lead-form" data-event="cta_click" data-location="price_example" data-example="${example}">Vēlos līdzīgu virtuvi ${arrow}</a>`;
const priceExample = `<section id="virtuves-cenas-piemers" class="section price-example price-example-straight"><div class="price-example-media" data-price-animation><img class="price-example-sketch" src="/images/cenas/taisna-virtuve-skice.webp" alt="" aria-hidden="true" width="1557" height="1010" loading="eager"><img class="price-example-render" src="/images/cenas/taisna-virtuve-3d.webp" alt="Taisnas virtuves 3D vizualizācija" width="1347" height="874" loading="eager"><span class="price-example-media-label">No skices līdz 3D vizualizācijai</span></div><div class="price-example-copy"><p class="eyebrow">Virtuves cenas piemērs</p><h2>Taisna virtuve gar vienu sienu</h2><p class="price-example-price">Cena sākot no 4 400 €</p><p><strong>Izkārtojums.</strong> Aptuveni 3,2–3,6 m gar vienu sienu.</p><p><strong>Komplektācija.</strong> Augšējie skapji ar antresola daļu, divas augsto skapju kolonnas, darba virsma un sienas panelis.</p>${priceCta('taisna')}</div></section>`;
const priceExampleTwo = `<section class="section price-example price-example-alt price-example-light"><div class="price-example-media" data-price-animation><img class="price-example-sketch" src="/images/cenas/gaisa-stura-virtuve-skice.webp" alt="" aria-hidden="true" width="1451" height="1084" loading="lazy"><img class="price-example-render" src="/images/cenas/gaisa-stura-virtuve-3d.webp" alt="Gaišas L veida virtuves 3D vizualizācija" width="1157" height="864" loading="lazy"><span class="price-example-media-label">No skices līdz 3D vizualizācijai</span></div><div class="price-example-copy"><p class="eyebrow">Virtuves cenas piemērs</p><h2>Gaiša L veida virtuve dzīvoklim</h2><p class="price-example-price">Cena sākot no 5 700 €</p><p><strong>Izkārtojums.</strong> Aptuveni 2,2 m + 2,4 m gar divām sienām, ar augsto skapi.</p><p><strong>Komplektācija.</strong> Augšējie skapji ar antresola daļu, darba virsma un sienas panelis, atvilktnes un vieta iebūvējamai tehnikai.</p>${priceCta('gaisa-l-veida')}</div></section>`;
const priceExampleThree = `<section class="section price-example"><div class="price-example-media" data-price-animation><img class="price-example-sketch" src="/images/cenas/stura-virtuve-skice.webp" alt="" aria-hidden="true" width="1641" height="959" loading="lazy"><img class="price-example-render" src="/images/cenas/stura-virtuve-3d.webp" alt="Pelēkas L veida virtuves 3D vizualizācija" width="1378" height="805" loading="lazy"><span class="price-example-media-label">No skices līdz 3D vizualizācijai</span></div><div class="price-example-copy"><p class="eyebrow">Virtuves cenas piemērs</p><h2>L veida virtuve privātmājai</h2><p class="price-example-price">Cena sākot no 6 900 €</p><p><strong>Izkārtojums.</strong> Aptuveni 2,4 m + 3,2 m gar divām sienām, ar augstajiem un augšējiem skapjiem.</p><p><strong>Komplektācija.</strong> Cenas piemēram paredzētas EGGER lamināta fasādes, darba virsma un sienas panelis.</p>${priceCta('egger-l-veida')}</div></section>`;
const priceExampleFour = `<section class="section price-example price-example-premium"><div class="price-example-media" data-price-animation><img class="price-example-sketch" src="/images/cenas/virtuve-ar-vitrinu-skice.webp" alt="" aria-hidden="true" width="1618" height="972" loading="lazy"><img class="price-example-render" src="/images/cenas/virtuve-ar-vitrinu-3d.webp" alt="L veida virtuves 3D vizualizācija ar vitrīnu un apgaismojumu" width="1340" height="805" loading="lazy"><span class="price-example-media-label">No skices līdz 3D vizualizācijai</span></div><div class="price-example-copy"><p class="eyebrow">Virtuves cenas piemērs</p><h2>L veida virtuve ar izgaismotu vitrīnu un dziļo antresola daļu</h2><p class="price-example-price">Cena sākot no 9 600 €</p><p><strong>Izkārtojums.</strong> Aptuveni 3 m + 3,5 m gar divām sienām, ar augstajiem skapjiem un vitrīnu.</p><p><strong>Komplektācija.</strong> Krāsotas MDF fasādes, DEKTON keramikas darba virsma, HPL sienas panelis un vitrīna ar LED apgaismojumu.</p>${priceCta('vitrina-l-veida')}</div></section>`;
const priceExampleFive = `<section class="section price-example price-example-alt price-example-island"><div class="price-example-media" data-price-animation><img class="price-example-sketch" src="/images/cenas/virtuve-ar-salu-skice.webp" alt="" aria-hidden="true" width="1555" height="1011" loading="lazy"><img class="price-example-render" src="/images/cenas/virtuve-ar-salu-3d.webp" alt="Virtuves ar atsevišķu salu 3D vizualizācija" width="1407" height="915" loading="lazy"><span class="price-example-media-label">No skices līdz 3D vizualizācijai</span></div><div class="price-example-copy"><p class="eyebrow">Virtuves cenas piemērs</p><h2>Virtuve ar salu</h2><p class="price-example-price">Cena sākot no 8 500 €</p><p><strong>Izkārtojums.</strong> Darba zona gar vienu sienu un atsevišķa sala ar vietu sēdēšanai.</p><p><strong>Komplektācija.</strong> Augšējie skapji, stikla vitrīna un vieta sadzīves tehnikai. Materiālus un aprīkojumu precizēsim piedāvājumā.</p>${priceCta('ar-salu')}</div></section>`;
const pricingNote = `<aside class="section price-examples-note" aria-label="Par cenu piemēriem"><p class="price-examples-note-label">Par cenu piemēriem</p><p>3D attēli rāda iespējamu izkārtojumu. Sākuma cena attiecas uz aprakstīto komplektāciju; attēlā redzamās detaļas un jūsu izvēles var mainīt gala cenu. Katram pasūtījumam sagatavojam individuālu piedāvājumu.</p></aside>`;
const priceOther = `<section class="section price-other"><div><p class="eyebrow">Individuāls piedāvājums</p><h2>Citas mēbeles</h2></div><div class="price-other-details"><p>Skapju, priekšnama, vannas istabas un citu mēbeļu cenu aprēķinām individuāli. Pastāstiet, kādas mēbeles vēlaties, un sagatavosim piedāvājumu.</p><a class="text-link" href="/kontakti/#pieteikums">Pastāstīt par savu ieceri ${arrow}</a></div></section>`;
await save('cenas','Virtuves cenu piemēri un mēbeļu piedāvājums | Lauras mēbeles',pricingIntro+priceExample+priceExampleTwo+priceExampleThree+priceExampleFive+priceExampleFour+pricingNote+priceOther+section('jautajumi').replace('class="section faq-section"','class="section faq-section price-faq"')+section('pieteikums'),'Pieci virtuvju cenu piemēri. Sākumcenā iekļauta projektēšana un izgatavošana, piegāde un montāža Latvijā. Ārvalstīm transports un montāža atsevišķi.');
const contactBusiness = `<section class="section contact-business" aria-label="Uzņēmuma rekvizīti"><h2>Uzņēmuma rekvizīti</h2><p>SIA “Lauras mēbeles”<br>Reģ. Nr. 40103172648<br>Juridiskā adrese: Matīsa iela 78A, Rīga, LV-1009</p></section>`;
let contactMain = section('pieteikums')
  .replace('class="section contact-section"','class="section contact-section contact-page-main"')
  .replace('<p class="eyebrow">Sāksim ar sarunu</p><h2>Pastāstiet par<br>savu ieceri</h2>','<h1>Pastāstiet par<br>savu ieceri</h1>')
  .replace('<div class="contact-details">','<div class="contact-hours"><p class="contact-detail-label">Darba laiks</p><p><strong>P.–Pk.</strong> 9.00–17.30 <span aria-hidden="true">·</span> <strong>S., Sv.</strong> slēgts</p></div><div class="contact-details">');
const contactAddressStart = contactMain.indexOf('<div class="contact-detail-group"><p class="contact-detail-label">Adrese</p>');
const visitNoteStart = contactMain.indexOf('<aside class="contact-visit-note">', contactAddressStart);
const visitNoteEnd = contactMain.indexOf('</aside>', visitNoteStart) + '</aside>'.length;
if (contactAddressStart < 0 || visitNoteStart < 0 || visitNoteEnd < '</aside>'.length) throw new Error('Kontaktu lapā nav atrasta adreses un apmeklējuma norāde');
const contactVisitNote = contactMain.slice(visitNoteStart, visitNoteEnd);
contactMain = contactMain.slice(0, contactAddressStart) + '</div>' + contactMain.slice(visitNoteEnd);
const contactMap = `
<section class="section contact-location" aria-labelledby="contact-location-title">
  <div class="contact-location-intro">
    <div><p class="eyebrow">Mūsu adrese</p><h2 id="contact-location-title">Atrodiet mūs Rīgā</h2><p>Matīsa iela 78A, Rīga, LV-1009. Šeit atrodas mūsu birojs ar ekspozīciju, ražotne un noliktavas.</p>${contactVisitNote}</div>
    <a class="text-link" href="https://www.google.com/maps/search/?api=1&amp;query=Mat%C4%ABsa+iela+78A%2C+R%C4%ABga" target="_blank" rel="noopener noreferrer">Atvērt Google Maps ${arrow}</a>
  </div>
  <div id="karte" data-cookie-map>
    <div class="cookie-map-placeholder" data-cookie-map-placeholder>
      <h3>Google karte</h3>
      <p>Lai redzētu karti šajā lapā, atļaujiet to sīkdatņu iestatījumos.</p>
      <a href="/privatuma-politika/#sikdatnes" data-cookie-open>Sīkdatņu iestatījumi</a>
    </div>
    <div data-cookie-map-slot></div>
    <template data-cookie-map-template>
      <iframe class="contact-map" title="Karte: Lauras mēbeles, Matīsa iela 78A, Rīga" data-src="https://maps.google.com/maps?q=Mat%C4%ABsa%20iela%2078A%2C%20R%C4%ABga&amp;z=16&amp;output=embed" width="1200" height="360" loading="lazy" referrerpolicy="no-referrer" allowfullscreen></iframe>
    </template>
  </div>
</section>`;
await save('kontakti','Kontakti un cenas piedāvājums | Lauras mēbeles',`<div class="section contact-crumbs">${crumbs('Kontakti')}</div>`+contactMain+contactMap+contactBusiness,'Pastāstiet par savu mēbeļu ieceri. Lauras mēbeles, Matīsa iela 78A, Rīga, LV-1009. Darba laiks darbdienās 9.00–17.30. Pirms ierašanās lūdzam saskaņot apmeklējuma laiku.');
const privacyIntro = `<section class="section privacy-intro">${crumbs('Privātuma politika')}<h1>Privātuma politika</h1></section>`;
await save('privatuma-politika','Privātuma politika | Lauras mēbeles',privacyIntro+privacyContent,'Kā Lauras mēbeles apstrādā personas datus un kā pārvaldīt sīkdatņu izvēli.');
const reviewsBody=pageIntro('Atsauksmes','Ko saka mūsu klienti','Klientu pieredze, pasūtot virtuves, skapjus un citas mēbeles.')+`<section class="section section-tight reviews-section">${reviewGrid('all')}<div class="review-links"><a href="https://www.google.com/search?q=lauras+mebeles&amp;si=AE1YtOqiKPb2pdLXAi8quZ9vbH4aVq_aX8-3H9iFBLpRNK95c2IqOIwOy0L8e3cPD3gnTWvw9oivWTOHTJ9dtS38E1SjCoN34-rdRJkuCsE6c1Dh1zCAocs%3D" target="_blank" rel="noopener" class="text-link">Lasīt atsauksmes Google ${arrow}</a><a href="https://www.facebook.com/LaurasMebeles/reviews/" target="_blank" rel="noopener" class="text-link">Lasīt atsauksmes Facebook ${arrow}</a></div>${cta('Pastāstiet par savu ieceri','Iesākumam pietiek ar ideju.')}</section>`;
await save('virtuves-mebeles-atsauksmes-virtuves-iekartas','Klientu atsauksmes | Lauras mēbeles',reviewsBody,'Lasiet klientu atsauksmes par Lauras mēbeļu izgatavotajām virtuvēm, skapjiem un citām mēbelēm, sadarbību un darba kvalitāti.');
const projectsData = [...projects,...inspirationProjects].map(p=>p.before?{...p,photos:[p.before,...p.photos],labels:['Pirms',...p.photos.map(()=>'Pēc')]}:p);
for (const lang of enabledLangs) {
  const dict = dicts[lang] || {};
  const visibleProjects = lang !== defaultLang && i18nConfig.pages?.[lang] ? projectsData.filter(p => pageProjectIds.get(lang).has(p.id)) : projectsData;
  const data = lang === defaultLang ? visibleProjects : mapProjects(visibleProjects, k => dict[k] || k);
  const dir = new URL(`public${langPrefix(lang)}/`, root); await mkdir(dir, { recursive: true });
  await writeFile(new URL('projects.js', dir), `window.LAURAS_PROJECTS = ${JSON.stringify(data)};\n`);
}
const notFoundBody = `<section class="section not-found"><p class="eyebrow">404</p><h1>Lapa nav atrasta</h1><p class="not-found-copy">Iespējams, adrese ir mainījusies vai ievadīta nepareizi. Izvēlieties kādu no sadaļām vai sazinieties ar mums.</p><div class="not-found-actions"><a class="nk-button nk-button-dark" href="/">Uz sākumlapu</a><a class="nk-button nk-button-outline" href="/pakalpojumi/">Apskatīt mēbeles</a></div><a class="text-link" href="/kontakti/">Sazināties ar mums ${arrow}</a></section>`;
for (const lang of enabledLangs) await renderPage(lang, '404', 'Lapa nav atrasta | Lauras mēbeles', notFoundBody, 'Lapa nav atrasta. Atgriezieties sākumlapā, apskatiet mēbeles vai sazinieties ar mums.', { notFound: true });
const retiredArticleBody = `<section class="section not-found"><p class="eyebrow">404</p><h1>Šis raksts vairs nav pieejams</h1><p class="not-found-copy">Mūsu izgatavotās virtuves un to plānojumus varat apskatīt virtuvju sadaļā.</p><div class="not-found-actions"><a class="nk-button nk-button-dark" href="/virtuves/">Apskatīt mūsu virtuves</a><a class="nk-button nk-button-outline" href="/">Uz sākumlapu</a></div></section>`;
await renderPage('lv', 'raksts-404', 'Raksts vairs nav pieejams | Lauras mēbeles', retiredArticleBody, 'Šī publikācija vairs nav pieejama. Apskatiet mūsu izgatavotās virtuves.', { notFound: true });
const beforePhotos = new Set(projectsData.map(project => project.before).filter(Boolean));
await writeFile(new URL('public/robots.txt', root), indexPublicPages
  ? [
      'User-agent: *', 'Allow: /', '',
      'User-agent: Googlebot', 'User-agent: Googlebot-Image',
      ...[...beforePhotos].sort().map(photo => `Disallow: /images/${photo}`),
      '', `Sitemap: ${launchOrigin}/sitemap.xml`, ''
    ].join('\n')
  : 'User-agent: *\nDisallow: /\n');
const sitemapFiles = [];
for (const language of enabledLangs) {
  // Keep the WordPress page sitemap address working for Google's last known index.
  const file = language === 'lv' ? 'page-sitemap.xml' : `page-sitemap-${language}.xml`;
  const destination = new URL(`public/${file}`, root);
  if (pageRecords.some(record => record.lang === language && record.indexable && !record.reviewOnly && !record.notFound)) {
    await writeFile(destination, sitemap(pageRecords, siteUrl, { language }));
    sitemapFiles.push(file);
  } else {
    await rm(destination, { force: true });
  }
}
await writeFile(new URL('public/sitemap.xml', root), sitemapFiles.length ? sitemapIndex(sitemapFiles, siteUrl) : sitemap(pageRecords, siteUrl));
await writeFile(new URL('docs/migration/sitemap-launch.xml', root), sitemap(pageRecords, launchOrigin, { launch: true }));
console.log(indexPublicPages ? 'Publiskās pamatlapas sagatavotas indeksēšanai.' : 'Priekšskatījums sagatavots ar noindex.');

async function renderPage(lang,path,title,body,description='Lauras mēbeles. Virtuves, skapji un citas mēbeles pēc pasūtījuma. Apskatiet projektus un piesakiet savu ieceri.',options={}) {
  if (lang === 'lv' && path === 'virtuves') body += kitchenGuide;
  const pageLangs = options.notFound ? enabledLangs : languagesForPage(path);
  if (lang === 'ru') body = body.replace('<h2>Noderīgi pirms<br>pasūtīšanas</h2>', '<h2>Noderīgi pirms pasūtīšanas</h2>');
  body = body.replace(/<!--reviews:(home|all)-->/g, (_, slot) => `<div class="review-grid">${reviewsForLanguage(lang, slot).map(r => reviewCard(r, lang)).join('')}</div>`);
  for (const match of body.matchAll(/data-project="([^"]+)"/g)) pageProjectIds.get(lang).add(match[1]);
  const pre=langPrefix(lang);const folder=new URL(`public${pre}/${!options.notFound&&path?path+'/':''}`,root);await mkdir(folder,{recursive:true});
  const pageUrl=`${siteUrl}${pre}/${path?path+'/':''}`;
  const [card, cardAlt] = shareCards.get(path) || homeCard;
  const photoPath = options.ogPhoto || `og/${card}.jpg`;
  const imageUrl = `${siteUrl}/images/${photoPath}`;
  const [photoWidth, photoHeight] = options.ogPhoto ? imgSizes[photoPath] : [1200, 630];
  const indexable = indexPublicPages && !options.notFound && !options.reviewOnly;
  const robots = options.reviewOnly ? 'noindex,follow' : indexable ? 'index,follow' : 'noindex,nofollow';
  const social=[
    ...(!options.notFound ? [`<link rel="canonical" href="${pageUrl}">`] : []),
    ...(!options.notFound&&pageLangs.length>1?[...pageLangs.map(l=>`<link rel="alternate" hreflang="${l}" href="${siteUrl}${langPrefix(l)}/${path?path+'/':''}">`),`<link rel="alternate" hreflang="x-default" href="${siteUrl}/${path?path+'/':''}">`]:[]),
    `<meta property="og:type" content="website">`,
    `<meta property="og:locale" content="${i18nConfig.languages[lang].locale}">`,
    `<meta property="og:site_name" content="${siteName}">`,
    `<meta property="og:title" content="${esc(title)}">`,
    `<meta property="og:description" content="${esc(description)}">`,
    ...(!options.notFound ? [`<meta property="og:url" content="${pageUrl}">`] : []),
    `<meta property="og:image" content="${imageUrl}">`,
    `<meta property="og:image:type" content="${photoPath.endsWith('.webp') ? 'image/webp' : 'image/jpeg'}">`,
    `<meta property="og:image:width" content="${photoWidth}">`,
    `<meta property="og:image:height" content="${photoHeight}">`,
    `<meta property="og:image:alt" content="${esc(options.ogPhoto ? title : cardAlt)}">`,
    `<meta name="twitter:card" content="summary_large_image">`
  ].join('\n  ');
  const pageHead=head.replace(/<title>.*?<\/title>/,`<title>${esc(title)}</title>`).replace(/<meta name="description" content="[^"]*">/,`<meta name="description" content="${esc(description)}">\n  ${social}`).replace('<script src="/app.js"',`${lang===defaultLang?'':`<script>window.LAURAS_I18N=${JSON.stringify(Object.fromEntries(appKeys.filter(k=>dicts[lang]?.[k]).map(k=>[k,dicts[lang][k]]))).replace(/</g,'\\u003c')};</script>\n  `}<script src="${pre}/projects.js" defer></script>\n  <script src="/app.js"`).replace('<meta name="robots" content="noindex,nofollow">',`<meta name="robots" content="${robots}">`);
  const switcher=pageLangs.length>1?`<div class="lang-switch" role="navigation" aria-label="Language">${pageLangs.map(l=>l===lang?`<span aria-current="true">${i18nConfig.languages[l].short}</span>`:`<a href="${langPrefix(l)}/${options.notFound?'404.html':path?path+'/':''}" hreflang="${l}" lang="${l}">${i18nConfig.languages[l].short}</a>`).join('')}</div>`:'';
  const trackingHead = pageHead.replace('<script src="/tracking.js"', `<script type="application/json" id="tracking-config">${JSON.stringify(tracking).replace(/</g, '\\u003c')}</script>\n  <script src="/tracking.js"`);
  const pageFooter = tracking.services.tunt && !options.notFound
    ? footer.replace(privacyLinks, privacyLinks + '<span data-tunt-slot hidden title="Tunt apmeklējumu skaitītājs"></span>')
    : footer;
  let html=`${trackingHead}<body>${header.replace('</header>',switcher+'</header>')}<main id="saturs">${body}</main>${pageFooter}${dialog}${cookieSettings}</body></html>`;
  if(lang!==defaultLang){ html=translateHtml(html.replace('<html lang="lv">',`<html lang="${lang}">`),dicts[lang]||{},lang).replace(/[\t ]+$/gm,''); }
  if (indexable) {
    const schemas = [publicPageSchema({ lang, path, title: dicts[lang]?.[title] || title })];
    if (preferredImagePages.has(path)) {
      schemas.push({
        '@context': 'https://schema.org', '@type': 'WebPage',
        url: pageUrl, primaryImageOfPage: imageUrl
      });
    }
    const verification = !path && lang === defaultLang
      ? '<meta name="google-site-verification" content="s4V28g-dzBnGOyZjUUkeTz6ukHNTuRY6b8aSBRIjNYI">' : '';
    const structuredData = schemas.map(schema => '<script type="application/ld+json">' +
      JSON.stringify(schema).replaceAll('<', '\\u003c') + '</script>').join('');
    html = html.replace('</head>', () => verification + structuredData + '</head>');
  }
  html = contactMarkup(html, lang);
  await writeFile(new URL(options.notFound ? `${path}.html` : 'index.html',folder),html);
  pageRecords.push({ lang, path, reviewOnly: !!options.reviewOnly, notFound: !!options.notFound, indexable: !/<meta name="robots" content="[^"]*noindex/.test(html) });
}

async function save(path,title,body,description,options){
  for (const lang of enabledLangs.filter(lang => hasLanguagePage(lang,path))) await renderPage(lang,path,title,body,description,options);
}
