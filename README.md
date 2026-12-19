# CV Tailor

> **English summary.** A Chrome (MV3) extension that tailors your CV to the job posting you have open, and then
> helps you fill in the application form. It never invents experience: every generated CV goes through a guard
> that drops anything your profile does not back up. It never submits a form: it fills only the fields you approve,
> and legal acknowledgements are always left to you.
>
> - **Tailoring:** reads the posting, matches its requirements against your profile, generates a tailored CV with
>   an LLM and scores it like an ATS would. Runs on your own Claude Code subscription through a local connector
>   (Chrome native messaging); the Claude API is also supported.
> - **Applying:** reads the application form and proposes values from your profile and saved answers. Tested on
>   real Greenhouse, Lever, Ashby, Workable and Teamtailor forms.
> - **How it is built:** TypeScript, React, Vite; hexagonal architecture (the domain knows nothing about Chrome,
>   the DOM or the LLM), MVVM per UI feature, spec-driven development with TDD (200+ tests, every acceptance
>   criterion in [SPEC.md](SPEC.md) closed by a test).
>
> Documentation and code comments are in Spanish.

Extensión de Chrome (MV3) que adapta tu CV a una oferta de empleo y te ayuda a rellenar el formulario de candidatura. No inventa experiencia y nunca envía el formulario. Las reglas y el alcance están en [SPEC.md](SPEC.md).

## Instalación

```bash
npm install && npm run build
```

Después, en `chrome://extensions`, activa el **modo de desarrollador**, pulsa **Cargar descomprimida**, elige la carpeta `dist` y pulsa el icono de CV Tailor. Si mueves la carpeta del proyecto, vuelve a cargarla desde la nueva ruta.

Para adaptar el CV con tu suscripción de Claude Code, sin API key, instala una vez el conector:

```bash
npm run install-host                    # Claude Code (debe tener la sesión iniciada)
npm run install-host -- --uninstall
```

Escribe `~/.config/cv-tailor/` y el manifiesto del conector en la carpeta de Chrome. La ruta de Claude Code está en `~/.config/cv-tailor/config.json`; la extensión no puede cambiarla. Claude Code corre sin herramientas, MCP, hooks ni tu `~/.claude/CLAUDE.md`, y en una carpeta temporal vacía.

## Primer uso

En **Ajustes**:

1. **Motor:** «CLI en este ordenador» (por defecto, con el conector instalado) o «API de Claude» (en construcción: sin probar con una oferta real). Con la API, guarda tu API key; se guarda **sin cifrar** en `chrome.storage.local`.
2. Importa tu perfil en JSON. El formato está en [`profile.example.json`](profile.example.json). Puedes guardar el tuyo como `profile.json`, que está en `.gitignore`.

## Uso

1. Abre la oferta y pulsa el icono de CV Tailor. Eso da permiso para leer la pestaña; hay que repetirlo al cambiar de pestaña o de sitio.
2. **Analizar oferta** → **Generar CV** → edita lo que quieras → **Descargar PDF**.
3. El PDF se descarga como `CV_<Nombre>_<Empresa>.pdf` y se guarda también en el historial.

Si cierras el panel y lo vuelves a abrir, recuperas el análisis y el CV con tus cambios. Se borran al cerrar Chrome o recargar la extensión.

### Rellenar el formulario de candidatura (fase 2, en curso)

Con el formulario abierto en la misma pestaña, pulsa **Leer formulario** en la sección *Formulario de candidatura*. No hace falta analizar la oferta: sin análisis rellena con tu perfil y el CV lo adjuntas tú.

- Propone nombre, apellidos, email, teléfono, LinkedIn, GitHub y ciudad desde tu perfil, y adjunta el CV con tus cambios.
- Solo rellena las filas que marques. Si un campo ya tiene valor en la página, no viene marcado.
- Las preguntas abiertas quedan vacías para que las escribas tú. Los `<select>`, botones de opción, botones Sí/No y grupos de casillas se rellenan con lo que elijas en el panel.
- Las aceptaciones legales (política de privacidad, términos, arbitraje…) nunca se rellenan ni se recuerdan: las marcas tú después de leerlas.
- Los desplegables propios de Greenhouse no se pueden rellenar desde la extensión (solo responden a eventos reales del usuario): el panel te muestra tu respuesta para que la elijas tú en la página.
- **Modo debugger (opcional):** la versión `dist-debugger` (`npm run build:debugger`) sí puede elegir en esos desplegables. Pide el permiso `debugger` porque son desplegables que solo responden a clics reales, y Chrome no deja pedir ese permiso más tarde. Chrome avisa al instalarla y muestra «CV Tailor está depurando este navegador» mientras elige. Viene apagado: actívalo en Ajustes. Apagado, los eliges tú. Comparte ID con la versión normal: carga solo una de las dos.
- Marca **Recordar para otras ofertas** y la respuesta se propondrá cuando otra oferta haga la misma pregunta. Se ven y se borran en Ajustes.
- **Nunca envía el formulario.** Revísalo y pulsa enviar tú.

Probado en formularios reales de Greenhouse, Lever, Ashby, Workable y Teamtailor. Varios suben el CV a sus servidores en cuanto se adjunta, y Ashby guarda cada respuesta al cambiarla, antes de que envíes la candidatura.

## Comandos

```bash
npm test           # vitest
npm run typecheck
npm run build      # extensión en dist/
npm run build:debugger  # versión con modo debugger en dist-debugger/
npm run e2e        # build + prueba E2E en Chrome headless
npm run install-host  # conector para usar una CLI local (Claude Code…)
```

En esta máquina, los tests se lanzan con `npx vitest run --maxWorkers=1 --minWorkers=1`.

### Prueba E2E

`npm run e2e` necesita **Google Chrome instalado** (por defecto en `/Applications/Google Chrome.app`; otra ruta con `CHROME_PATH=...`). Usa `puppeteer-core` con la extensión de `dist`, sirve una oferta en localhost, pulsa de verdad el icono de la extensión y simula las respuestas de la API de Claude. Recorre el flujo hasta descargar el PDF. No cubre el relleno de formularios.

Con `node scripts/e2e-flow.mjs real` llama a la API de verdad con una key falsa y debe mostrar el error de API key.

El perfil de Chrome, las descargas y las capturas van a un directorio temporal nuevo en cada ejecución; el script imprime su ruta.

## Limitaciones conocidas

- Al cerrar Chrome o recargar la extensión se pierde el CV que no se haya descargado.
- Formularios: los desplegables propios de Greenhouse se eligen a mano salvo con la versión debugger. En Lever, «Current location» y en Ashby «Location» hay que elegirlas de sus sugerencias. Las aceptaciones legales las marcas tú siempre. Probado en Greenhouse, Lever, Ashby, Workable y Teamtailor; Ashby guarda cada respuesta en su servidor en cuanto cambia, y Teamtailor sube el CV en cuanto se adjunta, antes de enviar. Si el formulario se abre con un botón («Apply»), púlsalo antes de leerlo.
- Formularios: el adjunto del CV en Greenhouse no se ha comprobado con la subida real; el panel lo marca como «compruébalo en la página».
- Motor CLI: solo Claude Code, por ahora. Otras CLI (Copilot, Gemini, Codex) no se admiten hasta comprobar que corren igual de aisladas. Gasta de tu plan de Claude Code.
- Las skills escritas a mano no pasan por el guard.
- El guard no detecta cifras infladas ni tecnologías que no estén ni en el catálogo ni en la oferta.
- No lee ofertas ni formularios dentro de iframes de otro dominio (habitual cuando una empresa incrusta Greenhouse en su web).
- La fuente del PDF no tiene caracteres no latinos (ni la «ł»).
- El historial se guarda, pero aún no hay pantalla para verlo.
- Aún no se ha probado con respuestas reales de la API de Claude.
