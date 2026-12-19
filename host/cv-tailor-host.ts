/*
 * Conector entre la extensión y una CLI de este ordenador (native messaging de Chrome).
 *
 * Chrome lo arranca con cada petición: lee un mensaje por stdin, ejecuta la CLI configurada en
 * ~/.config/cv-tailor/config.json y responde por stdout. La extensión solo manda instrucciones,
 * texto y schema: el comando lo decide este archivo de configuración, nunca la extensión.
 *
 * Sin dependencias y solo con sintaxis que Node puede ejecutar quitando los tipos.
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';

export type Tool = 'claude' | 'copilot' | 'gemini' | 'codex' | 'custom';

export interface HostConfig {
  tool: Tool;
  /** Ruta absoluta de la CLI: Chrome arranca el conector casi sin PATH. */
  command: string;
  /** Solo `custom`: argumentos antes del prompt. */
  args?: string[];
  /** Solo `custom`: el prompt va por stdin o como último argumento. */
  promptVia?: 'stdin' | 'arg';
  timeoutMs?: number;
}

export interface CompleteRequest {
  type: 'complete';
  system: string;
  prompt: string;
  schema: Record<string, unknown>;
}

export type Reply =
  | { ok: true; json: unknown }
  | { ok: false; error: { kind: 'not-found' | 'timeout' | 'failed'; message: string } };

const DEFAULT_TIMEOUT_MS = 5 * 60 * 1000;
/** Chrome no acepta respuestas de más de 1 MB del conector; las peticiones tampoco deberían acercarse. */
const MAX_REQUEST_BYTES = 1024 * 1024;

export function encode(message: unknown): Buffer {
  const body = Buffer.from(JSON.stringify(message), 'utf8');
  const header = Buffer.alloc(4);
  header.writeUInt32LE(body.length, 0);
  return Buffer.concat([header, body]);
}

export function decode(frame: Buffer): unknown {
  const length = frame.readUInt32LE(0);
  return JSON.parse(frame.subarray(4, 4 + length).toString('utf8'));
}

/** Para CLI sin structured output: todo en un texto y la respuesta solo en JSON. */
const combined = ({ system, prompt, schema }: CompleteRequest) =>
  `${system}\n\n${prompt}\n\nResponde SOLO con un objeto JSON que cumpla este JSON Schema, sin texto alrededor:\n${JSON.stringify(schema)}`;

/** Cómo se llama a cada CLI. Solo `claude` está probada; las demás siguen su documentación. */
export function invocation(config: HostConfig, request: CompleteRequest): { args: string[]; stdin: string | null } {
  switch (config.tool) {
    case 'claude':
      return {
        args: [
          '-p',
          '--output-format',
          'json',
          '--json-schema',
          JSON.stringify(request.schema),
          '--system-prompt',
          request.system,
          // Sin herramientas, MCP, hooks ni sesiones guardadas: solo responder.
          '--tools',
          '',
          '--strict-mcp-config',
          '--no-session-persistence',
          '--settings',
          JSON.stringify({ disableAllHooks: true }),
        ],
        stdin: request.prompt,
      };
    case 'copilot':
      return { args: ['-p', combined(request)], stdin: null };
    case 'gemini':
      return { args: ['-p', combined(request)], stdin: null };
    case 'codex':
      return { args: ['exec', '--skip-git-repo-check', combined(request)], stdin: null };
    case 'custom':
      return config.promptVia === 'arg'
        ? { args: [...(config.args ?? []), combined(request)], stdin: null }
        : { args: config.args ?? [], stdin: combined(request) };
  }
}

/** Primer objeto JSON del texto, aunque venga en un bloque ```json o con texto alrededor. */
export function extractJson(text: string): unknown {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/.exec(text)?.[1] ?? text;
  const start = fenced.indexOf('{');
  const end = fenced.lastIndexOf('}');
  if (start === -1 || end < start) throw new Error('La respuesta no contiene JSON');
  return JSON.parse(fenced.slice(start, end + 1));
}

function parseOutput(tool: Tool, stdout: string): Reply {
  if (tool !== 'claude') return { ok: true, json: extractJson(stdout) };
  const result = JSON.parse(stdout) as { is_error?: boolean; result?: string; structured_output?: unknown };
  if (result.is_error) return { ok: false, error: { kind: 'failed', message: result.result ?? 'Claude Code devolvió un error' } };
  return { ok: true, json: result.structured_output ?? extractJson(result.result ?? '') };
}

const isRequest = (m: unknown): m is CompleteRequest => {
  const r = m as Partial<CompleteRequest> | null;
  return (
    typeof r === 'object' &&
    r !== null &&
    r.type === 'complete' &&
    typeof r.system === 'string' &&
    typeof r.prompt === 'string' &&
    typeof r.schema === 'object' &&
    r.schema !== null &&
    JSON.stringify(r).length <= MAX_REQUEST_BYTES
  );
};

const tail = (text: string) => text.trim().slice(-400) || 'sin detalles';

export async function handle(message: unknown, config: HostConfig): Promise<Reply> {
  if (!isRequest(message)) return { ok: false, error: { kind: 'failed', message: 'Petición no válida' } };
  const { args, stdin } = invocation(config, message);
  // Carpeta vacía y temporal: la CLI no ve los archivos de ningún proyecto.
  const cwd = mkdtempSync(join(tmpdir(), 'cv-tailor-'));
  try {
    return await new Promise<Reply>((resolve) => {
      const child = spawn(config.command, args, { cwd, stdio: ['pipe', 'pipe', 'pipe'] });
      let stdout = '';
      let stderr = '';
      const timer = setTimeout(() => {
        child.kill('SIGTERM');
        resolve({ ok: false, error: { kind: 'timeout', message: `La CLI tardó más de ${Math.round((config.timeoutMs ?? DEFAULT_TIMEOUT_MS) / 1000)} s` } });
      }, config.timeoutMs ?? DEFAULT_TIMEOUT_MS);
      child.stdout.on('data', (c: Buffer) => (stdout += c.toString('utf8')));
      child.stderr.on('data', (c: Buffer) => (stderr += c.toString('utf8')));
      child.on('error', (e: NodeJS.ErrnoException) => {
        clearTimeout(timer);
        resolve(
          e.code === 'ENOENT'
            ? { ok: false, error: { kind: 'not-found', message: `No encuentro «${config.command}»` } }
            : { ok: false, error: { kind: 'failed', message: e.message } },
        );
      });
      child.on('close', (code) => {
        clearTimeout(timer);
        // Claude Code explica sus errores en el JSON, aunque salga con código ≠ 0
        try {
          const reply = parseOutput(config.tool, stdout);
          if (code === 0 || !reply.ok) return resolve(reply);
        } catch {
          if (code === 0) return resolve({ ok: false, error: { kind: 'failed', message: `Respuesta sin JSON: ${tail(stdout)}` } });
        }
        resolve({ ok: false, error: { kind: 'failed', message: tail(stderr || stdout) } });
      });
      child.stdin.on('error', () => {}); // la CLI puede cerrar stdin sin leerlo
      child.stdin.end(stdin ?? '');
    });
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}

export const CONFIG_PATH = join(homedir(), '.config', 'cv-tailor', 'config.json');

/** Un solo mensaje: Chrome no cierra stdin al enviarlo, así que no se espera al final. */
function readFrame(): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    let buffered = Buffer.alloc(0);
    const onData = (chunk: Buffer) => {
      buffered = Buffer.concat([buffered, chunk]);
      if (buffered.length >= 4 && buffered.length >= 4 + buffered.readUInt32LE(0)) {
        process.stdin.off('data', onData);
        process.stdin.pause();
        resolve(buffered);
      }
    };
    process.stdin.on('data', onData);
    process.stdin.on('end', () => reject(new Error('Mensaje incompleto')));
  });
}

async function main() {
  let reply: Reply;
  try {
    const config = JSON.parse(readFileSync(process.env.CV_TAILOR_CONFIG ?? CONFIG_PATH, 'utf8')) as HostConfig;
    reply = await handle(decode(await readFrame()), config);
  } catch (e) {
    reply = { ok: false, error: { kind: 'failed', message: e instanceof Error ? e.message : String(e) } };
  }
  // Sale al terminar de escribir: Chrome mantiene stdin abierto y el proceso no acabaría solo.
  process.stdout.write(encode(reply), () => process.exit(0));
}

// Ejecutado por Chrome (no importado por los tests)
if (process.argv[1] && /cv-tailor-host\.(ts|mjs)$|host\.mjs$/.test(process.argv[1])) void main();
