// @vitest-environment jsdom
import { BrowserDownloader } from '../src/adapters/download/browser-downloader';

it('BrowserDownloader descarga el blob con su nombre y no deja rastro en la página', () => {
  URL.createObjectURL = vi.fn(() => 'blob:x');
  URL.revokeObjectURL = vi.fn();
  vi.useFakeTimers();
  let clicked: { href: string; download: string } | undefined;
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    clicked = { href: this.href, download: this.download };
  });
  new BrowserDownloader().save(new Blob(['x']), 'CV.pdf');
  expect(clicked).toEqual({ href: 'blob:x', download: 'CV.pdf' });
  expect(document.querySelector('a')).toBeNull();
  vi.runAllTimers();
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:x');
  click.mockRestore();
  vi.useRealTimers();
});
