import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight } from '../icons';
import { useTranslation } from '../../i18n';

// Listans sidfot (2026-12-05): rader per sida till vänster, bläddring och
// "Sida 1 av 3" i mitten, totalt till höger. Samma i alla listor.

export const FOOTER_SIZES = [25, 50, 100, 0]; // 0 = alla

/** Delar upp rows i sidor. pageSize 0 = alla, undefined = ingen sidindelning. */
export function usePaged<T>(rows: T[], pageSize: number | undefined) {
  const [page, setPage] = useState(0);
  const size = pageSize || 0;
  const total = rows.length;
  const pages = size ? Math.max(1, Math.ceil(total / size)) : 1;
  // Nytt filter eller annan sidstorlek: tillbaka till första sidan.
  useEffect(() => { setPage(0); }, [size, total]);
  const current = Math.min(page, pages - 1);
  const pageRows = pageSize === undefined || !size ? rows : rows.slice(current * size, current * size + size);
  return { pageRows, page: current, setPage, pages };
}

interface ListFooterProps {
  total: number;
  page: number;
  pages: number;
  pageSize?: number;
  onPage: (page: number) => void;
  onPageSize?: (size: number) => void;
  sizes?: number[];
  className?: string;
}

export default function ListFooter({ total, page, pages, pageSize, onPage, onPageSize, sizes = FOOTER_SIZES, className = '' }: ListFooterProps) {
  const { t } = useTranslation();
  // Bara när listan är längre än en sida med minsta storleken (25). I
  // demon (lokalt) syns den alltid, så att den går att titta på.
  const smallest = Math.min(...sizes.filter(Boolean));
  if (!total || (total <= smallest && !import.meta.env.DEV)) return null;
  const size = pageSize || 0;
  const from = size ? page * size + 1 : 1;
  const to = size ? Math.min(total, (page + 1) * size) : total;
  return (
    <div className={`list-foot ${className}`}>
      <div className="list-foot-sizes">
        {onPageSize && (<>
          <span className="list-foot-label">{t('listFoot.rows')}</span>
          <div className="list-foot-seg" role="group" aria-label={t('listFoot.rows')}>
            {sizes.map(n => (
              <button key={n} type="button" className={size === n ? 'on' : ''} aria-pressed={size === n} onClick={() => onPageSize(n)}>
                {n || t('listFoot.all')}
              </button>
            ))}
          </div>
        </>)}
      </div>
      <div className="list-foot-pager">
        <button type="button" disabled={page === 0} onClick={() => onPage(page - 1)} aria-label={t('listFoot.prev')}><ChevronLeft size={16} /></button>
        <span className="list-foot-pos"><b>{from}–{to}</b> {t('listFoot.of', { n: total })}</span>
        <button type="button" disabled={page >= pages - 1} onClick={() => onPage(page + 1)} aria-label={t('listFoot.next')}><ChevronRight size={16} /></button>
      </div>
      <div className="list-foot-total">{pages > 1 ? t('listFoot.pageOf', { p: page + 1, n: pages }) : null}</div>
    </div>
  );
}
