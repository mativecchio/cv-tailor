# CLAUDE.md

Extensión de Chrome (MV3) que adapta el CV a una oferta y, en fase 2, rellena formularios con confirmación. Lee `SPEC.md` antes de tocar nada.

## Reglas

- **Spec-driven + TDD.** Cada criterio de `SPEC.md` se cierra con su test. Marca `[x]` al terminar.
- **Hexagonal.** `src/domain` no importa nada de Chrome, del DOM ni del SDK del LLM. Todo lo externo pasa por `src/application/ports.ts`.
- **UI con MVVM por feature** (`ui/<feature>/{View,ViewModel,model}`). Nada de refs para manipular el DOM en la UI propia; el estado manda.
- **Anti-alucinación es innegociable.** Todo CV generado pasa por `guardTailoredCV` antes de mostrarse, y toda respuesta redactada por `guardDraftedAnswers` (la misma regla, `src/domain/invention.ts`).
- **Nunca** automatizar el submit de un formulario.
- Si aparece una tecnología nueva en una oferta real, añádela a `src/domain/tech/aliases.ts` con su test en `test/normalizer.test.ts`.

## Comandos

```bash
npm test          # vitest
npm run typecheck
npm run build     # extensión en dist/ (cargar descomprimida en chrome://extensions)
npm run build:debugger  # versión con permiso debugger en dist-debugger/
npm run install-host    # conector para usar una CLI local (Claude Code…) en vez de la API
```

## Próximo paso

Fase 2 en curso: texto, CV adjunto, selects, botones de opción, botones Sí/No, casillas múltiples y respuestas guardadas funcionan en Greenhouse, Lever, Ashby, Workable y Teamtailor. Las aceptaciones legales nunca se rellenan (`src/domain/form/consent.ts`). El modo debugger (versión `npm run build:debugger`) elige en los desplegables propios. El motor por defecto es una CLI local (Claude Code) mediante el conector de `host/`; la API queda como opción sin probar. Sigue: la lista de «Antes de publicar». Las funciones de `src/adapters/form/in-page.ts` se ejecutan en la página: no pueden usar nada de fuera de su cuerpo.

Antes de publicar en GitHub:

1. Probar con 2-3 ofertas reales (hecho con ERNI y Claude Code; la API, sin probar). Cada fallo se cierra con su test.
2. ~~Añadir `LICENSE` (MIT).~~ Hecho.
3. Revisar el README.
4. Crear el repo y hacer push. El nombre y si es público o privado los decide Matias; nada de push sin su confirmación.
