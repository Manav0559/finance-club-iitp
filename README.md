# Finance Club, IIT Patna

The club page and learning roadmap of the Finance Club, IIT Patna.

**Live demo:** https://manav0559.github.io/finance-club-iitp/

[![The club page](finance/assets/share.jpg)](https://manav0559.github.io/finance-club-iitp/)

This is a demo. Some details are still being confirmed by the club.

## What is in it

- **Club page:** a 3D candlestick opening, an introduction whose drawing changes as you scroll, achievements, the four wings, events, guest speakers and Vittarang.
- **[Roadmap](https://manav0559.github.io/finance-club-iitp/roadmap.html):** stages for Investing, Consulting, Product Management, and Marketing & Design, with search.

It works on phones and laptops, with a keyboard, and for visitors who have reduced motion switched on.

## Run it

It is plain HTML, CSS and JavaScript, so there is nothing to install. Open `finance/index.html`, or run:

```sh
python3 -m http.server -d finance 8000
```

## Edit it

| To change | Edit | Then run |
|---|---|---|
| Text, events, people | `finance/index.html` | |
| Roadmap stages | `finance/roadmap-data.js` | `node src/build-roadmap.js` |
| Quant League chart | `src/quant-league-2024q4.txt` | `node src/build-chart.js` |
| 3D scenes | `src/scene.js`, `src/hall.js` | `npm i --no-save ogl esbuild && npx esbuild src/scene.js --bundle --minify --outfile=finance/scene.js` |

Every push to `main` updates the live demo.

## Credits

Built with [GSAP](https://gsap.com), [Lenis](https://github.com/darkroomengineering/lenis), [OGL](https://github.com/oframe/ogl), [PhotoSwipe](https://photoswipe.com) and [Space Grotesk](https://github.com/floriankarsten/space-grotesk). Their licences are in `finance/vendor`. Quant League data is from [QuantConnect](https://www.quantconnect.com/league/2024-q4/). Photos belong to the club or to the owner named in the caption, and are not free to reuse.
