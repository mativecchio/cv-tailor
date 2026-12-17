# CLAUDE.md

Extensión de Chrome (MV3) que adapta el CV a una oferta y, en fase 2, rellena formularios con confirmación. Lee `SPEC.md` antes de tocar nada.

## Reglas

- **Spec-driven + TDD.** Cada criterio de `SPEC.md` se cierra con su test. Marca `[x]` al terminar.
- **Hexagonal.** `src/domain` no importa nada de Chrome, del DOM ni del SDK del LLM. Todo lo externo pasa por `src/application/ports.ts`.
- **UI con MVVM por feature** (`ui/<feature>/{View,ViewModel,model}`). Nada de refs para manipular el DOM en la UI propia; el estado manda.
- **Anti-alucinación es innegociable.** Todo CV generado pasa por `guardTailoredCV` antes de mostrarse.
- **Nunca** automatizar el submit de un formulario.
- Si aparece una tecnología nueva en una oferta real, añádela a `src/domain/tech/aliases.ts` con su test en `test/normalizer.test.ts`.

## Comandos

```bash
npm test          # vitest
npm run typecheck
npm run build     # extensión en dist/ (cargar descomprimida en chrome://extensions)
```

## Próximo paso

Fase 1 completa salvo el `.docx` opcional. Falta probarla con la API real y ofertas reales; después, fase 2 (formularios con confirmación).
