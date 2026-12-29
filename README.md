# Panduro Konst & Design

The showroom site for pandurodesign.com: jewellery, reflectors, upcoming market fairs and contact details. Nothing is sold here.

Plain static files with no build step. GitHub Pages publishes the `main` branch as it is.

- **Fairs:** edit `data/marknader.js`, nothing else. Visitors may see the old list for about ten minutes. Past fairs disappear by themselves.
- **Pieces and texts:** `index.html`. The home page pictures are chosen with `data-visa` there; each needs a file in `img/hem`.
- **Look and behaviour:** `css/ljuset.css` and `js/ljuset.js`. After changing one of these, change its `?v=` value in `index.html` so browsers fetch the new file.
- **Pictures:** `img/k` category screens, `img/hem` home page, `img/v` and `img/fri` category pages, `img/l` popup, `img/p` extra photos.

Preview: run `python3 -m http.server` in this folder and open http://localhost:8000.

Fonts: Familjen Grotesk and IBM Plex Mono, under the SIL Open Font License (see `fonts/`). The photos and texts belong to Panduro Konst & Design.
