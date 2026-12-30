# Trusted Sources

The list the checker enforces is `sources` in [config/catalogue-contribution.json](../../../../config/catalogue-contribution.json). The workflow's firewall allows the same hosts and their subdomains, plus `web.archive.org`; a test keeps the two lists equal. The owner changes the list; an automated contribution cannot.

| Tier | Host | Family | Good for |
| --- | --- | --- | --- |
| 1 | casio.co.jp | casio | Casio's Japanese product pages (model numbers in Latin letters) |
| 1 | ~~casio.com~~ | casio | **Refuses automated access** (`automatedAccess: false`): not usable, not even archived |
| 1 | hp.com | hp | HP product pages and manuals |
| 1 | ti.com | ti | Texas Instruments product and education pages |
| 1 | global.sharp, sharp.co.jp | sharp | Sharp product pages |
| 1 | canon.com, global.canon | canon | Canon product pages |
| 2 | datamath.org | datamath | Texas Instruments and many other brands, with photos and dates |
| 2 | oldcalculatormuseum.com | oldcalculatormuseum | Early electronic and electromechanical desktop calculators |
| 2 | calculator-museum.nl | calculator-museum-nl | Collection pages with photos |
| 2 | vintage-calculators.nl | vintage-calculators-nl | Electronic calculators by brand |
| 2 | electronixandmore.com | electronixandmore | Collection of early electronic calculators |
| 2 | vintagecalculators.com | vintagecalculators | Vintage Calculators Web Museum |
| 2 | calcuseum.com | calcuseum | The catalogue's own primary listing |
| 2 | ~~hpmuseum.org~~ | hpmuseum | **Refuses automated access** (`automatedAccess: false`): not usable, not even archived |
| 2 | rskey.org | rskey | Programmable and scientific calculators |
| 2 | ub.fnwi.uva.nl | uva-computermuseum | The University of Amsterdam's computer museum: one page, `computermuseum/calclist.html`, with year, brand and model of each calculator it holds (mostly 1940s to 1980s) |
| 2 | computermuseum.informatik.uni-stuttgart.de | stuttgart-computermuseum | The University of Stuttgart's computer museum: its collection list `cm003_en.html` (year, brand, model), linking to pages per machine |
| 3 | calculator.org, wikipedia.org, hpcalc.org | own families | Finding sources; not counted for acceptance |
| archive | web.archive.org | the archived site | Manufacturer pages that are no longer online: `https://web.archive.org/web/<timestamp>/<original URL>` |

## Access

Observed from GitHub's runners and from a workstation on 2026-12-30:

- **casio.com** (all its subdomains: www, edu, support) and **hpmuseum.org** answer every automated request with 403. This is bot protection, not a cookie banner: a fetch tool never sees banners, and a browser-like request was refused as well. The configuration marks them `automatedAccess: false`. The checker refuses evidence from them, including archived copies, so that their choice is respected. For Casio, use casio.co.jp and the specialist sites; for HP, use hp.com, datamath.org, rskey.org and the museums.
- **computermuseum.informatik.uni-stuttgart.de** refused the connection from GitHub's runner on 2026-12-30, although it answers from a workstation. Try it once; if it fails, move on.
- **vintagecalculators.com** did not answer within 15 seconds. Try it once; if it fails, move on.
- **Search pages** (for example `global.sharp/search/`) build their results with JavaScript. A fetch returns no results, so don't use them.
- These answered normally: global.sharp, global.canon, hp.com, education.ti.com, datamath.org, calculator-museum.nl, vintage-calculators.nl, oldcalculatormuseum.com, electronixandmore.com, rskey.org, calcuseum.com, calculator.org, hpcalc.org, wikipedia.org.

## Finding the page about a model

- **datamath.org:** model pages are grouped by type, for example `https://www.datamath.org/Graphing/TI-84PLUS_CSE.htm`. The index pages (`Album_Graph.htm`, `Index_Album.htm`) link to them.
- **calculator.org** (tier 3): model pages such as `https://www.calculator.org/calculators/Casio_fx-9860GII.html` often link to the manufacturer and the museums. Use them to find tier 1–2 pages, not as evidence.
- **Wikipedia** (tier 3): the references at the bottom of an article often lead to the manufacturer or a museum.
- **Brands the app does not have** are `REJECTED` in the brief: copy that. The checker itself looks the brand up in the brand registers (calculator.org's manufacturer list and the two university museum lists) and may change the line to `UNCERTAIN` for the maintainer. Do not research those lines.
- Report a source you could not reach under `unavailable`. That is not evidence that the model does not exist.

Notes:

- Archived copies count as the site they archive, so an archived global.sharp page is tier 1, and an archived page of an unlisted site counts for nothing. Archived copies of a site that refuses automated access are refused: the archive is for pages that are gone, not a way around a site's choice.
- The checker reads HTML and plain text only. PDF manuals cannot be confirmed automatically yet; cite the HTML page that links to them, and mention the manual in `explanation`.
- Several sites reproduce data from each other or from calcuseum. If a page says it copies another source, set `derivedFrom` to that source so it is not counted twice.
- None of these sites states a licence for its data (see [DATA-SOURCES.md](../../../../DATA-SOURCES.md)). The catalogue records model names, years and types as facts with the source URL; it never copies descriptions or photos.
