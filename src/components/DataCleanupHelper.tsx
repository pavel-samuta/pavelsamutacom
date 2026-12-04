import { useCallback, useEffect, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  Eraser,
  History,
  Layers,
  LogIn,
  RefreshCw,
  Scissors,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext.tsx';
import type { AuditRunSummary, SavedSnapshotSummary } from '../db/audits.ts';

interface DataCleanupHelperProps {
  refreshSignal?: number;
  onLocalCacheCleared?: () => void;
}

type CleanupTab = 'runs' | 'snapshots';

function formatDateTimeRu(iso: string): string {
  try {
    return new Intl.DateTimeFormat('ru-RU', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function DataCleanupHelper({
  refreshSignal = 0,
  onLocalCacheCleared,
}: DataCleanupHelperProps) {
  const { user, loading: authLoading, signInWithGoogle, getAccessToken } = useAuth();

  const [activeTab, setActiveTab] = useState<CleanupTab>('runs');
  const [runs, setRuns] = useState<AuditRunSummary[]>([]);
  const [snapshots, setSnapshots] = useState<SavedSnapshotSummary[]>([]);
  const [selectedRunIds, setSelectedRunIds] = useState<Set<number>>(new Set());
  const [selectedSnapshotIds, setSelectedSnapshotIds] = useState<Set<number>>(
    new Set(),
  );

  const [isLoading, setIsLoading] = useState(false);
  const [isMutating, setIsMutating] = useState(false);
  const [confirmClearAllRuns, setConfirmClearAllRuns] = useState(false);
  const [confirmClearAllSnapshots, setConfirmClearAllSnapshots] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const fetchInventory = useCallback(async () => {
    if (!user) return;
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const token = await getAccessToken();
      if (!token) {
        setIsLoading(false);
        return;
      }
      const res = await fetch('/api/user/storage', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Не удалось загрузить данные хранилища.');
      }
      setRuns(Array.isArray(data.runs) ? data.runs : []);
      setSnapshots(Array.isArray(data.snapshots) ? data.snapshots : []);
      setSelectedRunIds(new Set());
      setSelectedSnapshotIds(new Set());
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Ошибка загрузки сохраненных запусков и снимков.',
      );
    } finally {
      setIsLoading(false);
    }
  }, [user, getAccessToken]);

  useEffect(() => {
    if (user) {
      void fetchInventory();
    } else {
      setRuns([]);
      setSnapshots([]);
      setSelectedRunIds(new Set());
      setSelectedSnapshotIds(new Set());
    }
  }, [user, refreshSignal, fetchInventory]);

  const handleDeleteRuns = async (payload: {
    runIds?: number[];
    keepLatest?: number;
    deleteAll?: boolean;
  }) => {
    if (!user || isMutating) return;
    setIsMutating(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const token = await getAccessToken();
      if (!token) throw new Error('Требуется повторный вход в аккаунт.');

      const res = await fetch('/api/user/audit-runs', {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Не удалось удалить историю запусков.');
      }
      setRuns(Array.isArray(data.runs) ? data.runs : []);
      setSelectedRunIds(new Set());
      setConfirmClearAllRuns(false);
      const deletedCount = Number(data.deletedCount ?? 0);
      setStatusMessage(
        deletedCount > 0
          ? `Удалено записей истории запусков: ${deletedCount}.`
          : 'Подходящих старых запусков для удаления не найдено.',
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Ошибка удаления истории запусков.',
      );
    } finally {
      setIsMutating(false);
    }
  };

  const handleDeleteSnapshots = async (payload: {
    snapshotIds?: number[];
    keepLatest?: number;
    deleteAll?: boolean;
  }) => {
    if (!user || isMutating) return;
    setIsMutating(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const token = await getAccessToken();
      if (!token) throw new Error('Требуется повторный вход в аккаунт.');

      const res = await fetch('/api/user/audit-snapshots', {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Не удалось удалить снимки страниц.');
      }
      setSnapshots(Array.isArray(data.snapshots) ? data.snapshots : []);
      setSelectedSnapshotIds(new Set());
      setConfirmClearAllSnapshots(false);
      const deletedCount = Number(data.deletedCount ?? 0);
      setStatusMessage(
        deletedCount > 0
          ? `Удалено снимков страниц: ${deletedCount}.`
          : 'Подходящих снимков для удаления не найдено.',
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Ошибка удаления снимков страниц.',
      );
    } finally {
      setIsMutating(false);
    }
  };

  const handlePruneSnapshot = async (
    snapshotId: number,
    options: {
      stripExtractedText?: boolean;
      removeErroredAndIdle?: boolean;
      olderThanDays?: number;
    },
  ) => {
    if (!user || isMutating) return;
    setIsMutating(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const token = await getAccessToken();
      if (!token) throw new Error('Требуется повторный вход в аккаунт.');

      const res = await fetch(`/api/user/audit-snapshots/${snapshotId}/prune`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(options),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Не удалось оптимизировать снимок.');
      }

      if (data.snapshot) {
        setSnapshots((prev) =>
          prev.map((s) => (s.id === snapshotId ? data.snapshot : s)),
        );
      }

      const removedPagesCount = Number(data.removedPagesCount ?? 0);
      const freedKb = Number(data.freedKb ?? 0);
      if (removedPagesCount === 0 && freedKb === 0) {
        setStatusMessage('Снимок уже оптимизирован: лишние данные не обнаружены.');
      } else {
        const parts: string[] = [];
        if (removedPagesCount > 0) {
          parts.push(`удалено страниц: ${removedPagesCount}`);
        }
        if (freedKb > 0) {
          parts.push(`освобождено ${freedKb} КБ`);
        }
        setStatusMessage(`Оптимизация снимка завершена (${parts.join(', ')}).`);
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Ошибка сжатия снимка страниц.',
      );
    } finally {
      setIsMutating(false);
    }
  };

  const toggleRunSelection = (id: number) => {
    setSelectedRunIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAllRuns = () => {
    if (selectedRunIds.size === runs.length) {
      setSelectedRunIds(new Set());
    } else {
      setSelectedRunIds(new Set(runs.map((r) => r.id)));
    }
  };

  const toggleSnapshotSelection = (id: number) => {
    setSelectedSnapshotIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAllSnapshots = () => {
    if (selectedSnapshotIds.size === snapshots.length) {
      setSelectedSnapshotIds(new Set());
    } else {
      setSelectedSnapshotIds(new Set(snapshots.map((s) => s.id)));
    }
  };

  const totalSnapshotsKb =
    Math.round(snapshots.reduce((sum, s) => sum + s.approxSizeKb, 0) * 10) / 10;
  const hasCompactableText = snapshots.some((s) => s.hasExtractedText);

  return (
    <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="p-2 rounded-md bg-slate-100 text-slate-700 shrink-0 mt-0.5">
            <Eraser className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Очистка истории аудита и снимков страниц
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Выборочное удаление старых запусков, архивных снимков и текстового кэша страниц для поддержания оптимального объема облачного хранилища
            </p>
          </div>
        </div>

        {user && (
          <button
            type="button"
            onClick={() => void fetchInventory()}
            disabled={isLoading || isMutating}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`}
            />
            Обновить список
          </button>
        )}
      </div>

      {!authLoading && !user ? (
        <div className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-slate-50/50">
          <div className="space-y-1 max-w-2xl">
            <p className="text-sm font-medium text-slate-800">
              Войдите через Google, чтобы управлять сохраненными запусками и снимками
            </p>
            <p className="text-xs text-slate-500">
              После входа здесь отобразится список облачных снимков страниц и история сканирований с возможностью выборочного удаления и сжатия данных.
            </p>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            {onLocalCacheCleared && (
              <button
                type="button"
                onClick={onLocalCacheCleared}
                className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap cursor-pointer"
              >
                Сбросить локальный кэш
              </button>
            )}
            <button
              type="button"
              onClick={() => void signInWithGoogle()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap cursor-pointer"
            >
              <LogIn className="w-3.5 h-3.5" />
              Войти через Google
            </button>
          </div>
        </div>
      ) : (
        <div className="p-5 space-y-5">
          {/* Summary KPI strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="border border-slate-200 rounded-md px-4 py-3 bg-slate-50/50">
              <div className="text-xs text-slate-500">Сохранено запусков</div>
              <div className="mt-1 flex items-baseline justify-between">
                <span className="text-lg font-bold font-mono tabular-nums text-slate-900">
                  {runs.length}
                </span>
                <span className="text-[11px] text-slate-500">
                  {runs.length > 3
                    ? `Лишних >3: ${runs.length - 3}`
                    : 'В пределах нормы'}
                </span>
              </div>
            </div>

            <div className="border border-slate-200 rounded-md px-4 py-3 bg-slate-50/50">
              <div className="text-xs text-slate-500">Снимков страниц</div>
              <div className="mt-1 flex items-baseline justify-between">
                <span className="text-lg font-bold font-mono tabular-nums text-slate-900">
                  {snapshots.length}
                </span>
                <span className="text-[11px] font-mono tabular-nums text-slate-500">
                  {totalSnapshotsKb} КБ
                </span>
              </div>
            </div>

            <div className="border border-slate-200 rounded-md px-4 py-3 bg-slate-50/50">
              <div className="text-xs text-slate-500">Потенциал оптимизации</div>
              <div className="mt-1 flex items-center justify-between gap-2">
                <span
                  className={`text-xs font-semibold ${
                    hasCompactableText || runs.length > 5 || snapshots.length > 1
                      ? 'text-amber-700'
                      : 'text-emerald-700'
                  }`}
                >
                  {hasCompactableText
                    ? 'Можно сжать текстовый кэш'
                    : runs.length > 5 || snapshots.length > 1
                      ? 'Есть старые записи'
                      : 'Хранилище оптимально'}
                </span>
              </div>
            </div>
          </div>

          {errorMessage && (
            <div className="p-3 border border-red-200 bg-red-50 text-xs text-red-700 rounded-md flex items-center justify-between gap-3">
              <span>{errorMessage}</span>
              <button
                type="button"
                onClick={() => setErrorMessage(null)}
                className="font-semibold underline cursor-pointer shrink-0"
              >
                Скрыть
              </button>
            </div>
          )}

          {statusMessage && (
            <div className="p-3 border border-emerald-200 bg-emerald-50 text-xs text-emerald-800 rounded-md flex items-center justify-between gap-3">
              <span className="inline-flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                {statusMessage}
              </span>
              <button
                type="button"
                onClick={() => setStatusMessage(null)}
                className="font-semibold underline cursor-pointer shrink-0"
              >
                Скрыть
              </button>
            </div>
          )}

          {/* Tab selector */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setActiveTab('runs');
                  setConfirmClearAllSnapshots(false);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  activeTab === 'runs'
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                <History className="w-3.5 h-3.5" />
                История запусков ({runs.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('snapshots');
                  setConfirmClearAllRuns(false);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  activeTab === 'snapshots'
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                Снимки страниц ({snapshots.length})
              </button>
            </div>

            {activeTab === 'runs' && runs.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                {selectedRunIds.size > 0 && (
                  <button
                    type="button"
                    disabled={isMutating}
                    onClick={() =>
                      void handleDeleteRuns({
                        runIds: Array.from(selectedRunIds),
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-50 rounded-md cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Удалить выбранные ({selectedRunIds.size})
                  </button>
                )}
                {runs.length > 3 && (
                  <button
                    type="button"
                    disabled={isMutating}
                    onClick={() => void handleDeleteRuns({ keepLatest: 3 })}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-md cursor-pointer"
                  >
                    <Scissors className="w-3.5 h-3.5" />
                    Оставить последние 3
                  </button>
                )}
                {!confirmClearAllRuns ? (
                  <button
                    type="button"
                    disabled={isMutating}
                    onClick={() => setConfirmClearAllRuns(true)}
                    className="px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 border border-red-200 hover:bg-red-100 disabled:opacity-50 rounded-md cursor-pointer"
                  >
                    Очистить всю историю
                  </button>
                ) : (
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={isMutating}
                      onClick={() => void handleDeleteRuns({ deleteAll: true })}
                      className="px-3 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-50 rounded-md cursor-pointer"
                    >
                      Подтвердить удаление
                    </button>
                    <button
                      type="button"
                      disabled={isMutating}
                      onClick={() => setConfirmClearAllRuns(false)}
                      className="px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                    >
                      Отмена
                    </button>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'snapshots' && snapshots.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                {selectedSnapshotIds.size > 0 && (
                  <button
                    type="button"
                    disabled={isMutating}
                    onClick={() =>
                      void handleDeleteSnapshots({
                        snapshotIds: Array.from(selectedSnapshotIds),
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-50 rounded-md cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Удалить выбранные ({selectedSnapshotIds.size})
                  </button>
                )}
                {snapshots.length > 1 && (
                  <button
                    type="button"
                    disabled={isMutating}
                    onClick={() => void handleDeleteSnapshots({ keepLatest: 1 })}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-md cursor-pointer"
                  >
                    <Scissors className="w-3.5 h-3.5" />
                    Оставить только актуальный
                  </button>
                )}
                {!confirmClearAllSnapshots ? (
                  <button
                    type="button"
                    disabled={isMutating}
                    onClick={() => setConfirmClearAllSnapshots(true)}
                    className="px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 border border-red-200 hover:bg-red-100 disabled:opacity-50 rounded-md cursor-pointer"
                  >
                    Удалить все снимки
                  </button>
                ) : (
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={isMutating}
                      onClick={() =>
                        void handleDeleteSnapshots({ deleteAll: true })
                      }
                      className="px-3 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-50 rounded-md cursor-pointer"
                    >
                      Подтвердить удаление
                    </button>
                    <button
                      type="button"
                      disabled={isMutating}
                      onClick={() => setConfirmClearAllSnapshots(false)}
                      className="px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                    >
                      Отмена
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Tab content */}
          {activeTab === 'runs' ? (
            runs.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-md">
                {isLoading
                  ? 'Загрузка истории запусков...'
                  : 'В облачном хранилище пока нет сохраненных записей о запусках сканирования.'}
              </div>
            ) : (
              <div className="overflow-x-auto border border-slate-200 rounded-md">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                      <th className="py-2.5 px-3 w-8">
                        <input
                          type="checkbox"
                          aria-label="Выбрать все запуски"
                          checked={
                            runs.length > 0 &&
                            selectedRunIds.size === runs.length
                          }
                          onChange={toggleAllRuns}
                          className="rounded border-slate-300 cursor-pointer"
                        />
                      </th>
                      <th className="py-2.5 px-3">Дата запуска</th>
                      <th className="py-2.5 px-3">Домен</th>
                      <th className="py-2.5 px-3 text-right">Страниц</th>
                      <th className="py-2.5 px-3 text-right">Критич.</th>
                      <th className="py-2.5 px-3 text-right">Предупр.</th>
                      <th className="py-2.5 px-3 text-right">Читаемость (FK)</th>
                      <th className="py-2.5 px-3 text-right">Действие</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {runs.map((run, idx) => (
                      <tr
                        key={run.id}
                        className="hover:bg-slate-50/70 transition-colors"
                      >
                        <td className="py-2.5 px-3">
                          <input
                            type="checkbox"
                            aria-label={`Выбрать запуск от ${formatDateTimeRu(run.createdAt)}`}
                            checked={selectedRunIds.has(run.id)}
                            onChange={() => toggleRunSelection(run.id)}
                            className="rounded border-slate-300 cursor-pointer"
                          />
                        </td>
                        <td className="py-2.5 px-3 font-mono tabular-nums text-slate-800 whitespace-nowrap">
                          {formatDateTimeRu(run.createdAt)}
                          {idx === 0 && (
                            <span className="ml-2 text-[11px] font-sans font-medium text-blue-600">
                              последний
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-slate-600">
                          {run.domain}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-900">
                          {run.scannedCount}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-red-600 font-medium">
                          {run.criticalCount}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-amber-600 font-medium">
                          {run.warningCount}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                          {run.avgReadability ?? '—'}
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <button
                            type="button"
                            disabled={isMutating}
                            onClick={() =>
                              void handleDeleteRuns({ runIds: [run.id] })
                            }
                            title="Удалить запись запуска"
                            aria-label="Удалить запись запуска"
                            className="inline-flex items-center gap-1 px-2 py-1 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded transition-colors cursor-pointer disabled:opacity-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Удалить</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          ) : snapshots.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-md">
              {isLoading
                ? 'Загрузка снимков страниц...'
                : 'Сохраненные снимки страниц отсутствуют.'}
            </div>
          ) : (
            <div className="space-y-3">
              {snapshots.map((snap) => (
                <div
                  key={snap.id}
                  className="border border-slate-200 rounded-md p-4 flex flex-col gap-3 hover:border-slate-300 transition-colors"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <input
                        type="checkbox"
                        aria-label={`Выбрать снимок ${snap.domain}`}
                        checked={selectedSnapshotIds.has(snap.id)}
                        onChange={() => toggleSnapshotSelection(snap.id)}
                        className="mt-1 rounded border-slate-300 cursor-pointer"
                      />
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                          <Archive className="w-3.5 h-3.5 text-slate-500" />
                          <span className="text-sm font-semibold font-mono text-slate-900">
                            {snap.domain}
                          </span>
                          <span className="text-slate-300">·</span>
                          <span className="text-xs font-mono tabular-nums text-slate-700">
                            {snap.scannedCount} / {snap.pagesCount} стр.
                          </span>
                          <span className="text-slate-300">·</span>
                          <span className="text-xs font-mono tabular-nums font-semibold text-slate-900">
                            {snap.approxSizeKb} КБ
                          </span>
                        </div>
                        <div className="text-xs text-slate-500 flex flex-wrap items-center gap-x-3 gap-y-0.5">
                          <span>Обновлен: {formatDateTimeRu(snap.updatedAt)}</span>
                          <span>
                            AI-стратегия: {snap.hasSiteAudit ? 'сохранена' : 'нет'}
                          </span>
                          <span>
                            Текстовый кэш: {snap.hasExtractedText ? 'присутствует' : 'очищен'}
                          </span>
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={isMutating}
                      onClick={() =>
                        void handleDeleteSnapshots({ snapshotIds: [snap.id] })
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 border border-red-200 hover:bg-red-100 disabled:opacity-50 rounded-md cursor-pointer shrink-0 self-start sm:self-center"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Удалить снимок
                    </button>
                  </div>

                  {/* Per-snapshot selective pruning actions */}
                  <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center gap-2 pl-6">
                    <span className="text-[11px] font-medium text-slate-500 mr-1">
                      Точечная очистка внутри снимка:
                    </span>
                    <button
                      type="button"
                      disabled={isMutating || !snap.hasExtractedText}
                      onClick={() =>
                        void handlePruneSnapshot(snap.id, {
                          stripExtractedText: true,
                        })
                      }
                      className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 hover:bg-slate-100 disabled:opacity-45 rounded transition-colors cursor-pointer"
                    >
                      Сжать (удалить текстовый кэш)
                    </button>
                    <button
                      type="button"
                      disabled={isMutating}
                      onClick={() =>
                        void handlePruneSnapshot(snap.id, {
                          removeErroredAndIdle: true,
                        })
                      }
                      className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 hover:bg-slate-100 disabled:opacity-45 rounded transition-colors cursor-pointer"
                    >
                      Удалить ошибки / непроверенные URL
                    </button>
                    <button
                      type="button"
                      disabled={isMutating}
                      onClick={() =>
                        void handlePruneSnapshot(snap.id, {
                          olderThanDays: 7,
                        })
                      }
                      className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 hover:bg-slate-100 disabled:opacity-45 rounded transition-colors cursor-pointer"
                    >
                      Удалить страницы старше 7 дней
                    </button>
                  </div>
                </div>
              ))}

              <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1">
                {snapshots.length > 1 ? (
                  <button
                    type="button"
                    onClick={toggleAllSnapshots}
                    className="underline hover:text-slate-800 cursor-pointer"
                  >
                    {selectedSnapshotIds.size === snapshots.length
                      ? 'Снять выделение со всех снимков'
                      : 'Выбрать все снимки'}
                  </button>
                ) : (
                  <span />
                )}
                <span>
                  Сжатие удаляет только сырой текст страниц, сохраняя все SEO-метрики и оценки читаемости.
                </span>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
