import { defineManifest } from '@crxjs/vite-plugin';
import extensionKey from './host/extension-key.json';
import pkg from './package.json';

/**
 * `withDebugger`: versión aparte (`npm run build:debugger`) con el permiso `debugger`, para elegir
 * en desplegables que solo aceptan clics reales. No puede ser permiso opcional (Chrome lo rechaza).
 */
export const manifestFor = (withDebugger: boolean) => defineManifest({
  manifest_version: 3,
  name: withDebugger ? 'CV Tailor (modo debugger)' : 'CV Tailor',
  version: pkg.version,
  // Fija el ID de la extensión: el conector de la CLI solo acepta este ID (ver scripts/install-host.mjs).
  key: extensionKey.key,
  description: 'Adapta tu CV a la oferta abierta, sin inventar experiencia.',
  action: { default_title: 'Abrir CV Tailor' },
  background: { service_worker: 'src/background.ts', type: 'module' },
  side_panel: { default_path: 'src/ui/sidepanel/index.html' },
  // El PDF se maqueta con WebAssembly (Yoga), que MV3 bloquea por defecto.
  content_security_policy: { extension_pages: "script-src 'self' 'wasm-unsafe-eval'; object-src 'self'" },
  // Cada adapter añade aquí los permisos que necesite, no antes.
  // nativeMessaging: hablar con el conector de la CLI (npm run install-host).
  permissions: ['sidePanel', 'activeTab', 'scripting', 'storage', 'nativeMessaging', ...(withDebugger ? (['debugger'] as const) : [])],
});
