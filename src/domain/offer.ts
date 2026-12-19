/**
 * What makes two URLs the same job offer: everything but the `#fragment`. The query is kept,
 * because on boards like LinkedIn `?currentJobId=` is what names the offer.
 */
export const offerId = (url: string): string => url.split('#')[0] ?? url;
