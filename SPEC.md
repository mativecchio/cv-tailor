# CV Tailor — Spec

Extensión de Chrome que, desde una oferta abierta en el navegador, genera un CV adaptado a esa oferta (sin inventar experiencia) y, en fase 2, propone cómo rellenar el formulario de candidatura para que el usuario lo confirme campo a campo.

## Principios

1. **Nunca inventar.** Cada bullet del CV generado referencia un `sourceId` del perfil maestro. Si menciona una tecnología que no está en su bullet fuente ni en `extraSkills`, se descarta (`guardTailoredCV`). El matcher y el guard comparten la regla de qué respalda qué (`TechNormalizer.backedBy`, `languageBacking`).
2. **Hablar el idioma del ATS.** Usar la forma literal de la oferta ("React-Native", "TS") y añadir una variante entre paréntesis una sola vez. Nada de keywords ocultas ni listas de sinónimos.
3. **Humano en el loop.** Nada se envía solo. El submit lo pulsa siempre el usuario.
4. **Determinista donde se pueda.** El LLM extrae y redacta. El matching, la validación y el score son código puro con tests.

## Arquitectura

Hexagonal. El dominio no conoce ni Chrome ni el LLM.

```
src/
  domain/
    model.ts                 JobPosting, MasterProfile, RequirementMatch, TailoredCV
    tech/aliases.ts          catálogo de tecnologías y variantes
    tech/normalizer.ts       findMentions, resolve, backedBy, containsLiteral, formatForCv
    languages.ts             idiomas y niveles: requisito de la oferta × perfil
    text.ts                  comparar texto por palabras completas
    requirement-matcher.ts   oferta × perfil → RequirementMatch[]
    cv/tailored-cv-guard.ts  anti-alucinación
    cv/cv-file-name.ts       nombre del PDF
    ats-scorer.ts            simulación de ATS literal
  application/
    ports.ts                 PageReaderPort, LLMPort, PdfRendererPort, StoragePort, DownloadPort…
    tailor-cv-for-posting.ts caso de uso fase 1, por pasos: analyze, generate, review, download
  adapters/llm/              StructuredLLM (prompts, schema y conversión comunes), CliLLM (CLI local), ClaudeLLMAdapter +
                             StoredKeyLLM (API), SelectedLLM (motor elegido en Ajustes), prompts y schemas zod
  adapters/page/             DomPageReader
  adapters/storage/          ChromeStorage, ChromeSessionStore y validación del perfil
  adapters/pdf/              ReactPdfRenderer; `cv-lines.ts` es la fuente común del PDF y del texto plano
  adapters/download/         BrowserDownloader
  ui/sidepanel/              punto de entrada React y composición de dependencias
  ui/settings/               motor (CLI o API), API key y perfil
  ui/tailor/                 Analizar → Revisar → Descargar
  ui/apply/                  Formulario de candidatura (fase 2)
  domain/form/               campos del formulario y propuesta de valores
  adapters/form/             lectura y relleno dentro de la página (in-page.ts)
  background.ts              abre el sidepanel desde el icono
host/
  cv-tailor-host.ts          conector de native messaging: ejecuta la CLI configurada (scripts/install-host.mjs)
  extension-key.json         clave pública que fija el ID de la extensión
```

## Fase 1: Oferta → CV adaptado + score ATS ✅ (probada con Claude Code; la API, sin probar con una oferta real)

### Historias

- **H1.** Como usuario, con una oferta abierta, pulso "Analizar" y veo los requisitos separados en must y nice, cada uno marcado como ✓ (lo tengo, con evidencia) o ✗.
- **H2.** Pulso "Generar CV" y obtengo una vista previa del CV adaptado: headline, summary, skills en la forma de la oferta y bullets reordenados y reescritos.
- **H3.** Veo los bullets, el titular o el summary que el guard rechazó y el motivo.
- **H4.** Veo el score ATS (`must x/y · nice x/y`) con sugerencias del tipo "aparece como RTK → usa *Redux Toolkit (RTK)*".
- **H5.** Edito el texto, regenero el PDF y lo descargo como `CV_<Nombre>_<Empresa>.pdf`.
- **H6.** Se guarda en el historial: oferta, CV y fecha.

### Criterios de aceptación

- [x] Las variantes de una tecnología resuelven al mismo canónico (React.js, ReactJS y "react js" → `react`).
- [x] Las siglas ambiguas (TS, RN, Node, SOLID…) solo cuentan en mayúsculas exactas y como palabra completa.
- [x] "React Native" no cuenta también como "React" (gana la coincidencia más larga).
- [x] Un requisito solo es `inProfile` si hay un bullet, una `extraSkill` o un idioma del perfil que lo respalde.
- [x] Las tecnologías se leen también dentro de una `extraSkill`: "JavaScript (ES6+)" respalda JavaScript.
- [x] Un término de la oferta con palabras de relleno resuelve a su tecnología ("experience with React"); con cualquier otra palabra, no ("Java with Docker" no es Docker). La lista de relleno es cerrada (`FILLER_WORDS`).
- [x] Un término con dos requisitos ("React / Redux") necesita los dos; con uno solo no hay evidencia.
- [x] Idiomas: "Inglés B2" se cumple con `languages`, con nombres en español e inglés y nivel igual o superior. "B2 (listening C1)" es B2; un nivel que no está claro ("preparing C1") no cuenta. Un nivel en palabras ("fluent") solo lo cumple un nativo.
- [x] Términos genéricos en español e inglés (testing, backend, code review, Scrum, buenas prácticas…): cuentan si el perfil los dice. Solo testing, tests unitarios, e2e y de front, y las bases de datos relacionales se prueban también con tecnologías concretas, en una lista cerrada (`category.backedBy`). Negarlos ("no backend") o hablar de otros ("the backend team") no los respalda.
- [x] El guard acepta un término genérico o un idioma que pide la oferta solo si el matcher lo daría por respaldado con esa fuente. Copiar tal cual lo que dice la fuente siempre vale. Ante la duda (de quién es el equipo, qué se niega, a qué idioma va un nivel), no se da por respaldado: un ✗ de más se ve y se corrige; un ✓ de más acaba en el CV.
- [x] El guard rechaza bullets sin fuente, bullets colocados en otra experiencia y tecnologías inventadas.
- [x] El guard rechaza también los requisitos de la oferta que la fuente no respalda, aunque no estén en el catálogo.
- [x] Los términos fuera del catálogo se buscan como palabra completa: "Java" no se da por cumplido con "JavaScript".
- [x] Si el titular o el summary mencionan una tecnología que no está en el perfil, se usa el texto original del perfil y se informa del rechazo.
- [x] El score solo cuenta coincidencias literales y propone el arreglo de variantes.
- [x] `ClaudeLLMAdapter`: `extractPosting` y `tailorCV` con tool use o JSON schema, validado con zod.
- [x] Scaffold de la extensión (Vite + CRXJS + React): compila y declara el sidepanel.
- [x] `DomPageReader`: texto principal de la página (Readability), sin nav ni footer.
- [x] `ReactPdfRenderer`: plantilla ATS-safe (1 columna, sin tablas ni iconos, títulos estándar, fechas MM/YYYY) que devuelve PDF + texto plano.
- [x] `ChromeStorage`: perfil maestro e historial en `chrome.storage.local`.
- [x] El perfil importado se valida: indica cada campo erróneo y rechaza claves desconocidas e ids repetidos.
- [x] Ajustes: guardar o borrar la API key e importar el perfil, con los errores por campo.
- [x] Sidepanel: Analizar → Revisar → Descargar.
- [x] Analizar no genera el CV: son dos llamadas al LLM separadas.
- [x] La descarga usa siempre el texto que hay en pantalla y guarda esa versión en el historial (una entrada por análisis).
- [x] Si una edición menciona algo que el perfil no respalda, avisa pero no la borra.
- [x] Al volver de Ajustes se recalculan requisitos y score con el perfil nuevo, sin llamar al LLM.
- [x] Cerrar y volver a abrir el panel conserva el análisis y el CV con tus cambios (`chrome.storage.session`: se borra al cerrar el navegador).
- [x] Motor por CLI (por defecto): la extensión pide el JSON a Claude Code en este ordenador a través de un conector de native messaging. Es la única CLI soportada por ahora: el conector rechaza cualquier otra, porque solo en Claude Code se ha comprobado que corre aislada. Sin API key. Misma validación (zod + `guardTailoredCV`). El comando lo fija `~/.config/cv-tailor/config.json`, nunca la extensión; la CLI corre sin herramientas, MCP, hooks ni settings de usuario (sin `~/.claude/CLAUDE.md`), con el prompt por stdin y en una carpeta temporal vacía. Probado con la oferta real de ERNI.
- [x] La API de Claude sigue disponible en Ajustes, marcada como en construcción (sin probar con una oferta real).
- [ ] Opcional: exportar `.docx`.

### Prompt de `tailorCV` (requisitos)

- Entrada: posting, profile y matches (solo los `inProfile`, con sus `sourceIds`).
- Salida: `TailoredCV`. Cada bullet lleva `sourceId`.
- Reglas: reescribir usando la forma literal de la oferta, priorizar bullets que cubran must, máximo 4–5 bullets por experiencia, sin superlativos vacíos, idioma = `posting.language`.
- El summary formula la calidad como aspiración ("what I aim for"), no como afirmación.

## Fase 2: Formularios con confirmación ⏳

### Criterios de aceptación
- [x] Rellenar no necesita el LLM: sin analizar la oferta, «Leer formulario» propone con el perfil guardado y el CV lo adjuntas tú.

- [x] Lee los campos del formulario de candidatura (el `<form>` con más campos, o la página entera si no hay `<form>`, como en Ashby) con su etiqueta, tipo y si es obligatorio.
- [x] Propone nombre, apellidos, email, teléfono, LinkedIn, GitHub y ciudad desde el perfil, solo con etiquetas cortas y claras. No adivina preguntas ni desplegables.
- [x] No marca para rellenar un campo que ya tiene valor en la página.
- [x] Escribe con el setter nativo + `input`/`change` (probado con un input controlado por React y en Greenhouse real) y comprueba que el valor se queda.
- [x] Adjunta el CV con sus cambios como `CV_<Nombre>_<Empresa>.pdf`; si la página sustituye el campo, lo indica como "compruébalo".
- [x] Nunca envía el formulario (test).
- [x] Rellena `<select>` y botones de opción (sí/no) con la opción elegida, sin distinguir mayúsculas ni acentos.
- [x] Respuestas guardadas: el usuario marca "Recordar" y se proponen cuando otra oferta hace la misma pregunta. Se ven y se borran en Ajustes. En un select solo se propone si la respuesta está entre las opciones.
- [x] Desplegables propios del ATS (Greenhouse): se muestran con la respuesta guardada para que el usuario la elija en la página. Greenhouse ignora los eventos que no vienen del usuario, así que la extensión no puede elegir por él.
- [x] Casillas de una pregunta (mismo `name`, como en Lever, o mismo `fieldset`, como en Ashby): el panel muestra una casilla por opción; marca las elegidas y desmarca las demás; si alguna opción ya no existe, no toca ninguna. Una respuesta guardada solo se propone si todas sus opciones existen.
- [x] Lever: etiquetas desde `.application-label` y obligatorios marcados con ✱.
- [x] Modo debugger para los desplegables propios: solo en la versión `npm run build:debugger`, apagado por defecto en Ajustes y con la explicación del permiso. Elige con clics reales la opción exacta aprobada; si no está, cierra el menú sin elegir. Apagado, se eligen a mano. Probado en Greenhouse real.
- [x] Ashby: lee la página sin `<form>`, la pregunta desde el `<label>` del campo, los obligatorios por su clase, y los botones Sí/No como un select. Nunca pulsa un botón que pueda enviar un formulario (test). Probado en tres formularios reales.
- [x] Workable: etiquetas sin el texto de los iconos SVG, con el «*» al principio y sin «(Optional)»; ignora los campos de texto ocultos que rellena la página. Probado en un formulario real.
- [x] Teamtailor: obligatorios marcados solo para lectores de pantalla; en las casillas con menú propio pulsa la opción visible para que se vea lo marcado. Probado en un formulario real.
- [x] Aceptaciones legales (casilla suelta, o texto de aceptación, privacidad, términos, arbitraje, GDPR, tratamiento de datos…, en inglés, español o alemán, también una firma en un campo de texto): nunca se rellenan, proponen ni recuerdan; salen en «Rellénalos tú». El caso de uso las descarta aunque la UI las mande. Revisado con un agente independiente: una respuesta guardada aceptaría el acuerdo de otra empresa, y Ashby guarda cada valor al instante.
- [x] Campos sin `id` ni `name` (la ubicación de Ashby): se encuentran por su `data-field-path` y se muestran como desplegable a elegir en la página, con la ubicación del perfil.
- [x] «Redactar respuestas» (necesita la oferta analizada): una sola llamada al LLM redacta las preguntas abiertas elegibles (textarea vacío en la página, sin dato del perfil ni respuesta guardada, que no sea una aceptación legal), por los dos motores.
- [x] Cada borrador pasa el guard anti-invención (la misma regla que el CV) antes de mostrarse; si no, la fila queda vacía con el motivo. Si el perfil no da para responder, la fila lo dice.
- [x] Idioma de la pregunta (o el de la oferta si no se distingue); 3–5 frases, unas 120 palabras; nunca más largo que el maxlength del campo, y el panel avisa si tu edición lo pasa.
- [x] Los borradores empiezan sin marcar y sin Recordar; una respuesta tardía no pisa lo que editaste y se descarta si se volvió a leer el formulario o se analizó otra oferta.
- [x] Una respuesta guardada recuerda para qué empresa se escribió; si se propone en otra oferta y nombra a esa empresa, el panel avisa antes de rellenar y empieza sin marcar.
- [x] «Necesita atención (N)» con anterior/siguiente: borradores sin revisar, obligatorios vacíos, preguntas que el LLM no redactó y campos que la página no aceptó.
- [x] Tecnoempleo: la pregunta de unos botones de opción sin fieldset ni grupo ARIA es el texto de antes (sin el «N - » ni el grupo anterior); un campo de texto sin etiqueta toma el `<label>` de al lado; «(Obligatorio)» en el título de la sección marca sus preguntas como obligatorias. Test con el markup de un formulario real; falta volver a probarlo en la página.
- [ ] Formularios dentro de iframes de otro dominio (`activeTab` solo da acceso a la página principal).

Visto en ATS reales, con los envíos bloqueados:
- Greenhouse (job-boards.greenhouse.io): al adjuntar, sube el archivo a su S3 en ese momento. Sus desplegables solo se abren con eventos de usuario reales.
- Lever (jobs.lever.co): al adjuntar, envía el CV a su `parseResume`. "Current location" borra lo escrito si no se elige una sugerencia; el panel lo indica como no aceptado.
- Ashby (jobs.ashbyhq.com): sin `<form>`; la oferta se carga con un POST de solo lectura (`ApiJobPosting`). Guarda cada valor en su servidor al cambiarlo (`ApiSetFormValue`), antes de enviar. «Location» es un combobox sin `id` ni `name`: se encuentra por su contenedor.
- Workable (apply.workable.com): etiquetas con iconos SVG y «*» delante; campos ocultos city/postcode/country.
- Teamtailor: casillas ocultas detrás de un menú propio; alguna oferta repite la misma opción. Con dominio propio (p. ej. ERNI) el formulario se abre al pulsar «Apply»; antes solo hay las preferencias de cookies, que se ignoran (también al extraer la oferta). El CV se sube a su servidor en cuanto se adjunta, antes de enviar.
- Tecnoempleo (enviar.php): preguntas Sí/No como un `<b>` seguido de radios, sin fieldset; obligatorias solo por el «(Obligatorio)» del título de la sección.
La UI avisa de que algunos formularios suben el CV al adjuntarlo y de que algunos guardan cada respuesta al cambiarla.


- Adapters por ATS: Greenhouse, Lever, Ashby, Workable, Teamtailor. Filler genérico (labels + LLM) como fallback.
- `ProposeFormFill` → tabla campo → valor propuesto → el usuario edita o aprueba cada fila → `ApplyFormFill`.
- Escritura compatible con React (setter nativo + eventos `input` y `change`). CV adjunto vía `DataTransfer`.
- **Nunca** clicar submit.
- Fuera de alcance: Workday, iframes de terceros y LinkedIn Easy Apply (sus ToS lo prohíben; ahí solo se proponen los valores para copiar).

## Fase 3

- ~~Preguntas abiertas ("Why us?") redactadas con el contexto de la oferta.~~ Hecho en Fase 2 («Redactar respuestas»).
- Historial y seguimiento de candidaturas.
- Ampliar el catálogo de aliases con las ofertas reales que vayan saliendo.

## Decisiones tomadas

- La API key se guarda en `chrome.storage.local`, sin cifrar: uso personal. Para distribuir la extensión haría falta un proxy.
- Motor por defecto: una CLI local (Claude Code) mediante native messaging, para usar la suscripción sin API key. El ID de la extensión se fija con `key` en el manifest (solo la clave pública; la privada no se guardó), porque el conector solo acepta ese ID. Las dos versiones (`dist` y `dist-debugger`) comparten ID: no se pueden cargar a la vez.
- Claude Code valida `--json-schema` con draft-07: la extensión envía el schema en ese formato.
- `debugger` no puede ser permiso opcional (comprobado en Chrome 159: `chrome.permissions.request` lo rechaza). Por eso hay dos versiones: la normal (`dist`), sin ese permiso, que es la publicable, y `dist-debugger` (`npm run build:debugger`), que lo declara. Chrome avisa al instalarla y muestra "está depurando este navegador" mientras elige. El modo viene apagado y se activa en Ajustes.
- El perfil maestro se importa como JSON desde la UI y se guarda en `chrome.storage.local`. Formato: `profile.example.json`.
