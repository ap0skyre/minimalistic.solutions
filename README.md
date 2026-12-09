# minimalistic.solutions

Statyczna strona studia (GitHub Pages + Cloudflare). Bez frameworka i bez kroku budowania na serwerze.

## Struktura

```
index.html                         strona główna studia
outlier/                           strona Outliera
outlier/privacy-policy/            polityka prywatności Outliera (EN + PL)
outlier/delete-account/            usuwanie konta Outliera (EN + PL)
killswitch/                        strona Killswitcha (z działającym demo)
killswitch/privacy-policy/         polityka prywatności Killswitcha (EN + PL)
badsector/                         strona BADSECTOR (grywalne demo na silniku z gry)
badsector/privacy-policy/          polityka prywatności BADSECTOR (EN + PL)
badsector/delete-data/             usuwanie danych online BADSECTOR (EN + PL)
badsector/terms/                   warunki korzystania z BADSECTOR (EN + PL)
forever/                           strona Forever (scena z menu gry na żywo, ogony w serce)
forever/privacy-policy/            polityka prywatności Forever (EN + PL)
forever/terms/                     warunki korzystania z Forever (EN + PL)
404.html
assets/css  assets/js  assets/fonts (fonty lokalnie, bez Google Fonts = RODO ok)
assets/img
_build/                            źródła stron + build.py (Jekyll pomija foldery z "_")
CNAME                              minimalistic.solutions
```

## Języki i SEO

Każda strona ma dwa adresy: angielski (`/outlier/`) i polski (`/pl/outlier/`), z `hreflang`,
`canonical`, danymi strukturalnymi (JSON-LD) i `sitemap.xml` generowanym automatycznie.
Wybór języka z przełącznika zapamiętuje się w przeglądarce.

Po wdrożeniu dodaj domenę w Google Search Console i zgłoś `https://minimalistic.solutions/sitemap.xml`.

## Edycja treści

Nie edytuj wygenerowanych `index.html` ręcznie. Treść jest w `_build/pages/*.html`,
a wspólny nagłówek, top bar i stopka w `_build/build.py`. Po zmianie uruchom:

```
pip install beautifulsoup4     # tylko raz
python _build/build.py
```

Języki: każdy tekst występuje dwa razy, `<span lang="en">…</span><span lang="pl">…</span>`.
Każdy język jest budowany jako osobna strona (/ i /pl/), z czystym HTML w jednym języku.
Atrybuty (`alt`, `aria-label`) tłumaczy się dopiskiem `-pl`: `alt="Outlier icon" alt-pl="Ikona Outliera"`.
`<lastmod>` w `sitemap.xml` zmienia się tylko dla stron, których HTML faktycznie się zmienił.

## Deploy na GitHub Pages

1. Utwórz repo (np. `minimalistic.solutions`) i wrzuć zawartość tego folderu do gałęzi `main`.
2. Settings → Pages → Source: *Deploy from a branch*, `main` / `/ (root)`.
3. Custom domain: `minimalistic.solutions` (plik `CNAME` już jest). Po wystawieniu certyfikatu zaznacz *Enforce HTTPS*.

## DNS w Cloudflare (na start wszystko jako „DNS only”, szara chmurka)

| Typ   | Nazwa | Wartość                |
|-------|-------|------------------------|
| A     | @     | 185.199.108.153        |
| A     | @     | 185.199.109.153        |
| A     | @     | 185.199.110.153        |
| A     | @     | 185.199.111.153        |
| AAAA  | @     | 2606:50c0:8000::153    |
| AAAA  | @     | 2606:50c0:8001::153    |
| AAAA  | @     | 2606:50c0:8002::153    |
| AAAA  | @     | 2606:50c0:8003::153    |
| CNAME | www   | TWOJLOGIN.github.io    |

Proxy (pomarańczową chmurkę) włączaj dopiero, gdy HTTPS na GitHubie działa. Tryb SSL w Cloudflare ustaw na **Full**, nigdy Flexible.

## Login zespołu (Raspberry Pi)

Przycisk „Login” w prawym górnym rogu prowadzi do `https://app.minimalistic.solutions/`.
Ta subdomena będzie wystawiona z Raspberry Pi przez **Cloudflare Tunnel** (`cloudflared`), bez otwierania portów w routerze.
Adres zmieniasz w jednym miejscu: `LOGIN` w `_build/build.py`.

## Po wdrożeniu: Play Console

Zaktualizuj w Play Console adresy, które dziś wskazują na `ap0skyre.github.io`:

- Outlier, polityka prywatności: `https://minimalistic.solutions/outlier/privacy-policy/`
- Outlier, usuwanie konta: `https://minimalistic.solutions/outlier/delete-account/`
- Killswitch, polityka prywatności: `https://minimalistic.solutions/killswitch/privacy-policy/`
- BADSECTOR, polityka prywatności: `https://minimalistic.solutions/badsector/privacy-policy/`
- BADSECTOR, usuwanie konta/danych: `https://minimalistic.solutions/badsector/delete-data/`
- Forever, polityka prywatności: `https://minimalistic.solutions/forever/privacy-policy/`

Stare strony na `ap0skyre.github.io` zostaw włączone, dopóki Play Console nie zaakceptuje nowych adresów.

## BADSECTOR: skąd są pliki

- `assets/js/badsector.js`: animacja startowa planszy, grywalny sektor i podpowiedzi. Silnik (generator no-guess, solver, 3BV)
  to kopia `design/engine/engine.js` z repo gry, więc kod sektora z demo otwiera tę samą planszę w aplikacji.
- `assets/img/badsector/*.webp`: zrzuty z emulatora (wariant benchmark, 1080×2400 bez paska statusu), po angielsku.
- `assets/img/badsector.svg`: ikona aplikacji (kot zza miny), źródło w repo gry: `design/icon/`.

## Forever: skąd są pliki

- `assets/img/forever/scene.png`, `title.png`, `tails.png`, `bond.png`, `lynx.png`, `nyx.png`, `icon-192.png`: rysowane
  tymi samymi skryptami co w grze (`tools/art/menu.py`, `ogony.py`, `ikona.py` w repo gry, wspólna paleta `paleta.py`).
- `assets/img/forever/*.webp`: zrzuty z gry (Godot, `tests/zrzut.gd`), obraz świata 1:1 w wersji `-800` i ×2 w pełnej.
  Polskie: `<scena>.webp`, angielskie: `<scena>-en.webp` (strona /pl/ bierze polskie z atrybutów `src-pl`/`srcset-pl`).
  Angielskie robi `_build/forever_zrzut_en.gd` (tłumaczy interfejs tylko na czas zrzutu, repo gry zostaje bez zmian):
  `Godot --path <repo gry> --script <ten plik> -- <scena> <plik.png>`. Szyldy w mieście (KINO, SKLEP) są częścią grafiki i zostają po polsku.
  Na zrzutach nie może być prywatnych tekstów z wersji prezentowej.
- `assets/js/site.js` (blok FOREVER): scena z menu gry składana z warstw w pikselach gry; stuknięcie w koty splata ogony w serce.
