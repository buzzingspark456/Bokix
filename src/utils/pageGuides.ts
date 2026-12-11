// "Se hur" i sidhuvudet (shared/ListPageHeader.tsx): vilka av filmerna på
// /guider (content/marketing/guides.js) som hör till vilken sida i appen.
// Ny film = rad i guides.js och, om den hör till en sida, här.
import { GUIDE_GROUPS } from '../content/marketing/guides';

type Guide = (typeof GUIDE_GROUPS)[number]['guides'][number];

const PAGE_GUIDES: Record<string, string[] | undefined> = {
  contacts: ['lagg-upp-kund'],
  invoices: ['skapa-faktura', 'skicka-faktura', 'registrera-betalning'],
  quotes: ['skapa-offert'],
  articles: ['ny-artikel'],
  expenses: ['ladda-upp-kvitto'],
  verifications: ['ny-verifikation'],
  payroll: ['ny-anstalld'],
  projects: ['nytt-projekt'],
  taxes: ['momsdeklaration'],
  reports: ['rapporter'],
};

const ALL_GUIDES: Guide[] = GUIDE_GROUPS.flatMap(g => g.guides);

/** Filmerna för en sida ({ slug, title, lead }), tom lista om ingen finns. */
export function guidesForPage(tabId: string): Guide[] {
  return (PAGE_GUIDES[tabId] || []).map(slug => ALL_GUIDES.find(g => g.slug === slug)).filter((g): g is Guide => Boolean(g));
}
