'use client';

import React, { useId, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, Search } from 'lucide-react';
import { useDebouncedValue } from '@/lib/hooks';

export interface DataColumn<T> {
  key: string;
  label: string;
  sortable?: boolean;
  sortType?: 'text' | 'number';
  getSortValue?: (row: T) => string | number;
  align?: 'left' | 'right';
  render: (row: T) => React.ReactNode;
}

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

export function DataTable<T>({
  caption,
  rows,
  columns,
  getRowId,
  searchPlaceholder = 'Search...',
  getSearchText,
  selectable = false,
  selectedIds,
  onSelectionChange,
  bulkBar,
  emptyContent,
  pageSize = 15,
}: {
  caption: string;
  rows: T[];
  columns: DataColumn<T>[];
  getRowId: (row: T) => string;
  searchPlaceholder?: string;
  getSearchText?: (row: T) => string;
  selectable?: boolean;
  selectedIds?: Set<string>;
  onSelectionChange?: (next: Set<string>) => void;
  bulkBar?: React.ReactNode;
  emptyContent?: React.ReactNode;
  pageSize?: number;
}) {
  const captionId = useId();
  const [query, setQuery] = useState('');
  const debouncedQuery = useDebouncedValue(query, 250);
  const [sortCol, setSortCol] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<'ascending' | 'descending'>('ascending');
  const [page, setPage] = useState(1);
  const [statusMessage, setStatusMessage] = useState('');

  const filtered = useMemo(() => {
    const q = debouncedQuery.trim().toLowerCase();
    if (!q || !getSearchText) return rows;
    return rows.filter((r) => getSearchText(r).toLowerCase().includes(q));
  }, [rows, debouncedQuery, getSearchText]);

  const sorted = useMemo(() => {
    if (!sortCol) return filtered;
    const col = columns.find((c) => c.key === sortCol);
    if (!col || !col.getSortValue) return filtered;
    const factor = sortDir === 'ascending' ? 1 : -1;
    return [...filtered].sort((a, b) => {
      const va = col.getSortValue!(a);
      const vb = col.getSortValue!(b);
      if (col.sortType === 'number') {
        return factor * (Number(va) - Number(vb));
      }
      return factor * collator.compare(String(va), String(vb));
    });
  }, [filtered, sortCol, sortDir, columns]);

  const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageRows = sorted.slice((safePage - 1) * pageSize, safePage * pageSize);

  function toggleSort(col: DataColumn<T>) {
    if (!col.sortable) return;
    const nextDir =
      sortCol === col.key && sortDir === 'ascending' ? 'descending' : 'ascending';
    setSortCol(col.key);
    setSortDir(nextDir);
    setStatusMessage(`Sorted by ${col.label}, ${nextDir}, ${sorted.length} rows`);
  }

  const allPageSelected =
    selectable &&
    pageRows.length > 0 &&
    pageRows.every((r) => selectedIds?.has(getRowId(r)));

  function toggleAllPage() {
    if (!onSelectionChange || !selectedIds) return;
    const next = new Set(selectedIds);
    if (allPageSelected) {
      pageRows.forEach((r) => next.delete(getRowId(r)));
    } else {
      pageRows.forEach((r) => next.add(getRowId(r)));
    }
    onSelectionChange(next);
  }

  function toggleOne(id: string) {
    if (!onSelectionChange || !selectedIds) return;
    const next = new Set(selectedIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    onSelectionChange(next);
  }

  return (
    <div className="space-y-3">
      <div role="status" className="visually-hidden">
        {statusMessage}
      </div>

      {/* Top Search & Info Toolbar */}
      {(getSearchText || bulkBar) && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          {getSearchText && (
            <search className="relative w-full sm:w-72">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <input
                type="search"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(1);
                }}
                placeholder={searchPlaceholder}
                aria-label={searchPlaceholder}
                className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-900/80 pl-9 pr-3 text-xs backdrop-blur focus:border-blue-600 focus:outline-none"
              />
            </search>
          )}
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums">
            Showing {pageRows.length} of {sorted.length}
          </span>
        </div>
      )}

      {/* Bulk Action Bar */}
      {selectable && selectedIds && selectedIds.size > 0 && bulkBar}

      {/* Table Region */}
      {sorted.length === 0 ? (
        emptyContent || (
          <div className="glass-card rounded-2xl p-8 text-center text-xs text-slate-500">
            No matching records found.
          </div>
        )
      ) : (
        <div
          tabIndex={0}
          role="region"
          aria-labelledby={captionId}
          className="glass-card rounded-2xl overflow-x-auto max-h-[68vh]"
        >
          <table className="w-full min-w-[640px] text-left text-xs border-separate border-spacing-0">
            <caption id={captionId} className="visually-hidden">
              {caption}
            </caption>
            <thead className="sticky top-0 z-10 bg-slate-50/95 dark:bg-slate-900/95 backdrop-blur">
              <tr>
                {selectable && (
                  <th scope="col" className="w-10 border-b border-slate-200 dark:border-slate-800 p-3">
                    <input
                      type="checkbox"
                      aria-label="Select all rows on this page"
                      checked={allPageSelected}
                      onChange={toggleAllPage}
                      className="h-4 w-4 rounded"
                    />
                  </th>
                )}
                {columns.map((col) => {
                  const isSorted = sortCol === col.key;
                  return (
                    <th
                      key={col.key}
                      scope="col"
                      aria-sort={isSorted ? sortDir : undefined}
                      className={`border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 font-semibold ${
                        col.sortable ? 'p-0' : 'p-3.5'
                      } ${col.align === 'right' ? 'text-right' : 'text-left'}`}
                    >
                      {col.sortable ? (
                        <button
                          type="button"
                          onClick={() => toggleSort(col)}
                          className={`w-full min-h-[42px] px-3.5 py-2.5 inline-flex items-center gap-1.5 hover:bg-slate-100/70 dark:hover:bg-slate-800/70 focus-visible:outline-2 focus-visible:outline-blue-600 ${
                            col.align === 'right' ? 'justify-end' : 'justify-start'
                          }`}
                        >
                          <span>{col.label}</span>
                          {isSorted ? (
                            sortDir === 'ascending' ? (
                              <ArrowUp className="h-3.5 w-3.5 text-blue-600" aria-hidden="true" />
                            ) : (
                              <ArrowDown className="h-3.5 w-3.5 text-blue-600" aria-hidden="true" />
                            )
                          ) : (
                            <ArrowUpDown className="h-3 w-3 opacity-40" aria-hidden="true" />
                          )}
                        </button>
                      ) : (
                        col.label
                      )}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {pageRows.map((row) => {
                const id = getRowId(row);
                const checked = selectedIds?.has(id) ?? false;
                return (
                  <tr
                    key={id}
                    className={`transition-colors ${
                      checked
                        ? 'bg-blue-50/70 dark:bg-blue-950/35'
                        : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    {selectable && (
                      <td className="p-3">
                        <input
                          type="checkbox"
                          aria-label={`Select row ${id}`}
                          checked={checked}
                          onChange={() => toggleOne(id)}
                          className="h-4 w-4 rounded"
                        />
                      </td>
                    )}
                    {columns.map((col) => (
                      <td
                        key={col.key}
                        className={`p-3.5 ${col.align === 'right' ? 'text-right' : 'text-left'}`}
                      >
                        {col.render(row)}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-end gap-2 text-xs">
          <button
            type="button"
            disabled={safePage <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 font-semibold disabled:opacity-40"
          >
            Prev
          </button>
          <span className="tabular-nums font-medium text-slate-600 dark:text-slate-300">
            Page {safePage} / {totalPages}
          </span>
          <button
            type="button"
            disabled={safePage >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 font-semibold disabled:opacity-40"
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}
