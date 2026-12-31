# Scan papers

Photograph your papers or add a PDF. The page straightens them, cleans them and puts them in one small PDF. Nothing leaves your device.

<sub><a href="README.md">Español</a></sub>

![Three made-up papers, straight and in order](docs/screen-en.webp)

## Start

You need Node 20 or newer. There is nothing to install:

```
npm start
```

Open the address it prints, usually <http://localhost:8080>.

## Your own copy

It's just plain files, with no server or accounts. Upload them to any web host, even inside a folder of a site you already have. It works as is on GitHub Pages.

After the first visit it also opens without a connection. Browsers allow that only with `https`. The camera needs `https` too, except on your own computer.

## What you can change

| What | Where |
|---|---|
| Every word on the screen, in Spanish and English | `app/papeles/textos.json` |
| The colors of the page | `app/base/base.css` and the top of `app/taller/taller.css` |
| How it finds the sheet in the photo | `app/taller/core/find.js` |
| The styles: color, gray, black and white, photo | `app/taller/core/clean.js` |
| Page order, rotation and undo | `app/papeles/core/pages.js` |
| The sheet size and the PDF file size | `app/papeles/core/build.js` |
| How long unfinished work is kept | `app/papeles/ui/store.js` |

## Good to know

- If it isn't sure where the sheet ends, it doesn't crop: it lets you move the corners.
- Pages from a PDF go in as they are, with their text and forms. They don't become pictures.
- It doesn't read the words: what you photograph stays a picture, so you can't search inside it.
- Unfinished work waits in that browser for up to 30 days, three documents at most.
- HEIC photos from an iPhone open if the browser can decode them. If not, convert them to JPG.
- The camera was only tested with a simulated camera, not on a real phone.
- The page is not allowed to talk to other sites.

## Credits and license

PDFs are shown with pdf.js by [@mozilla](https://github.com/mozilla/pdf.js) and written with pdf-lib, using the version by [@cantoo-scribe](https://github.com/cantoo-scribe/pdf-lib). The code that finds and cleans the sheet is our own. The font is Geist, by [@vercel](https://github.com/vercel/geist-font). Everything included, with its license, is in [THIRD_PARTY.md](THIRD_PARTY.md). The rest is MIT.
