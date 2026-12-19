#!/usr/bin/env node
/*
 * Instala el conector que deja a la extensión usar una CLI de este ordenador (Claude Code…).
 *
 *   npm run install-host                    # Claude Code
 *   npm run install-host -- --tool copilot  # copilot | gemini | codex (sin probar)
 *   npm run install-host -- --uninstall
 *
 * Escribe ~/.config/cv-tailor/ (conector y config.json) y el manifiesto de native messaging de Chrome.
 * El comando que se ejecuta lo decide config.json: la extensión no puede cambiarlo.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, platform } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const HOST_NAME = 'com.cv_tailor.cli';
const TOOLS = ['claude', 'copilot', 'gemini', 'codex'];
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dir = join(homedir(), '.config', 'cv-tailor');
const hostFile = join(dir, 'host.mjs');
const runner = join(dir, 'run-host.sh');
const configFile = join(dir, 'config.json');

const chromeHostsDir = {
  darwin: join(homedir(), 'Library', 'Application Support', 'Google', 'Chrome', 'NativeMessagingHosts'),
  linux: join(homedir(), '.config', 'google-chrome', 'NativeMessagingHosts'),
}[platform()];
if (!chromeHostsDir) {
  console.error('Solo macOS y Linux por ahora.');
  process.exit(1);
}
const chromeManifest = join(chromeHostsDir, `${HOST_NAME}.json`);

/** ID de Chrome a partir de la clave pública del manifest: sha256 → 32 letras a-p. */
function extensionId() {
  const { key } = JSON.parse(readFileSync(join(root, 'host', 'extension-key.json'), 'utf8'));
  const hex = createHash('sha256').update(Buffer.from(key, 'base64')).digest('hex').slice(0, 32);
  return [...hex].map((c) => String.fromCharCode(97 + parseInt(c, 16))).join('');
}

const args = process.argv.slice(2);
if (args.includes('--uninstall')) {
  rmSync(chromeManifest, { force: true });
  rmSync(dir, { recursive: true, force: true });
  console.log('Conector desinstalado.');
  process.exit(0);
}

const toolArg = args[args.indexOf('--tool') + 1];
const tool = args.includes('--tool') ? toolArg : undefined;
if (tool !== undefined && !TOOLS.includes(tool)) {
  console.error(`--tool debe ser uno de: ${TOOLS.join(', ')}`);
  process.exit(1);
}

mkdirSync(dir, { recursive: true });
mkdirSync(chromeHostsDir, { recursive: true });

await build({
  entryPoints: [join(root, 'host', 'cv-tailor-host.ts')],
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node18',
  outfile: hostFile,
  logLevel: 'warning',
});

// Chrome arranca el conector casi sin PATH: se fija el de ahora (las CLI de Node necesitan `node`).
writeFileSync(runner, `#!/bin/sh\nexport PATH=${JSON.stringify(process.env.PATH ?? '')}\nexec ${JSON.stringify(process.execPath)} ${JSON.stringify(hostFile)}\n`);
chmodSync(runner, 0o755);

const which = (name) => {
  try {
    return execFileSync('/bin/sh', ['-c', `command -v ${name}`], { encoding: 'utf8' }).trim() || null;
  } catch {
    return null;
  }
};

// Se conserva la configuración existente salvo que se pida otra herramienta.
let config = existsSync(configFile) ? JSON.parse(readFileSync(configFile, 'utf8')) : null;
if (!config || tool) {
  const chosen = tool ?? 'claude';
  config = { tool: chosen, command: which(chosen) ?? chosen };
  writeFileSync(configFile, `${JSON.stringify(config, null, 2)}\n`);
}

const id = extensionId();
writeFileSync(
  chromeManifest,
  `${JSON.stringify(
    {
      name: HOST_NAME,
      description: 'CV Tailor: usa una CLI de este ordenador para adaptar el CV',
      path: runner,
      type: 'stdio',
      allowed_origins: [`chrome-extension://${id}/`],
    },
    null,
    2,
  )}\n`,
);

console.log(`Conector instalado para la extensión ${id}.`);
console.log(`  CLI: ${config.tool} → ${config.command}${existsSync(config.command) ? '' : '  (¡no encontrada! revisa config.json)'}`);
console.log(`  Configuración: ${configFile}`);
console.log('Recarga la extensión en chrome://extensions y elige «CLI en este ordenador» en Ajustes.');
