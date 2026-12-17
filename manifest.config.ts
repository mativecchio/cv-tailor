import { defineManifest } from '@crxjs/vite-plugin';
import pkg from './package.json';

export default defineManifest({
  manifest_version: 3,
  name: 'CV Tailor',
  version: pkg.version,
  description: 'Adapta tu CV a la oferta abierta, sin inventar experiencia.',
  action: { default_title: 'Abrir CV Tailor' },
  background: { service_worker: 'src/background.ts', type: 'module' },
  side_panel: { default_path: 'src/ui/sidepanel/index.html' },
  // El PDF se maqueta con WebAssembly (Yoga), que MV3 bloquea por defecto.
  content_security_policy: { extension_pages: "script-src 'self' 'wasm-unsafe-eval'; object-src 'self'" },
  // Cada adapter añade aquí los permisos que necesite, no antes.
  permissions: ['sidePanel', 'activeTab', 'scripting', 'storage'],
});
