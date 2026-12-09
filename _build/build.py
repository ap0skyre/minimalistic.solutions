#!/usr/bin/env python3
"""
Static page builder for minimalistic.solutions.

Every source file in _build/pages/ starts with a JSON meta comment and is
built twice: English at /<out> and Polish at /pl/<out>. Content is written
bilingually (<span lang="en">..</span><span lang="pl">..</span>); each build
keeps only its own language, so every URL serves clean single-language HTML
with hreflang alternates (good for SEO).

Tokens inside page content:
  {{P}}     relative path to the home page of the current language
  {{A}}     relative path to the site root (assets)
  {{MAIL}}  contact e-mail      {{PLAY}}  Outlier on Google Play
  {{PLAY_KS}} Killswitch on Google Play
  {{LOGIN}} team login URL

Attributes cannot be written bilingually, so a translated one sits next to the English one:
  alt="Outlier icon" alt-pl="Ikona Outliera"   (any attribute, suffix -pl; used on /pl/, dropped on /)

Run:  python _build/build.py        (requires: pip install beautifulsoup4)
"""
import datetime, hashlib, json, pathlib, re
from bs4 import BeautifulSoup

ROOT = pathlib.Path(__file__).resolve().parent.parent
PAGES = ROOT / '_build' / 'pages'

SITE = 'https://minimalistic.solutions'
LOGIN = 'https://app.minimalistic.solutions/'
MAIL = 'empyreaninu@gmail.com'
PLAY_ID = 'com.project.outlier'
PLAY = {'en': f'https://play.google.com/store/apps/details?id={PLAY_ID}&amp;hl=en',
        'pl': f'https://play.google.com/store/apps/details?id={PLAY_ID}&amp;hl=pl'}
PLAY_KS_ID = 'com.minimalistic.killswitch'
PLAY_KS = {'en': f'https://play.google.com/store/apps/details?id={PLAY_KS_ID}&amp;hl=en',
           'pl': f'https://play.google.com/store/apps/details?id={PLAY_KS_ID}&amp;hl=pl'}
LANGS = ('en', 'pl')
TODAY = datetime.date.today().isoformat()


def L(en, pl):
    return f'<span lang="en">{en}</span><span lang="pl">{pl}</span>'


def url(lang, out):
    path = out.replace('index.html', '')
    return f'{SITE}/{"pl/" if lang == "pl" else ""}{path}'


def abspath(lang, out):
    return url(lang, out)[len(SITE):]


# ----------------------------------------------------------------------------
# Structured data
# ----------------------------------------------------------------------------
ORG = {'@type': 'Organization', '@id': f'{SITE}/#org', 'name': 'minimalistic.solutions',
       'url': f'{SITE}/', 'logo': f'{SITE}/assets/img/icon-512.png', 'email': MAIL}


def crumbs(lang, m):
    home = 'Home' if lang == 'en' else 'Strona główna'
    items = [(home, url(lang, 'index.html'))]
    if m.get('crumb'):
        items.append((m.get('crumb_name', m['crumb'].capitalize()), url(lang, f"{m['crumb']}/index.html")))
    if m['schema'] == 'doc':
        items.append((m[f'title_{lang}'].split(' | ')[0], url(lang, m['out'])))
    return {'@type': 'BreadcrumbList', 'itemListElement': [
        {'@type': 'ListItem', 'position': i + 1, 'name': n, 'item': u} for i, (n, u) in enumerate(items)]}


def schema(lang, m):
    kind = m.get('schema')
    if not kind:
        return ''
    desc = m['desc'] if lang == 'en' else m['desc_pl']
    play = PLAY[lang].replace('&amp;', '&')
    graph = []
    if kind == 'home':
        graph += [ORG, {'@type': 'WebSite', '@id': f'{SITE}/#website', 'url': f'{SITE}/',
                        'name': 'minimalistic.solutions', 'inLanguage': ['en', 'pl'], 'publisher': {'@id': ORG['@id']}}]
    elif kind == 'outlier':
        shots = ['outlier', 'samurai', 'nexus', 'construct', 'outrun', 'eclipse', 'event']
        graph += [{'@type': 'MobileApplication', 'name': 'Outlier: RPG Fitness Tracker', 'url': url(lang, m['out']),
                   'operatingSystem': 'Android', 'applicationCategory': 'HealthApplication',
                   'description': desc, 'inLanguage': lang, 'installUrl': play, 'downloadUrl': play,
                   'image': f'{SITE}/assets/img/outlier/icon.webp',
                   'screenshot': [f'{SITE}/assets/img/outlier/theme-{s}.webp' for s in shots],
                   'offers': {'@type': 'Offer', 'price': '0', 'priceCurrency': 'USD'},
                   'publisher': ORG}, crumbs(lang, m)]
    elif kind == 'killswitch':
        ks_play = PLAY_KS[lang].replace('&amp;', '&')
        shots = ['cut-the-feed', 'guard-the-feeds', 'pick-your-targets', 'choose-your-level', 'see-the-difference']
        graph += [{'@type': 'MobileApplication', 'name': 'Killswitch', 'url': url(lang, m['out']),
                   'operatingSystem': 'Android', 'applicationCategory': 'UtilitiesApplication',
                   'description': desc, 'inLanguage': lang, 'installUrl': ks_play, 'downloadUrl': ks_play,
                   'image': f'{SITE}/assets/img/killswitch/icon.webp',
                   'screenshot': [f'{SITE}/assets/img/killswitch/{s}.webp' for s in shots],
                   'offers': {'@type': 'Offer', 'price': '0', 'priceCurrency': 'USD'},
                   'publisher': ORG}, crumbs(lang, m)]
    elif kind == 'deaddrop':
        shots = ['map', 'note', 'wheel', 'sonar', 'projects', 'themes']
        graph += [{'@type': 'MobileApplication', 'name': 'DEADDROP: Notes & Mind Map', 'url': url(lang, m['out']),
                   'operatingSystem': 'Android', 'applicationCategory': 'ProductivityApplication',
                   'description': desc, 'inLanguage': lang,
                   'image': f'{SITE}/assets/img/deaddrop/icon.webp',
                   'screenshot': [f'{SITE}/assets/img/deaddrop/{s}.webp' for s in shots],
                   'offers': {'@type': 'Offer', 'price': '0', 'priceCurrency': 'USD'},
                   'publisher': ORG}, crumbs(lang, m)]
    elif kind == 'badsector':
        shots = ['tel-board', 'holo-hint', 'sam-board', 'tel-analysis', 'sam-intro']
        graph += [{'@type': ['MobileApplication', 'VideoGame'], 'name': 'BADSECTOR', 'url': url(lang, m['out']),
                   'operatingSystem': 'Android', 'applicationCategory': 'GameApplication', 'genre': 'Puzzle',
                   'gamePlatform': 'Android', 'description': desc, 'inLanguage': lang,
                   'image': f'{SITE}/assets/img/badsector.svg',
                   'screenshot': [f'{SITE}/assets/img/badsector/{s}.webp' for s in shots],
                   'publisher': ORG}, crumbs(lang, m)]
    elif kind == 'forever':
        shots = ['plac', 'pralnia', 'plac_snieg', 'kawiarnia', 'mgla']
        graph += [{'@type': ['MobileApplication', 'VideoGame'], 'name': 'Forever', 'url': url(lang, m['out']),
                   'operatingSystem': 'Android', 'applicationCategory': 'GameApplication', 'genre': ['Adventure', 'Casual'],
                   'gamePlatform': 'Android', 'description': desc, 'inLanguage': lang,
                   'image': f'{SITE}/assets/img/forever/icon-192.png',
                   'screenshot': [f'{SITE}/assets/img/forever/{s}{"-en" if lang == "en" else ""}.webp' for s in shots],
                   'publisher': ORG}, crumbs(lang, m)]
    elif kind == 'doc':
        graph += [{'@type': 'WebPage', 'name': m[f'title_{lang}'].split(' | ')[0], 'url': url(lang, m['out']),
                   'description': desc, 'inLanguage': lang, 'publisher': ORG}, crumbs(lang, m)]
    data = json.dumps({'@context': 'https://schema.org', '@graph': graph}, ensure_ascii=False)
    return f'<script type="application/ld+json">{data}</script>'


# ----------------------------------------------------------------------------
# Shared chrome
# ----------------------------------------------------------------------------
def head(lang, m, A):
    title = m[f'title_{lang}']
    desc = m['desc'] if lang == 'en' else m.get('desc_pl', m['desc'])
    fav = m.get('favicon', 'favicon.svg')
    fav_type = 'image/svg+xml' if fav.endswith('.svg') else 'image/png'
    other = 'pl' if lang == 'en' else 'en'
    if m.get('noindex'):
        seo = '<meta name="robots" content="noindex">'
        alt = ''
    else:
        seo = (f'<link rel="canonical" href="{url(lang, m["out"])}">\n'
               f'<link rel="alternate" hreflang="en" href="{url("en", m["out"])}">\n'
               f'<link rel="alternate" hreflang="pl" href="{url("pl", m["out"])}">\n'
               f'<link rel="alternate" hreflang="x-default" href="{url("en", m["out"])}">\n'
               f'<meta property="og:url" content="{url(lang, m["out"])}">')
        alt = abspath(other, m['out'])
    prod = m.get('crumb') or m.get('active') or ''
    og, og_alt = (f'assets/img/{prod}/og.jpg', prod.upper()) if prod in ('outlier', 'killswitch', 'deaddrop', 'badsector', 'forever') else ('assets/img/og.png', 'minimalistic.solutions')
    return f'''<!DOCTYPE html>
<html lang="{lang}" data-lang="{lang}" data-alt="{alt}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>{title}</title>
<meta name="description" content="{desc}">
{seo}
<meta name="theme-color" content="#0a0a0b">
<meta name="color-scheme" content="dark">
<meta property="og:type" content="website">
<meta property="og:site_name" content="minimalistic.solutions">
<meta property="og:locale" content="{'en_US' if lang == 'en' else 'pl_PL'}">
<meta property="og:locale:alternate" content="{'pl_PL' if lang == 'en' else 'en_US'}">
<meta property="og:title" content="{title}">
<meta property="og:description" content="{desc}">
<meta property="og:image" content="{SITE}/{og}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="{og_alt}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="{title}">
<meta name="twitter:description" content="{desc}">
<meta name="twitter:image" content="{SITE}/{og}">
<link rel="icon" href="{A}favicon.ico" sizes="48x48">
<link rel="icon" href="{A}assets/img/{fav}" type="{fav_type}">
<link rel="apple-touch-icon" href="{A}apple-touch-icon.png">
<link rel="manifest" href="{A}site.webmanifest">
<link rel="preload" href="{A}assets/fonts/Archivo-latin.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="{A}assets/fonts/JetBrainsMono-latin.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="{A}assets/css/fonts.css">
<link rel="stylesheet" href="{A}assets/css/site.css">
<script>(function(){{var d=document.documentElement,l;d.classList.add('js');try{{l=localStorage.getItem('ms-lang')}}catch(e){{}}if(l&&l!==d.lang&&d.dataset.alt){{location.replace(d.dataset.alt+location.hash)}}}})();</script>
{schema(lang, m)}
</head>
<body class="{m.get('theme', '')}">
<a class="skip" href="#main">{L('Skip to content', 'Przejdź do treści')}</a>
<div class="crt" aria-hidden="true"></div>
'''


def lang_switch(lang, m):
    if m.get('noindex'):
        en, pl = '/', '/pl/'
    else:
        en, pl = abspath('en', m['out']), abspath('pl', m['out'])
    cur = lambda l: ' aria-current="true"' if l == lang else ''
    return (f'<nav class="lang" aria-label="Language / Język">'
            f'<a href="{en}" hreflang="en" data-set-lang="en"{cur("en")}>EN</a>'
            f'<a href="{pl}" hreflang="pl" data-set-lang="pl"{cur("pl")}>PL</a></nav>')


def topbar(lang, m, P):
    crumb = ''
    if m.get('crumb'):
        crumb = f'<span class="dim">/</span><span class="crumb">{m["crumb"]}</span>'
    active = m.get('active', '')

    def cur(k):
        return ' aria-current="page"' if k == active else ''

    # Apps and Games open as drop-downs on wide screens and as groups in the phone sheet.
    groups = [
        ('apps', L('Apps', 'Aplikacje'), f'{P}#apps', L('All apps', 'Wszystkie aplikacje'), [
            ('outlier', f'{P}outlier/', 'Outlier', L('RPG fitness tracker', 'Fitness tracker RPG'), 'var(--outlier)', ''),
            ('killswitch', f'{P}killswitch/', 'Killswitch', L('Infinite scroll blocker', 'Blokada nieskończonego scrolla'), 'var(--killswitch)', ''),
            ('deaddrop', f'{P}deaddrop/', 'Deaddrop', L('Encrypted notes on a map', 'Szyfrowane notatki na mapie'), 'var(--deaddrop-core)', ' data-round'),
        ]),
        ('games', L('Games', 'Gry'), f'{P}#games', L('All games', 'Wszystkie gry'), [
            ('forever', f'{P}forever/', 'Forever', L('Two cats, many lives', 'Dwa koty, wiele żyć'), 'var(--forever)', ''),
            ('badsector', f'{P}badsector/', 'Badsector', L('No-guess minesweeper', 'Saper bez zgadywania'), 'var(--badsector)', ''),
        ]),
    ]
    contact = (f'{P}#contact', L('Contact', 'Kontakt'))
    nav = ''
    sheet = ''
    for gid, name, all_href, all_name, items in groups:
        here = ' data-current' if active in [k for k, *_ in items] else ''
        lis = ''.join(f'<li><a href="{h}" style="--c:{c}"{r}{cur(k)}><b>{t}</b><small>{d}</small></a></li>'
                      for k, h, t, d, c, r in items)
        nav += (f'<li class="dd"><button class="dd-btn" type="button" aria-expanded="false" aria-controls="dd-{gid}"{here}>{name}<i aria-hidden="true"></i></button>'
                f'<ul class="dd-menu" id="dd-{gid}">{lis}<li><a class="dd-all" href="{all_href}">{all_name}<span aria-hidden="true">&#8600;</span></a></li></ul></li>')
        sheet += f'<li class="sheet-h"><span class="mono-label">{name}</span></li>'
        sheet += ''.join(f'<li><a href="{h}"{cur(k)}>{t}<small>&#8599;</small></a></li>' for k, h, t, *_ in items)
    nav += f'<li><a href="{contact[0]}">{contact[1]}</a></li>'
    sheet += f'<li><a href="{contact[0]}">{contact[1]}<small>&#8600;</small></a></li>'
    sw = lang_switch(lang, m)
    login = (f'<a class="btn btn--ghost" href="{LOGIN}" rel="nofollow">'
             f'<span class="t">{L("Login", "Zaloguj")}</span><span class="g" aria-hidden="true"><i>&#8599;</i></span></a>')
    return f'''<header class="topbar">
  <div class="wrap">
    <a class="brand" href="{P or './'}" aria-label="minimalistic.solutions">
      <span class="brand-mark" aria-hidden="true"></span>
      <span><span class="full">minimalistic<span class="dim">.solutions</span></span><span class="short">m<span class="dim">.s</span></span>{crumb}</span>
    </a>
    <nav class="nav-wrap" aria-label="{'Main' if lang == 'en' else 'Główna'}"><ul class="nav">{nav}</ul></nav>
    <div class="bar-right">
      {sw}
      <div class="team">
        <span class="team-q">{L('Part of the team?', 'Jesteś w zespole?')}</span>
        {login}
      </div>
      <button class="menu-btn" type="button" aria-expanded="false" aria-controls="sheet" aria-label="{'Open menu' if lang == 'en' else 'Otwórz menu'}"><span></span><span></span><span></span></button>
    </div>
  </div>
</header>
<div class="sheet" id="sheet">
  <ul>{sheet}</ul>
  <div class="sheet-foot">
    <span class="mono-label">{L('Language', 'Język')}</span>
    {sw}
    <span class="mono-label">{L('Part of the team?', 'Jesteś w zespole?')}</span>
    <div>{login}</div>
  </div>
</div>
'''


def footer(lang, m, P, A):
    return f'''<footer class="footer">
  <div class="wrap">
    <div class="foot-grid">
      <div class="foot-brand">
        <a class="brand" href="{P or './'}"><span class="brand-mark" aria-hidden="true"></span><span>minimalistic<span class="dim">.solutions</span></span></a>
        <p>{L('Independent studio. Small apps and games with no ads and clear privacy policies.',
              'Niezależne studio. Proste aplikacje i gry bez reklam, z czytelną polityką prywatności.')}</p>
      </div>
      <div>
        <h2 class="foot-h">{L('Apps &amp; games', 'Aplikacje i gry')}</h2>
        <ul>
          <li><a href="{P}outlier/">Outlier</a></li>
          <li><a href="{P}killswitch/">Killswitch</a></li>
          <li><a href="{P}deaddrop/">DEADDROP</a></li>
          <li><a href="{P}forever/">Forever</a></li>
          <li><a href="{P}badsector/">BADSECTOR</a></li>
          <li><a href="{PLAY[lang]}" rel="noopener">{L('Outlier on Google Play', 'Outlier w Google Play')} &#8599;</a></li>
          <li><a href="{PLAY_KS[lang]}" rel="noopener">{L('Killswitch on Google Play', 'Killswitch w Google Play')} &#8599;</a></li>
        </ul>
      </div>
      <div>
        <h2 class="foot-h">{L('Legal', 'Dokumenty')}</h2>
        <ul>
          <li><a href="{P}outlier/privacy-policy/">{L('Outlier privacy', 'Outlier: prywatność')}</a></li>
          <li><a href="{P}outlier/delete-account/">{L('Outlier account deletion', 'Outlier: usunięcie konta')}</a></li>
          <li><a href="{P}killswitch/privacy-policy/">{L('Killswitch privacy', 'Killswitch: prywatność')}</a></li>
          <li><a href="{P}deaddrop/privacy-policy/">{L('DEADDROP privacy', 'DEADDROP: prywatność')}</a></li>
          <li><a href="{P}deaddrop/terms/">{L('DEADDROP terms', 'DEADDROP: warunki')}</a></li>
          <li><a href="{P}forever/privacy-policy/">{L('Forever privacy', 'Forever: prywatność')}</a></li>
          <li><a href="{P}forever/terms/">{L('Forever terms', 'Forever: warunki')}</a></li>
          <li><a href="{P}badsector/privacy-policy/">{L('BADSECTOR privacy', 'BADSECTOR: prywatność')}</a></li>
          <li><a href="{P}badsector/terms/">{L('BADSECTOR terms', 'BADSECTOR: warunki')}</a></li>
          <li><a href="{P}badsector/delete-data/">{L('BADSECTOR data deletion', 'BADSECTOR: usunięcie danych')}</a></li>
        </ul>
      </div>
      <div>
        <h2 class="foot-h">Studio</h2>
        <ul>
          <li><a href="mailto:{MAIL}">{MAIL}</a></li>
          <li><a href="{LOGIN}" rel="nofollow">{L('Team login', 'Logowanie zespołu')} &#8599;</a></li>
        </ul>
      </div>
    </div>
    <div class="foot-word" aria-hidden="true">Minimalistic</div>
    <div class="foot-base">
      <span>&copy; <span data-year>{datetime.date.today().year}</span> minimalistic.solutions</span>
      <span>{L('No ads. No tracking.', 'Bez reklam. Bez śledzenia.')}</span>
    </div>
  </div>
</footer>
<script src="{A}assets/js/site.js" defer></script>
</body>
</html>
'''


def add_toc(body):
    def one(m):
        art, lang = m.group(0), m.group(1)
        items = re.findall(r'<section id="([^"]+)">\s*<h2>(.*?)</h2>', art, re.S)
        lis = ''.join(f'<li><a href="#{i}">{re.sub("<[^>]+>", "", t)}</a></li>' for i, t in items)
        label = 'Contents' if lang == 'en' else 'Spis treści'
        toc = (f'<nav class="toc" aria-label="{label}"><p class="mono-label" style="margin-bottom:14px">{label}</p>'
               f'<ol>{lis}</ol><!--BACK--></nav>')
        return art.replace('<!--TOC-->', toc)
    return re.sub(r'<div class="doc wrap" lang="(en|pl)">(.*?)</div><!--/doc-->', one, body, flags=re.S)


def keep_lang(html, lang):
    """Remove every element written for the other language, unwrap plain spans."""
    other = 'pl' if lang == 'en' else 'en'
    soup = BeautifulSoup(html, 'html.parser')
    for el in soup.find_all(attrs={'lang': other}):
        if el.name != 'html':
            el.decompose()
    for el in soup.find_all('span', attrs={'lang': lang}):
        if list(el.attrs) == ['lang']:
            el.unwrap()
    # Attributes cannot hold a <span lang>: alt-pl="…" / aria-label-pl="…" replace the base attribute on /pl/.
    for el in soup.find_all(True):
        for k in [k for k in el.attrs if k.endswith('-pl')]:
            v = el.attrs.pop(k)
            if lang == 'pl':
                el[k[:-3]] = v
    return str(soup)


# Assets are served with a 4 h browser cache (GitHub Pages behind Cloudflare). Every link to
# a stylesheet, script or image carries a hash of the file, so a changed file gets a new URL
# and nobody keeps an old copy after a deploy.
ASSET = re.compile(r'((?:\.\./)*|/|https://minimalistic\.solutions/)(assets/(?:css|js|img)/[\w./-]+\.(?:css|js|webp|png|svg|jpg))(?=["\s,)])')
_hashes = {}


def versioned(html):
    def one(m):
        rel = m.group(2)
        if rel not in _hashes:
            f = ROOT / rel
            _hashes[rel] = hashlib.md5(f.read_bytes()).hexdigest()[:8] if f.exists() else None
        h = _hashes[rel]
        return m.group(0) + (f'?v={h}' if h else '')
    return ASSET.sub(one, html)


def build():
    sitemap = []
    # <lastmod> is the day a page's HTML last changed, not the day of the build: keep the old date
    # for pages that come out identical (search engines ignore lastmod that changes on every deploy).
    sm = ROOT / 'sitemap.xml'
    old = dict(re.findall(r'<loc>(.*?)</loc>\s*<lastmod>(.*?)</lastmod>', sm.read_text(encoding='utf-8'))) if sm.exists() else {}
    lastmod = {}
    for f in sorted(PAGES.glob('*.html')):
        raw = f.read_text(encoding='utf-8')
        mm = re.match(r'\s*<!--(\{.*?\})-->\s*', raw, re.S)
        m = json.loads(mm.group(1))
        src = add_toc(raw[mm.end():])
        for lang in ([m['only']] if m.get('only') else LANGS):
            depth = m.get('depth', 0) + (1 if lang == 'pl' else 0)
            if m.get('absolute'):
                A = P = '/'
            else:
                A = '../' * depth
                P = A + ('pl/' if lang == 'pl' else '')
            body = src
            if m.get('back'):
                nm = m['back_name']
                body = body.replace('<!--BACK-->', f'<a class="back tlink" href="{m["back"]}">&lt; {L("Back to " + nm, "Wróć do: " + nm)}</a>')
            body = (body.replace('{{A}}', A).replace('{{P}}', P).replace('{{LOGIN}}', LOGIN)
                        .replace('{{MAIL}}', MAIL).replace('{{PLAY_KS}}', PLAY_KS[lang])
                        .replace('{{PLAY}}', PLAY[lang]))
            html = head(lang, m, A) + topbar(lang, m, P) + '<main id="main">\n' + body + '\n</main>\n' + footer(lang, m, P, A)
            html = versioned(keep_lang(html, lang))
            out = ROOT / (('pl/' if lang == 'pl' and not m.get('only') else '') + m['out'])
            out.parent.mkdir(parents=True, exist_ok=True)
            same = out.exists() and out.read_text(encoding='utf-8') == html
            lastmod[url(lang, m['out'])] = old.get(url(lang, m['out']), TODAY) if same else TODAY
            out.write_text(html, encoding='utf-8')
            print('built', out.relative_to(ROOT))
        if not m.get('noindex'):
            sitemap.append(m['out'])

    rows = []
    for out in sitemap:
        for lang in LANGS:
            alts = ''.join(f'\n    <xhtml:link rel="alternate" hreflang="{l}" href="{url(l, out)}"/>' for l in LANGS)
            alts += f'\n    <xhtml:link rel="alternate" hreflang="x-default" href="{url("en", out)}"/>'
            rows.append(f'  <url>\n    <loc>{url(lang, out)}</loc>\n    <lastmod>{lastmod[url(lang, out)]}</lastmod>{alts}\n  </url>')
    (ROOT / 'sitemap.xml').write_text(
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n'
        + '\n'.join(rows) + '\n</urlset>\n', encoding='utf-8')
    print('sitemap.xml:', len(rows), 'urls')


if __name__ == '__main__':
    build()
