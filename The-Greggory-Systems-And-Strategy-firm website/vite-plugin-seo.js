import seoConfig from './seo.config.json';
import { COOKIE_CONSENT_EVENT, COOKIE_CONSENT_STORAGE_KEY } from './src/constants/cookieConsent.js';

/**
 * vite-plugin-seo
 * Injects environment-driven SEO <head> tags into index.html during BOTH
 * `vite build` and `vite dev`.
 *
 * The initial HTML shell gets root metadata, absolute canonical/social URLs,
 * and schema.org JSON-LD. The post-build prerender-seo script creates one HTML
 * snapshot per configured public route and replaces its title, description,
 * and canonical/social URLs. The origin resolves as SITE_URL -> VITE_SITE_URL
 * -> RENDER_EXTERNAL_URL -> `seo.config.json` `siteUrl`, so a build never ships
 * a relative URL, a placeholder, or a host that is not this deployment.
 *
 * Emitted only when the matching env var is present and non-empty, so an unset
 * variable never leaves a literal %VITE_…% token in the served HTML:
 *   VITE_GA_MEASUREMENT_ID        -> Google Analytics 4 (gtag.js)
 *   VITE_BING_SITE_VERIFICATION   -> Bing Webmaster Tools token
 *
 * Env vars are read from vite's loadEnv() result first (see vite.config.js,
 * which loads ALL vars, not just VITE_*), then from process.env, so production
 * builds on Render (dashboard secrets, no committed .env) still work.
 */
// Static brand facts — kept in sync with src/constants/siteBrand.js and the
// <head> tags in index.html.
const SITE_NAME = 'The Greggory Systems And Strategy Firm';
const SITE_DESCRIPTION =
  'The Greggory Systems And Strategy Firm is a business systems and strategy consultancy based in Kabarak, Kenya. We help organizations across Kenya and East Africa with business strategy, software and systems design, project delivery, IT infrastructure, transformation, and ongoing support.';
const SITE_TAGLINE = 'Your Vision Delivered With Trust';
const LOGO_PATH = '/favicon-256.png';
// Social image is the real hero JPEG (1324x783). The old .png of the same
// bytes was deleted — scrapers sniff MIME, so a .png URL serving JPEG bytes
// could fail to unfurl. server.js 301s the legacy /hero-phoenix.png URL here.
const HERO_IMAGE = '/hero-phoenix.jpg';
const HERO_IMAGE_TYPE = 'image/jpeg';
const HERO_IMAGE_WIDTH = '1324';
const HERO_IMAGE_HEIGHT = '783';
const HERO_IMAGE_ALT = 'The Greggory Systems And Strategy Firm — phoenix rising';
const PHONE = '+254115525854';
const EMAIL = 'thegreggorysystemsandstrategyf@gmail.com';
const SAME_AS = [
  'https://www.facebook.com/profile.php?id=61592873906248',
  'https://www.instagram.com/thegfltd',
  'https://vm.tiktok.com/ZS9hSNrJ1jrSP-RtR7u/',
];

// Last-resort origin when no env var is set, so canonical / og:url / JSON-LD are
// always absolute. This is NOT a dev value any more: `vite build` on Render
// reaches this line whenever SITE_URL is blank, and it used to be
// http://localhost:5173 — every deployed page then carried a canonical pointing
// at a dev box. Read it from seo.config.json (scripts/generate-sitemap.js reads
// the same value, so the sitemap and the head tags cannot drift).
const DEFAULT_SITE_URL = String(seoConfig.siteUrl || '').replace(/\/+$/, '');

// Precedence — identical to scripts/generate-sitemap.js:
//   SITE_URL -> VITE_SITE_URL -> RENDER_EXTERNAL_URL -> seo.config.json
// RENDER_EXTERNAL_URL / RENDER_EXTERNAL_HOSTNAME are supplied by Render with no
// dashboard entry, so a Blueprint deployed with SITE_URL left blank (it is
// `sync: false`, i.e. optional) still publishes the service's real origin.
function resolveSiteUrl(env) {
  const external =
    envOf(env, 'RENDER_EXTERNAL_URL') ||
    (envOf(env, 'RENDER_EXTERNAL_HOSTNAME')
      ? 'https://' + envOf(env, 'RENDER_EXTERNAL_HOSTNAME')
      : '');
  return normalizeOrigin(
    envOf(env, 'SITE_URL') || envOf(env, 'VITE_SITE_URL') || external || DEFAULT_SITE_URL
  );
}

// A value pasted into the dashboard without a scheme must still yield absolute
// crawler URLs.
function normalizeOrigin(raw) {
  let value = String(raw || '').trim();
  if (!value) return '';
  if (!/^https?:\/\//i.test(value)) value = 'https://' + value.replace(/^\/+/, '');
  return value.replace(/\/+$/, '');
}

// Localhost/127.0.0.1 is never a crawlable origin — warn instead of shipping it.
function isDevOrigin(origin) {
  return /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(:\d+)?($|\/)/i.test(origin);
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Resolve a value from the loadEnv() result, falling back to process.env so
// production builds on Render (dashboard secrets, no committed .env) still work.
function envOf(env, key) {
  const v = env && env[key] != null ? env[key] : process.env[key];
  if (v == null) return '';
  return String(v).trim();
}

function gtmScript(containerId) {
  if (!/^GTM-[A-Z0-9]+$/.test(containerId)) return '';
  const id = escapeHtml(containerId);
  return [
    '  <!-- Google Tag Manager (env: VITE_GTM_ID) -->',
    '  <script>',
    "    (function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','" + id + "');",
    '  </script>',
  ].join('\n');
}

function ga4Script(measurementId) {
  // Only a well-formed GA4 id (G-XXXXXXXXXX) is trusted. This guards against an
  // empty value or a stray %VITE_GA_MEASUREMENT_ID% literal leftover.
  if (!/^G-[A-Z0-9]+$/.test(measurementId)) return '';
  const id = escapeHtml(measurementId);
  return [
    '  <!-- Google Analytics 4 (env: VITE_GA_MEASUREMENT_ID) -->',
    '  <script>',
    '    (function(){',
    '      var loaded = false;',
    '      function loadAnalytics(){',
    '        if (loaded) return;',
    '        loaded = true;',
    '        window.dataLayer = window.dataLayer || [];',
    '        window.gtag = function(){ window.dataLayer.push(arguments); };',
    "        window.gtag('js', new Date());",
    "        window.gtag('config', '" + id + "', { 'send_page_view': true, 'cookie_domain': 'auto', 'cookie_expires': 63072000 });",
    "        var script = document.createElement('script');",
    "        script.src = 'https://www.googletagmanager.com/gtag/js?id=" + id + "';",
    '        script.async = true;',
    '        document.head.appendChild(script);',
    '      }',
    '      try {',
    "        if (window.localStorage.getItem('" + COOKIE_CONSENT_STORAGE_KEY + "') === 'accepted') loadAnalytics();",
    '      } catch (error) {',
    "        console.error('[cookie-consent] Could not read saved consent for analytics.', error);",
    '      }',
    "      window.addEventListener('" + COOKIE_CONSENT_EVENT + "', function(event){",
    "        if (event.detail === 'accepted') loadAnalytics();",
    '      });',
    '    })();',
    '  </script>',
  ].join('\n');
}

function jsonLd(siteUrl) {
  const fullUrl = (siteUrl || '').replace(/\/+$/, '') || '';
  const logo = fullUrl ? fullUrl + LOGO_PATH : LOGO_PATH;
  const json = {
    '@context': 'https://schema.org',
    '@type': 'ProfessionalService',
    name: SITE_NAME,
    url: fullUrl ? fullUrl + '/' : '',
    description: SITE_DESCRIPTION,
    logo: logo,
    image: fullUrl ? fullUrl + HERO_IMAGE : HERO_IMAGE,
    slogan: SITE_TAGLINE,
    telephone: PHONE,
    email: EMAIL,
    areaServed: [
      { '@type': 'Country', name: 'Kenya' },
      { '@type': 'Place', name: 'East Africa' },
    ],
    knowsAbout: [
      'Business strategy and operational consulting',
      'Business systems and software design',
      'Application development and digital transformation',
      'Project delivery and change management',
      'IT infrastructure, maintenance, and support',
    ],
    address: {
      '@type': 'PostalAddress',
      streetAddress: 'RAFIKI KABARAK',
      addressLocality: 'KABARAK',
      addressRegion: 'KABARAK',
      addressCountry: 'KE',
    },
    sameAs: SAME_AS,
    openingHoursSpecification: [
      {
        '@type': 'OpeningHoursSpecification',
        dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
        opens: '09:00',
        closes: '18:00',
      },
    ],
    contactPoints: [
      {
        '@type': 'ContactPoint',
        telephone: PHONE,
        email: EMAIL,
        contactType: 'customer service',
        areaServed: 'KE',
        availableLanguage: ['English', 'Swahili'],
      },
    ],
  };
  // </ sequences inside the JSON would close the <script> block; escape them.
  return (
    '  <!-- Organization structured data (schema.org) -->\n' +
    '  <script type="application/ld+json">\n' +
    JSON.stringify(json, null, 2).replace(/</g, '\\u003c') +
    '\n  </script>'
  );
}

/**
 * @param {Record<string, string>} [env]  result of vite's loadEnv(); each tag
 *     is looked up on this object first, then on process.env.
 */
export default function vitePluginSeo(env = {}) {
  return {
    name: 'vite-plugin-seo',
    enforce: 'pre',
    transformIndexHtml(html) {
      const tags = [];

      // SITE_URL wins; otherwise Render's own external URL, then the shared
      // seo.config.json default — canonical / og:url / JSON-LD stay absolute and
      // point at THIS deployment in every build.
      const cleanUrl = resolveSiteUrl(env);

      if (cleanUrl && isDevOrigin(cleanUrl)) {
        // console.warn, not this.warn: this hook also runs in the dev middleware
        // without a rollup plugin context, where `this` is empty.
        console.warn('[seo] vite-plugin-seo: publishing dev origin ' + cleanUrl + ' in canonical/og:url — set SITE_URL or fix seo.config.json "siteUrl".');
      }

      // The app shell is the root page; prerender-seo creates route-specific
      // copies with their canonical URLs after the Vite build.
      if (cleanUrl) {
        tags.push('  <link rel="canonical" href="' + escapeHtml(cleanUrl) + '/">');
        tags.push('  <meta property="og:url" content="' + escapeHtml(cleanUrl) + '/">');
      }

      // Social-share image: absolute when the origin is known, relative only as
      // a last resort. Scrapers (Facebook, LinkedIn, WhatsApp, X) ignore
      // relative image URLs — a link to the site would unfurl with no image.
      const heroImage = cleanUrl ? cleanUrl + HERO_IMAGE : HERO_IMAGE;
      tags.push('  <meta property="og:image" content="' + escapeHtml(heroImage) + '">');
      tags.push('  <meta property="og:image:secure_url" content="' + escapeHtml(heroImage) + '">');
      tags.push('  <meta property="og:image:type" content="' + HERO_IMAGE_TYPE + '">');
      tags.push('  <meta property="og:image:width" content="' + HERO_IMAGE_WIDTH + '">');
      tags.push('  <meta property="og:image:height" content="' + HERO_IMAGE_HEIGHT + '">');
      tags.push('  <meta property="og:image:alt" content="' + escapeHtml(HERO_IMAGE_ALT) + '">');
      tags.push('  <meta name="twitter:image" content="' + escapeHtml(heroImage) + '">');
      tags.push('  <meta name="twitter:image:alt" content="' + escapeHtml(HERO_IMAGE_ALT) + '">');

      // Bing Webmaster Tools ownership verification.
      const bing =
        envOf(env, 'VITE_BING_SITE_VERIFICATION') ||
        envOf(env, 'BING_SITE_VERIFICATION');
      if (bing) {
        tags.push('  <meta name="msvalidate.1" content="' + escapeHtml(bing) + '">');
      }

      // Direct GA4 is preferred for the active property. GTM remains supported
      // as an optional fallback when no GA measurement ID is configured.
      const ga = envOf(env, 'VITE_GA_MEASUREMENT_ID') || envOf(env, 'GA_MEASUREMENT_ID');
      const gaBlock = ga4Script(ga);
      if (gaBlock) {
        tags.push(gaBlock);
      } else {
        const gtm = envOf(env, 'VITE_GTM_ID') || envOf(env, 'GTM_ID');
        const gtmBlock = gtmScript(gtm);
        if (gtmBlock) tags.push(gtmBlock);
      }

      // JSON-LD structured data (always emitted; static facts + dynamic URL).
      tags.push(jsonLd(cleanUrl));

      if (tags.length === 0) return html;

      const block = [
        '',
        '<!-- SEO: injected by vite-plugin-seo (clean when env vars unset) -->',
        ...tags,
        '<!-- /SEO -->',
        '',
      ].join('\n');

      const marker = '</head>';
      const idx = html.lastIndexOf(marker);
      if (idx === -1) return html + block;
      return html.slice(0, idx) + block + '\n' + html.slice(idx);
    },
  };
}
