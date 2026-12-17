# CV Tailor

Extensión de Chrome (MV3) que adapta tu CV a una oferta de empleo. Las reglas y el alcance están en [SPEC.md](SPEC.md).

## Instalación

```bash
npm install && npm run build
```

Después, en `chrome://extensions`, activa el **modo de desarrollador**, pulsa **Cargar descomprimida**, elige la carpeta `dist` y pulsa el icono de CV Tailor.

## Primer uso

En **Ajustes**:

1. Guarda tu API key de Claude. Se guarda **sin cifrar** en `chrome.storage.local`.
2. Importa tu perfil en JSON. El formato está en [`profile.example.json`](profile.example.json). Puedes guardar el tuyo como `profile.json`, que está en `.gitignore`.

## Uso

1. Abre la oferta y pulsa el icono de CV Tailor. Eso da permiso para leer la pestaña; hay que repetirlo al cambiar de pestaña o de sitio.
2. **Analizar oferta** → **Generar CV** → edita lo que quieras → **Descargar PDF**.
3. El PDF se descarga como `CV_<Nombre>_<Empresa>.pdf` y se guarda también en el historial.

## Comandos

```bash
npm test           # vitest
npm run typecheck
npm run build      # extensión en dist/
npm run e2e        # build + prueba E2E en Chrome headless
```

En esta máquina, los tests se lanzan con `npx vitest run --maxWorkers=1 --minWorkers=1`.

### Prueba E2E

`npm run e2e` necesita **Google Chrome instalado** (por defecto en `/Applications/Google Chrome.app`; otra ruta con `CHROME_PATH=...`). Usa `puppeteer-core` con la extensión de `dist`, sirve una oferta en localhost, pulsa de verdad el icono de la extensión y simula las respuestas de la API de Claude. Recorre el flujo hasta descargar el PDF.

Con `node scripts/e2e-flow.mjs real` llama a la API de verdad con una key falsa y debe mostrar el error de API key.

El perfil de Chrome, las descargas y las capturas van a un directorio temporal nuevo en cada ejecución; el script imprime su ruta.

## Limitaciones conocidas

- Al cerrar el panel se pierde el CV que no se haya descargado.
- Las skills escritas a mano no pasan por el guard.
- El guard no detecta cifras infladas ni tecnologías que no estén ni en el catálogo ni en la oferta.
- No lee ofertas dentro de iframes.
- La fuente del PDF no tiene caracteres no latinos (ni la «ł»).
- El historial se guarda, pero aún no hay pantalla para verlo.
- Aún no se ha probado con respuestas reales de la API de Claude.
