# Escanear papeles

Fotografía tus papeles o agrega un PDF. La página los endereza, los limpia y los junta en un solo PDF ligero. Nada sale de tu dispositivo.

<sub><a href="README.en.md">English</a></sub>

![Tres papeles inventados, ya derechos y en orden](docs/screen-es.webp)

## Empezar

Necesitas Node 20 o superior. No hay nada que instalar:

```
npm start
```

Abre la dirección que aparece, casi siempre <http://localhost:8080>.

## Tu propia copia

Son solo archivos, sin servidor ni cuentas. Súbelos a cualquier hosting, incluso dentro de una carpeta de un sitio que ya tengas. En GitHub Pages funciona tal cual.

Después de la primera visita también abre sin conexión. Los navegadores solo lo permiten con `https`. La cámara también necesita `https`, menos en tu propia computadora.

## Qué puedes cambiar

| Qué | Dónde |
|---|---|
| Cada palabra de la pantalla, en español e inglés | `app/papeles/textos.json` |
| Los colores de la página | `app/base/base.css` y el principio de `app/taller/taller.css` |
| Cómo encuentra la hoja en la foto | `app/taller/core/find.js` |
| Los acabados: color, gris, blanco y negro, foto | `app/taller/core/clean.js` |
| El orden, los giros y deshacer | `app/papeles/core/pages.js` |
| El tamaño de la hoja y el peso del PDF | `app/papeles/core/build.js` |
| Cuánto se guarda lo que dejas a medias | `app/papeles/ui/store.js` |

## Conviene saber

- Si la página no está segura de dónde termina la hoja, no recorta: te deja mover las esquinas.
- Las páginas de un PDF entran tal cual, con su texto y sus formularios. No se vuelven fotos.
- No lee las palabras: lo que fotografías queda como imagen, así que no se puede buscar dentro.
- Lo que dejas a medias espera en ese navegador hasta 30 días, tres documentos como mucho.
- Las fotos HEIC de un iPhone se abren si el navegador puede decodificarlas. Si no, pásalas a JPG.
- La cámara solo se probó con una simulada, no con un teléfono de verdad.
- La página no puede hablar con otros sitios.

## Créditos y licencia

Los PDF se muestran con pdf.js, de [@mozilla](https://github.com/mozilla/pdf.js), y se escriben con pdf-lib, en la versión de [@cantoo-scribe](https://github.com/cantoo-scribe/pdf-lib). Lo que encuentra y limpia la hoja es código propio. La letra es Geist, de [@vercel](https://github.com/vercel/geist-font). Todo lo incluido, con su licencia, está en [THIRD_PARTY.md](THIRD_PARTY.md). Lo demás es MIT.
