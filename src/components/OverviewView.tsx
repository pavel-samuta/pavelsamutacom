import { useState } from 'react';
import {
  ArrowRight,
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  Sparkles,
} from 'lucide-react';
import { SECTION_LABELS } from '../data/targetUrls.ts';
import type {
  ActiveTab,
  PageAuditResult,
  PageSection,
  SpecificSeoIssueFilter,
} from '../types/audit.ts';
import {
  CRITICAL_SEO_CHECKLIST,
  matchesSpecificSeoIssue,
} from '../utils/auditAnalytics.ts';
import { BusinessAuditMatrixPanel } from './BusinessAuditMatrixPanel.tsx';
import { CompetitorBenchmarkPanel } from './CompetitorBenchmarkPanel.tsx';
import { ContentDensityGapHeatmap } from './ContentDensityGapHeatmap.tsx';
import { ContentGapPanel } from './ContentGapPanel.tsx';
import { ConversionHeatmapPanel } from './ConversionHeatmapPanel.tsx';
import { DataCleanupHelper } from './DataCleanupHelper.tsx';
import { PageRankHeatmap } from './PageRankHeatmap.tsx';
import type { IssueFilter } from './Sidebar.tsx';

interface OverviewViewProps {
  pages: PageAuditResult[];
  inboundMap: Map<string, string[]>;
  isScanning: boolean;
  onStartScan: () => void;
  onNavigateRegistry: (
    section: PageSection | 'all',
    filter: IssueFilter,
    specificIssue?: SpecificSeoIssueFilter,
  ) => void;
  onNavigateTab: (tab: ActiveTab) => void;
  onOpenExportModal: () => void;
  onInspectUrl: (url: string) => void;
  storageRefreshSignal?: number;
  onLocalCacheCleared?: () => void;
}

export function OverviewView({
  pages,
  inboundMap,
  isScanning,
  onStartScan,
  onNavigateRegistry,
  onNavigateTab,
  onOpenExportModal,
  onInspectUrl,
  storageRefreshSignal,
  onLocalCacheCleared,
}: OverviewViewProps) {
  const [expandedChecklistId, setExpandedChecklistId] =
    useState<SpecificSeoIssueFilter | null>(null);
  const scanned = pages.filter((p) => p.status === 'done');
  const errored = pages.filter((p) => p.status === 'error');
  const finishedCount = scanned.length + errored.length;

  const totalCritical = pages.reduce(
    (sum, p) =>
      sum + (p.issues ?? []).filter((i) => i.severity === 'critical').length,
    0,
  );
  const totalWarnings = pages.reduce(
    (sum, p) =>
      sum + (p.issues ?? []).filter((i) => i.severity === 'warning').length,
    0,
  );

  const avgWords =
    scanned.length > 0
      ? Math.round(
          scanned.reduce((sum, p) => sum + (p.wordCount ?? 0), 0) / scanned.length,
        )
      : 0;
  const avgResponseMs =
    scanned.length > 0
      ? Math.round(
          scanned.reduce((sum, p) => sum + (p.responseTimeMs ?? 0), 0) /
            scanned.length,
        )
      : 0;

  const sections: PageSection[] = ['core', 'services', 'articles', 'photoalbums'];

  // Aggregate recurring issues by ID
  const issueAgg = new Map<
    string,
    { title: string; severity: 'critical' | 'warning' | 'info'; count: number; recommendation: string }
  >();
  for (const p of pages) {
    for (const issue of p.issues ?? []) {
      const existing = issueAgg.get(issue.id);
      if (existing) {
        existing.count += 1;
      } else {
        issueAgg.set(issue.id, {
          title: issue.title,
          severity: issue.severity,
          count: 1,
          recommendation: issue.recommendation,
        });
      }
    }
  }

  const topSystemicIssues = Array.from(issueAgg.entries())
    .map(([id, data]) => ({ id, ...data }))
    .filter((item) => item.severity !== 'info')
    .sort((a, b) => {
      if (a.severity !== b.severity) {
        return a.severity === 'critical' ? -1 : 1;
      }
      return b.count - a.count;
    })
    .slice(0, 8);

  const orphanCount = scanned.filter(
    (p) => p.path !== '/' && (inboundMap.get(p.url)?.length ?? 0) === 0,
  ).length;

  const detectedGenerator =
    scanned.find((p) => p.generator)?.generator ?? 'Nethouse CMS';

  const checklistRows = CRITICAL_SEO_CHECKLIST.map((item) => {
    const affected = pages.filter((p) => matchesSpecificSeoIssue(p, item.id));
    return { item, affected };
  });
  const passedChecksCount =
    finishedCount > 0
      ? checklistRows.filter((row) => row.affected.length === 0).length
      : 0;

  return (
    <div className="space-y-8">
      {/* Header block */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-slate-500">
            pavelsamuta.com · {pages.length} целевых URL · Платформа: {detectedGenerator}
          </p>
          <h1 className="text-2xl lg:text-3xl font-bold tracking-tight text-slate-900 mt-1 text-balance">
            Сводный аудит сайта и контента
          </h1>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          {finishedCount === 0 && !isScanning && (
            <button
              type="button"
              onClick={onStartScan}
              className="px-4 py-2 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Начать проверку страниц
            </button>
          )}
          {scanned.length > 0 && (
            <>
              <button
                type="button"
                onClick={onOpenExportModal}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-slate-900 bg-white border border-slate-200 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="w-4 h-4 text-slate-600" />
                Выгрузить отчет
              </button>
              <button
                type="button"
                onClick={() => onNavigateTab('strategy')}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-slate-900 bg-white border border-slate-200 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Sparkles className="w-4 h-4 text-blue-600" />
                Сформировать AI-стратегию
              </button>
            </>
          )}
        </div>
      </div>

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500">Проверено страниц</div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-bold font-mono tabular-nums text-slate-900">
              {finishedCount} / {pages.length}
            </span>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              HTTP 200: {scanned.filter((p) => p.httpStatus === 200).length}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onNavigateRegistry('all', 'critical')}
          className="text-left bg-white border border-slate-200 hover:border-slate-300 rounded-lg p-5 transition-colors cursor-pointer"
        >
          <div className="text-xs font-medium text-slate-500">Критические ошибки</div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-bold font-mono tabular-nums text-red-600">
              {totalCritical}
            </span>
            <span className="text-xs text-slate-500">Открыть список</span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateRegistry('all', 'warning')}
          className="text-left bg-white border border-slate-200 hover:border-slate-300 rounded-lg p-5 transition-colors cursor-pointer"
        >
          <div className="text-xs font-medium text-slate-500">Предупреждения SEO и UX</div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-bold font-mono tabular-nums text-amber-600">
              {totalWarnings}
            </span>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              Изолированных: {orphanCount}
            </span>
          </div>
        </button>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500">Средний объем и отклик</div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-bold font-mono tabular-nums text-slate-900">
              {avgWords > 0 ? `${avgWords} сл.` : '—'}
            </span>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {avgResponseMs > 0 ? `${avgResponseMs} мс` : '—'}
            </span>
          </div>
        </div>
      </div>

      {/* Critical SEO Checklist */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Чек-лист критических SEO-ошибок
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Интерактивный контроль отсутствующих H1, пустых Description, битых ссылок и индексации с переходом к проблемным URL
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <div className="text-xs font-mono tabular-nums text-slate-600">
              {finishedCount === 0 ? (
                'Ожидание данных...'
              ) : (
                <>
                  Пройдено проверок:{' '}
                  <strong className="text-slate-900">
                    {passedChecksCount} / {checklistRows.length}
                  </strong>
                </>
              )}
            </div>
            {finishedCount > 0 && (
              <div className="w-20 h-1.5 bg-slate-100 rounded-sm overflow-hidden">
                <div
                  className="h-full bg-emerald-600 transition-all duration-300"
                  style={{
                    width: `${Math.round((passedChecksCount / checklistRows.length) * 100)}%`,
                  }}
                />
              </div>
            )}
          </div>
        </div>

        <div className="divide-y divide-slate-200">
          {checklistRows.map(({ item, affected }) => {
            const count = affected.length;
            const isExpanded = expandedChecklistId === item.id;
            const hasErrors = count > 0;

            return (
              <div
                key={item.id}
                className={`transition-colors ${
                  hasErrors ? 'hover:bg-slate-50/80' : 'hover:bg-slate-50/40'
                }`}
              >
                <div
                  onClick={() => {
                    if (hasErrors) {
                      onNavigateRegistry('all', 'all', item.id);
                    }
                  }}
                  className={`px-5 py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3 ${
                    hasErrors ? 'cursor-pointer' : ''
                  }`}
                >
                  <div className="flex items-start gap-3 min-w-0">
                    {finishedCount === 0 ? (
                      <span className="w-4 h-4 mt-0.5 rounded-full border-2 border-slate-300 shrink-0" />
                    ) : hasErrors ? (
                      <AlertOctagon className="w-4 h-4 text-red-600 mt-0.5 shrink-0" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" />
                    )}
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="text-sm font-semibold text-slate-900">
                          {item.title}
                        </span>
                        <span className="text-slate-300">·</span>
                        <span
                          className={`text-xs font-medium ${
                            finishedCount === 0
                              ? 'text-slate-400'
                              : hasErrors
                                ? 'text-red-600'
                                : 'text-emerald-700'
                          }`}
                        >
                          {finishedCount === 0
                            ? 'Проверка...'
                            : hasErrors
                              ? `Проблемных: ${count} стр.`
                              : 'Ошибок не найдено'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600">{item.description}</p>
                      {hasErrors && (
                        <p className="text-xs text-slate-800 font-medium">
                          Nethouse: {item.recommendation}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="pl-7 md:pl-0 flex items-center gap-2 shrink-0">
                    {hasErrors ? (
                      <>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setExpandedChecklistId(isExpanded ? null : item.id);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md cursor-pointer"
                        >
                          {isExpanded ? 'Скрыть URL' : 'Предпросмотр'}
                          {isExpanded ? (
                            <ChevronUp className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onNavigateRegistry('all', 'all', item.id);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-md transition-colors cursor-pointer whitespace-nowrap"
                        >
                          К списку ({count})
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      </>
                    ) : (
                      <span className="text-xs font-mono tabular-nums text-emerald-700 font-medium px-2 py-1">
                        {finishedCount === 0 ? '—' : '0 стр.'}
                      </span>
                    )}
                  </div>
                </div>

                {isExpanded && hasErrors && (
                  <div className="px-5 pb-4 pt-1 pl-12">
                    <div className="border border-slate-200 rounded-md bg-slate-50/70 divide-y divide-slate-200 max-h-52 overflow-y-auto">
                      {affected.slice(0, 12).map((p) => (
                        <button
                          key={p.url}
                          type="button"
                          onClick={() => onInspectUrl(p.url)}
                          className="w-full text-left px-3 py-2 flex items-center justify-between gap-3 hover:bg-white transition-colors cursor-pointer text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-mono text-slate-800 truncate">
                              {p.path}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate">
                              {p.title || p.h1List?.[0] || SECTION_LABELS[p.section]}
                            </div>
                          </div>
                          <span className="text-blue-600 font-medium shrink-0 inline-flex items-center gap-1">
                            Открыть
                            <ArrowRight className="w-3 h-3" />
                          </span>
                        </button>
                      ))}
                      {count > 12 && (
                        <button
                          type="button"
                          onClick={() => onNavigateRegistry('all', 'all', item.id)}
                          className="w-full text-center px-3 py-2 text-xs font-semibold text-blue-600 hover:bg-white cursor-pointer"
                        >
                          Показать все {count} страниц в реестре →
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* 3-Pillar Business Audit Checklist & Priority Matrix */}
      <BusinessAuditMatrixPanel pages={pages} onInspectUrl={onInspectUrl} />

      {/* Section Health Matrix */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Срез по разделам сайта
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Сопоставление текстовой глубины, метаданных, микроразметки и конверсионных блоков
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                <th className="py-3 px-5">Раздел</th>
                <th className="py-3 px-4 text-right">URL</th>
                <th className="py-3 px-4 text-right">Ср. объем</th>
                <th className="py-3 px-4 text-right">Ср. TTFB</th>
                <th className="py-3 px-4 text-right">Title / Desc</th>
                <th className="py-3 px-4 text-right">Schema.org</th>
                <th className="py-3 px-4 text-right">CTA / Формы</th>
                <th className="py-3 px-5 text-right">Ошибки (крит / пред)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {sections.map((sec) => {
                const secPages = pages.filter((p) => p.section === sec);
                const secScanned = secPages.filter((p) => p.status === 'done');
                const secAvgWords =
                  secScanned.length > 0
                    ? Math.round(
                        secScanned.reduce((s, p) => s + (p.wordCount ?? 0), 0) /
                          secScanned.length,
                      )
                    : 0;
                const secAvgMs =
                  secScanned.length > 0
                    ? Math.round(
                        secScanned.reduce((s, p) => s + (p.responseTimeMs ?? 0), 0) /
                          secScanned.length,
                      )
                    : 0;
                const metaOk = secScanned.filter(
                  (p) => Boolean(p.title) && Boolean(p.description),
                ).length;
                const schemaOk = secScanned.filter(
                  (p) => (p.schemaTypes?.length ?? 0) > 0,
                ).length;
                const ctaOk = secScanned.filter(
                  (p) => (p.ctaCount ?? 0) > 0 || (p.formsCount ?? 0) > 0,
                ).length;
                const critCount = secPages.reduce(
                  (s, p) =>
                    s +
                    (p.issues ?? []).filter((i) => i.severity === 'critical')
                      .length,
                  0,
                );
                const warnCount = secPages.reduce(
                  (s, p) =>
                    s +
                    (p.issues ?? []).filter((i) => i.severity === 'warning')
                      .length,
                  0,
                );

                return (
                  <tr
                    key={sec}
                    onClick={() => onNavigateRegistry(sec, 'all')}
                    className="hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    <td className="py-3 px-5 font-medium text-slate-900">
                      {SECTION_LABELS[sec]}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                      {secPages.length}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                      {secScanned.length > 0 ? `${secAvgWords} сл.` : '—'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                      {secScanned.length > 0 ? `${secAvgMs} мс` : '—'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                      {secScanned.length > 0
                        ? `${metaOk} / ${secScanned.length}`
                        : '—'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                      {secScanned.length > 0
                        ? `${schemaOk} / ${secScanned.length}`
                        : '—'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                      {secScanned.length > 0
                        ? `${ctaOk} / ${secScanned.length}`
                        : '—'}
                    </td>
                    <td className="py-3 px-5 text-right font-mono tabular-nums">
                      <span className={critCount > 0 ? 'text-red-600 font-semibold' : 'text-slate-500'}>
                        {critCount}
                      </span>
                      <span className="text-slate-300 mx-1.5">/</span>
                      <span className={warnCount > 0 ? 'text-amber-600 font-semibold' : 'text-slate-500'}>
                        {warnCount}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* PageRank Visual Heatmap */}
      <PageRankHeatmap pages={pages} onInspectUrl={onInspectUrl} />

      {/* Content Density Gaps Heatmap across Sections */}
      <ContentDensityGapHeatmap pages={pages} onInspectUrl={onInspectUrl} />

      {/* On-Page Conversion Heatmap */}
      <ConversionHeatmapPanel pages={pages} onInspectUrl={onInspectUrl} />

      {/* Systemic Issues */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Системные проблемы по всему сайту
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Повторяющиеся ошибки и точки роста, сгруппированные по частоте
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('semantics')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 hover:text-blue-700 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Проверить дубли и перелинковку
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {finishedCount === 0 ? (
          <div className="p-8 text-center">
            <p className="text-sm text-slate-600">
              Запустите сканирование, чтобы собрать живые метрики HTML, мета-тегов, структуры заголовков и текстов со всех 61 страниц pavelsamuta.com.
            </p>
          </div>
        ) : topSystemicIssues.length === 0 ? (
          <div className="p-8 flex items-center justify-center gap-2 text-sm text-emerald-700">
            <CheckCircle2 className="w-4 h-4" />
            Критических и предупреждающих системных ошибок не найдено.
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {topSystemicIssues.map((item) => (
              <div
                key={item.id}
                className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2">
                    {item.severity === 'critical' ? (
                      <AlertOctagon className="w-4 h-4 text-red-600 shrink-0" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                    )}
                    <span className="text-sm font-semibold text-slate-900">
                      {item.title}
                    </span>
                    <span className="text-xs text-slate-400">·</span>
                    <span
                      className={`text-xs font-medium ${
                        item.severity === 'critical'
                          ? 'text-red-600'
                          : 'text-amber-600'
                      }`}
                    >
                      {item.severity === 'critical' ? 'Критично' : 'Предупреждение'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 pl-6">
                    {item.recommendation}
                  </p>
                </div>
                <div className="pl-6 sm:pl-0 shrink-0 text-right">
                  <span className="font-mono tabular-nums text-sm font-semibold text-slate-900">
                    {item.count}
                  </span>
                  <span className="text-xs text-slate-500 ml-1">стр.</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Content Gap Analysis */}
      <ContentGapPanel pages={pages} onInspectUrl={onInspectUrl} />

      {/* Competitor Benchmarking */}
      <CompetitorBenchmarkPanel pages={pages} />

      {/* Storage & History Cleanup Helper */}
      <DataCleanupHelper
        refreshSignal={storageRefreshSignal}
        onLocalCacheCleared={onLocalCacheCleared}
      />
    </div>
  );
}
