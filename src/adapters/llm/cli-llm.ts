import { z } from 'zod';
import { LLMError } from '../../application/ports';
import { StructuredLLM, type StructuredRequest } from './structured-llm';

/** Nombre del conector instalado con `npm run install-host` (native messaging de Chrome). */
export const CLI_HOST = 'com.cv_tailor.cli';

/** Lo que se envía al conector. Él decide qué CLI ejecuta: la extensión no puede elegir el comando. */
export interface CliRequest {
  type: 'complete';
  system: string;
  prompt: string;
  /** JSON Schema de la respuesta. */
  schema: unknown;
}

const replySchema = z.union([
  z.object({ ok: z.literal(true), json: z.unknown() }),
  z.object({ ok: z.literal(false), error: z.object({ kind: z.string(), message: z.string() }) }),
]);

const sendToHost = (message: CliRequest): Promise<unknown> => chrome.runtime.sendNativeMessage(CLI_HOST, message);

/**
 * LLMPort que usa una CLI de este ordenador (Claude Code, Copilot CLI…) a través del conector.
 * Gasta del plan de esa herramienta, no de una API key. La respuesta se valida igual que la de la API.
 */
export class CliLLM extends StructuredLLM {
  constructor(private readonly send: (message: CliRequest) => Promise<unknown> = sendToHost) {
    super();
  }

  protected async ask<S extends z.ZodType>({ system, prompt, schema }: StructuredRequest<S>): Promise<z.infer<S>> {
    const raw = await this.send({ type: 'complete', system, prompt, schema: z.toJSONSchema(schema, { target: 'draft-7' }) }).catch((cause: unknown) => {
      // Chrome: "Specified native messaging host not found." o "Access … is forbidden."
      throw new LLMError('cli-missing', 'No encuentro el conector de la CLI', { cause });
    });
    const reply = replySchema.safeParse(raw);
    if (!reply.success) throw new LLMError('cli-failed', 'El conector respondió algo inesperado');
    if (!reply.data.ok) {
      const { kind, message } = reply.data.error;
      throw new LLMError(kind === 'not-found' ? 'cli-missing' : 'cli-failed', message);
    }
    const parsed = schema.safeParse(reply.data.json);
    if (!parsed.success) throw new LLMError('invalid-output', 'La respuesta de la CLI no cumple el schema', { cause: parsed.error });
    return parsed.data;
  }
}
