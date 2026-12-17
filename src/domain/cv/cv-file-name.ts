const part = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .normalize('NFC')
    .replace(/[^\p{L}\p{N}]+/gu, '_')
    .replace(/^_|_$/g, '');

/** CV_<Nombre>_<Empresa>.pdf, sin acentos ni signos que den problemas al subirlo. */
export const cvFileName = (name: string, company: string) =>
  `${['CV', part(name), part(company)].filter(Boolean).join('_')}.pdf`;
