'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  BookOpen,
  Search,
  Trash2,
  RefreshCw,
  UploadCloud,
  CheckCircle2,
  X,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { getAdminWordsAction, deleteAdminWordAction } from '@/lib/actions/admin';

const POS_OPTIONS = [
  { value: '', label: 'Всички части на речта' },
  { value: 'noun', label: 'Съществителни (noun)' },
  { value: 'verb', label: 'Глаголи (verb)' },
  { value: 'adjective', label: 'Прилагателни (adjective)' },
  { value: 'adverb', label: 'Наречия (adverb)' },
  { value: 'phrase', label: 'Фрази (phrase)' },
  { value: 'other', label: 'Други (other)' },
];

const DIFFICULTY_OPTIONS = [
  { value: '', label: 'Всички нива' },
  { value: 'beginner', label: 'Beginner' },
  { value: 'intermediate', label: 'Intermediate' },
  { value: 'advanced', label: 'Advanced' },
];

export default function AdminWordsPage() {
  const [words, setWords] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [posFilter, setPosFilter] = useState('');
  const [difficultyFilter, setDifficultyFilter] = useState('');
  const [sortOrder, setSortOrder] = useState('alpha');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [statusMessage, setStatusMessage] = useState(null);

  const [confirmWordId, setConfirmWordId] = useState(null);
  const [deletingWordId, setDeletingWordId] = useState(null);

  // Debounce search typing so we don't fire a query on every keystroke
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const loadWords = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getAdminWordsAction({
        search: debouncedSearch,
        pos: posFilter,
        difficulty: difficultyFilter,
        sort: sortOrder,
        page,
        pageSize: 40,
      });

      if (!res.success) {
        setError(res.error || 'Грешка при зареждане на думите');
      } else {
        setWords(res.words || []);
        setTotal(res.total || 0);
        setTotalPages(res.totalPages || 1);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, posFilter, difficultyFilter, sortOrder, page]);

  useEffect(() => {
    loadWords();
  }, [loadWords]);

  const handleDeleteWord = async (word) => {
    if (confirmWordId !== word.id) {
      setConfirmWordId(word.id);
      return;
    }

    setDeletingWordId(word.id);
    setError(null);
    setStatusMessage(null);

    try {
      const res = await deleteAdminWordAction(word.id);
      if (!res.success) {
        setError(res.error || 'Неуспешно изтриване на думата');
      } else {
        setWords((prev) => prev.filter((w) => w.id !== word.id));
        setTotal((prev) => Math.max(0, prev - 1));
        setConfirmWordId(null);
        setStatusMessage(`Думата „${word.headword}“ беше изтрита успешно.`);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setDeletingWordId(null);
    }
  };

  const resetFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setPosFilter('');
    setDifficultyFilter('');
    setSortOrder('alpha');
    setPage(1);
  };

  const hasActiveFilters = Boolean(debouncedSearch || posFilter || difficultyFilter);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <Link
            href="/admin"
            className="inline-flex items-center text-xs font-semibold text-slate-500 hover:text-indigo-600 transition-colors mb-2"
          >
            <ArrowLeft className="w-3.5 h-3.5 mr-1" />
            <span>Назад към Админ Панела</span>
          </Link>
          <div className="flex items-center gap-3 flex-wrap">
            <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
              Управление на думи
            </h1>
            <span className="px-3 py-1 rounded-full text-xs font-bold bg-indigo-50 text-indigo-700 border border-indigo-200/60">
              {total} {total === 1 ? 'дума' : 'думи'}
            </span>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Търси в основния речник по английска дума или български превод и премахвай ненужните думи директно.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <Button
            variant="outline"
            size="sm"
            onClick={loadWords}
            disabled={loading}
          >
            <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Обнови</span>
          </Button>
          <Link href="/admin/import">
            <Button size="sm">
              <UploadCloud className="w-3.5 h-3.5 mr-1.5" />
              <span>Импорт</span>
            </Button>
          </Link>
        </div>
      </div>

      {/* Search & Filters */}
      <Card className="p-4 space-y-3 border-slate-200/90">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          {/* Search Input */}
          <div className="relative md:col-span-5">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Търси дума (на англ. или бълг.)..."
              className="w-full pl-10 pr-9 py-2.5 bg-white border border-slate-200 rounded-xl text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100 transition-all"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => {
                  setSearchInput('');
                  setDebouncedSearch('');
                  setPage(1);
                }}
                aria-label="Изчисти търсенето"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Part of Speech Filter */}
          <div className="md:col-span-3">
            <select
              value={posFilter}
              onChange={(e) => {
                setPosFilter(e.target.value);
                setPage(1);
              }}
              className="w-full px-3 py-2.5 bg-white border border-slate-200 rounded-xl text-sm text-slate-700 focus:outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100"
            >
              {POS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {/* Difficulty Filter */}
          <div className="md:col-span-2">
            <select
              value={difficultyFilter}
              onChange={(e) => {
                setDifficultyFilter(e.target.value);
                setPage(1);
              }}
              className="w-full px-3 py-2.5 bg-white border border-slate-200 rounded-xl text-sm text-slate-700 focus:outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100"
            >
              {DIFFICULTY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {/* Sort */}
          <div className="md:col-span-2">
            <select
              value={sortOrder}
              onChange={(e) => {
                setSortOrder(e.target.value);
                setPage(1);
              }}
              className="w-full px-3 py-2.5 bg-white border border-slate-200 rounded-xl text-sm text-slate-700 focus:outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100"
            >
              <option value="alpha">Подреди: A → Z</option>
              <option value="newest">Най-нови първо</option>
            </select>
          </div>
        </div>

        {hasActiveFilters && (
          <div className="flex items-center justify-between text-xs text-slate-500 pt-1">
            <span>Показани са {words.length} от общо {total} намерени думи</span>
            <button
              type="button"
              onClick={resetFilters}
              className="text-indigo-600 hover:text-indigo-800 font-semibold"
            >
              Изчисти филтрите
            </button>
          </div>
        )}
      </Card>

      {/* Banners */}
      {statusMessage && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm font-medium flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{statusMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusMessage(null)}
            className="text-emerald-600 hover:text-emerald-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm font-medium">
          {error}
        </div>
      )}

      {/* Loading / Empty / List */}
      {loading ? (
        <div className="py-20 text-center space-y-3">
          <div className="w-10 h-10 mx-auto rounded-full border-4 border-indigo-600 border-t-transparent animate-spin" />
          <p className="text-sm font-medium text-slate-500">Зареждане на думите...</p>
        </div>
      ) : words.length === 0 ? (
        <Card className="py-16 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 mx-auto flex items-center justify-center">
            <BookOpen className="w-6 h-6" />
          </div>
          <p className="text-sm font-semibold text-slate-700">
            {hasActiveFilters
              ? 'Няма намерени думи по тези критерии'
              : 'Няма добавени думи в речника'}
          </p>
          {hasActiveFilters && (
            <Button variant="outline" size="sm" onClick={resetFilters}>
              Покажи всички думи
            </Button>
          )}
        </Card>
      ) : (
        <>
          <Card className="overflow-hidden border-slate-200 shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 border-b border-slate-200/80 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  <tr>
                    <th className="py-3.5 px-4 sm:px-6">Английска дума</th>
                    <th className="py-3.5 px-4 sm:px-6">Превод на български</th>
                    <th className="py-3.5 px-4 sm:px-6">Вид / Категория</th>
                    <th className="py-3.5 px-4 sm:px-6 text-right">Действие</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {words.map((word) => {
                    const sortedMeanings = [...(word.word_meanings || [])].sort(
                      (a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0)
                    );
                    const translationsText =
                      sortedMeanings.map((m) => m.translation).filter(Boolean).join(', ') || '—';
                    const categories = (word.word_categories || [])
                      .map((wc) => wc.categories?.name)
                      .filter(Boolean);

                    const isConfirming = confirmWordId === word.id;
                    const isDeleting = deletingWordId === word.id;

                    return (
                      <tr
                        key={word.id}
                        className={`transition-colors ${
                          isConfirming
                            ? 'bg-rose-50/60'
                            : 'hover:bg-slate-50/70'
                        } ${isDeleting ? 'opacity-50 pointer-events-none' : ''}`}
                      >
                        <td className="py-3.5 px-4 sm:px-6">
                          <div className="flex flex-col">
                            <Link
                              href={`/words/${word.id}`}
                              className="font-bold text-slate-900 hover:text-indigo-600 transition-colors"
                            >
                              {word.headword}
                            </Link>
                            <span className="text-[11px] text-slate-400 capitalize mt-0.5">
                              {word.difficulty}
                            </span>
                          </div>
                        </td>

                        <td className="py-3.5 px-4 sm:px-6 text-slate-700 font-medium max-w-xs">
                          <span className="line-clamp-2">{translationsText}</span>
                        </td>

                        <td className="py-3.5 px-4 sm:px-6">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge variant="default" className="text-[11px] capitalize">
                              {word.part_of_speech}
                            </Badge>
                            {categories.map((cat) => (
                              <Badge key={cat} variant="secondary" className="text-[11px]">
                                {cat}
                              </Badge>
                            ))}
                          </div>
                        </td>

                        <td className="py-3.5 px-4 sm:px-6 text-right whitespace-nowrap">
                          {isConfirming ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={isDeleting}
                                onClick={() => handleDeleteWord(word)}
                                className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-xs transition-colors inline-flex items-center gap-1"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>{isDeleting ? 'Трие се...' : 'Потвърди'}</span>
                              </button>
                              <button
                                type="button"
                                disabled={isDeleting}
                                onClick={() => setConfirmWordId(null)}
                                className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-slate-600 text-xs font-semibold transition-colors"
                              >
                                Отказ
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleDeleteWord(word)}
                              className="px-3 py-1.5 rounded-lg text-rose-600 hover:text-white hover:bg-rose-600 border border-rose-200 hover:border-rose-600 text-xs font-semibold transition-all inline-flex items-center gap-1.5"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Изтрий</span>
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between pt-2">
              <p className="text-xs text-slate-500 font-medium">
                Страница {page} от {totalPages} ({total} думи)
              </p>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page <= 1 || loading}
                  onClick={() => {
                    setConfirmWordId(null);
                    setPage((p) => Math.max(1, p - 1));
                  }}
                >
                  <ChevronLeft className="w-4 h-4 mr-1" />
                  <span>Предишна</span>
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page >= totalPages || loading}
                  onClick={() => {
                    setConfirmWordId(null);
                    setPage((p) => Math.min(totalPages, p + 1));
                  }}
                >
                  <span>Следваща</span>
                  <ChevronRight className="w-4 h-4 ml-1" />
                </Button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

