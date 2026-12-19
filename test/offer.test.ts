import { offerId } from '../src/domain/offer';

describe('offerId', () => {
  it('ignores the #fragment', () => {
    expect(offerId('https://jobs.example.com/1#apply')).toBe('https://jobs.example.com/1');
  });

  it('keeps the query: on some boards it names the offer', () => {
    expect(offerId('https://www.linkedin.com/jobs/search?currentJobId=1')).not.toBe(
      offerId('https://www.linkedin.com/jobs/search?currentJobId=2'),
    );
  });

  it('leaves a URL without fragment unchanged', () => {
    expect(offerId('https://jobs.example.com/1?x=2')).toBe('https://jobs.example.com/1?x=2');
  });
});
