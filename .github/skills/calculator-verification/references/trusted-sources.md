# Trusted Sources

The list the checker enforces is `sources` in [config/catalogue-contribution.json](../../../../config/catalogue-contribution.json). The workflow's firewall allows the same hosts and their subdomains, plus `web.archive.org`; a test keeps the two lists equal. The owner changes the list; an automated contribution cannot.

| Tier | Host | Family | Good for |
| --- | --- | --- | --- |
| 1 | casio.com, casio.co.jp | casio | Current and archived Casio product pages and manuals |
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
| 2 | hpmuseum.org | hpmuseum | HP calculators |
| 2 | rskey.org | rskey | Programmable and scientific calculators |
| 3 | calculator.org, wikipedia.org, hpcalc.org | own families | Finding sources; not counted for acceptance |
| archive | web.archive.org | the archived site | Archived manufacturer pages: `https://web.archive.org/web/<timestamp>/<original URL>` |

Notes:

- Archived copies count as the site they archive, so an archived casio.com page is tier 1 and an archived page of an unlisted site counts for nothing.
- The checker reads HTML and plain text only. PDF manuals cannot be confirmed automatically yet; cite the HTML page that links to them, and mention the manual in `explanation`.
- Several sites reproduce data from each other or from calcuseum. If a page says it copies another source, set `derivedFrom` to that source so it is not counted twice.
- None of these sites states a licence for its data (see [DATA-SOURCES.md](../../../../DATA-SOURCES.md)). The catalogue records model names, years and types as facts with the source URL; it never copies descriptions or photos.
