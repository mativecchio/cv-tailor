import { spawn } from 'node:child_process';
import { chmodSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { decode, encode, extractJson, handle, invocation, type HostConfig } from '../host/cv-tailor-host';

const request = { type: 'complete' as const, system: 'Extrae la oferta.', prompt: 'Oferta: Acme busca React.', schema: { type: 'object' } };
/** CLI falsa: un script que responde lo que se le pida. */
const fakeCli = (body: string) => {
  const dir = mkdtempSync(join(tmpdir(), 'fake-cli-'));
  const file = join(dir, 'cli.mjs');
  writeFileSync(file, `#!${process.execPath}\n${body}`);
  chmodSync(file, 0o755);
  return file;
};
const custom = (command: string, extra: Partial<HostConfig> = {}): HostConfig => ({ tool: 'custom', command, args: [], promptVia: 'stdin', ...extra });

describe('Conector de la CLI: protocolo de Chrome', () => {
  it('cada mensaje va con su longitud en 4 bytes delante', () => {
    const frame = encode({ ok: true, json: { a: 'ñ' } });
    expect(frame.readUInt32LE(0)).toBe(frame.length - 4);
    expect(decode(frame)).toEqual({ ok: true, json: { a: 'ñ' } });
  });
});

describe('Conector de la CLI: comandos', () => {
  it('Claude Code: sin herramientas ni hooks, con el schema y el prompt por stdin', () => {
    const { args, stdin } = invocation({ tool: 'claude', command: '/bin/claude' }, request);
    expect(args.slice(0, 3)).toEqual(['-p', '--output-format', 'json']);
    expect(args).toEqual(expect.arrayContaining(['--json-schema', JSON.stringify(request.schema), '--system-prompt', request.system]));
    expect(args[args.indexOf('--tools') + 1]).toBe('');
    expect(args).toContain('--no-session-persistence');
    expect(args.join(' ')).toContain('disableAllHooks');
    expect(args.join(' ')).not.toMatch(/dangerously|bypassPermissions|--bare/);
    expect(stdin).toBe(request.prompt);
  });

  it('otras CLI reciben instrucciones, prompt y schema juntos', () => {
    for (const tool of ['copilot', 'gemini', 'codex'] as const) {
      const { args, stdin } = invocation({ tool, command: tool }, request);
      const text = stdin ?? args.at(-1)!;
      expect(text).toContain(request.system);
      expect(text).toContain(request.prompt);
      expect(text).toContain('"type":"object"');
    }
  });

  it('saca el JSON aunque venga entre texto o en un bloque de código', () => {
    expect(extractJson('Aquí está:\n```json\n{"a": [1, 2]}\n```\nListo')).toEqual({ a: [1, 2] });
    expect(() => extractJson('sin json')).toThrow();
  });
});

describe('Conector de la CLI: ejecución', () => {
  it('devuelve el JSON que responde la CLI', async () => {
    const cli = fakeCli(`let s='';process.stdin.on('data',d=>s+=d).on('end',()=>console.log('\`\`\`json\\n'+JSON.stringify({echo:s})+'\\n\`\`\`'));`);
    const reply = await handle(request, custom(cli));
    expect(reply).toEqual({ ok: true, json: { echo: expect.stringContaining('Acme busca React') } });
  });

  it('Claude Code: usa structured_output y respeta is_error', async () => {
    const ok = fakeCli(`console.log(JSON.stringify({type:'result',is_error:false,result:'x',structured_output:{a:1}}))`);
    expect(await handle(request, { tool: 'claude', command: ok })).toEqual({ ok: true, json: { a: 1 } });
    // Claude Code sale con código 1 cuando no hay sesión: el motivo va en `result`
    const err = fakeCli(`console.log(JSON.stringify({type:'result',is_error:true,usage:{x:1},result:'Not logged in · Please run /login'}));process.exit(1)`);
    expect(await handle(request, { tool: 'claude', command: err })).toEqual({ ok: false, error: { kind: 'failed', message: 'Not logged in · Please run /login' } });
  });

  it('si la CLI no existe lo dice como not-found', async () => {
    expect(await handle(request, custom('/no/existe/claude'))).toMatchObject({ ok: false, error: { kind: 'not-found' } });
  });

  it('si la CLI falla devuelve el final de su salida de error', async () => {
    const cli = fakeCli(`console.error('boom: sin sesión');process.exit(2)`);
    expect(await handle(request, custom(cli))).toEqual({ ok: false, error: { kind: 'failed', message: expect.stringContaining('boom: sin sesión') } });
  });

  it('corta una CLI que tarda demasiado', async () => {
    const cli = fakeCli(`setTimeout(()=>{}, 10000)`);
    expect(await handle(request, custom(cli, { timeoutMs: 300 }))).toMatchObject({ ok: false, error: { kind: 'timeout' } });
  });

  it('rechaza mensajes que no son una petición válida', async () => {
    expect(await handle({ type: 'run', command: 'rm -rf /' }, custom('/bin/echo'))).toMatchObject({ ok: false, error: { kind: 'failed' } });
  });

  it('como proceso: lee el mensaje de Chrome, responde y termina aunque Chrome no cierre stdin', async () => {
    const cli = fakeCli(`console.log('{"hola":"mundo"}')`);
    const dir = mkdtempSync(join(tmpdir(), 'host-'));
    const config = join(dir, 'config.json');
    writeFileSync(config, JSON.stringify(custom(cli, { promptVia: 'arg' })));
    const child = spawn(process.execPath, ['--experimental-strip-types', '--no-warnings', 'host/cv-tailor-host.ts'], {
      env: { ...process.env, CV_TAILOR_CONFIG: config },
    });
    const chunks: Buffer[] = [];
    child.stdout.on('data', (c: Buffer) => chunks.push(c));
    child.stdin.write(encode(request)); // Chrome no cierra stdin
    await new Promise((resolve) => child.on('close', resolve));
    expect(decode(Buffer.concat(chunks))).toEqual({ ok: true, json: { hola: 'mundo' } });
  });
});
