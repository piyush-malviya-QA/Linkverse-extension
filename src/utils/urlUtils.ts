import { getDomain as tldtsGetDomain } from 'tldts';

export function getDomain(url: string): string {
  try {
    const hostname = new URL(url).hostname.toLowerCase();
    return tldtsGetDomain(hostname) ?? hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

export function matchesDomain(url: string, domains: string[]): boolean {
  const hostname = getDomain(url);
  if (!hostname) return false;
  return domains.some(d => hostname === d || hostname.endsWith('.' + d));
}
