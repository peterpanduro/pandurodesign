# Panduro Konst & Design

The showroom site for pandurodesign.com: jewellery, reflectors, upcoming market fairs and contact details. Nothing is sold here.

Plain static files with no build step. GitHub Pages publishes the `main` branch as it is.

- **Fairs:** edit `data/marknader.js`. Past fairs disappear by themselves.
- **Pieces and texts:** `index.html`. The home page picks its pictures in `js/ljuset.js`.
- **Look and behaviour:** `css/ljuset.css` and `js/ljuset.js`. After changing one of these, or `data/marknader.js`, change its `?v=` value in `index.html` so browsers fetch the new file.
- **Pictures:** `img/k` category screens, `img/hem` home page, `img/v` and `img/fri` category pages, `img/l` popup, `img/p` extra photos.

Preview: run `python3 -m http.server` in this folder and open http://localhost:8000.

Fonts: Familjen Grotesk and IBM Plex Mono, under the SIL Open Font License (see `fonts/`). The photos and texts belong to Panduro Konst & Design.
