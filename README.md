# Panduro Konst & Design

The showroom site for pandurodesign.com: jewellery, reflectors, upcoming market fairs and contact details. Nothing is sold here.

Plain static files with no build step. GitHub Pages publishes the `main` branch as it is.

- **Fairs:** come from a public Apple calendar. `.github/workflows/fairs.yml` reads it every three hours and rewrites `data/marknader.js`, so change the calendar, not the file. Title, place, dates, hours, URL and notes are all shown on the site, so keep private remarks out of the notes: published text also stays in the git history. Notes are cut at about 500 characters. A repeating event only shows its first date, so add each fair as its own event. The calendar link is the Actions secret `CALENDAR_URL`. To update at once: Actions, "Fairs from the calendar", Run workflow.
- **Pieces and texts:** `index.html`. The home page pictures are chosen with `data-visa` there; each needs a file in `img/hem`.
- **Look and behaviour:** `css/ljuset.css` and `js/ljuset.js`. After changing one of these, change its `?v=` value in `index.html` so browsers fetch the new file.
- **Pictures:** `img/k` category screens, `img/hem` home page, `img/v` and `img/fri` category pages, `img/l` popup, `img/p` extra photos.

Preview: run `python3 -m http.server` in this folder and open http://localhost:8000.

Fonts: Familjen Grotesk and IBM Plex Mono, under the SIL Open Font License (see `fonts/`). The photos and texts belong to Panduro Konst & Design.
