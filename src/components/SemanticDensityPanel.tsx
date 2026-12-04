import { useMemo, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  CheckCircle2,
} from 'lucide-react';
import { SECTION_LABELS } from '../data/targetUrls.ts';
import type {
  KeywordDensityItem,
  KeywordRiskStatus,
  PageAuditResult,
  PageSection,
} from '../types/audit.ts';
import { computeSemanticDensity } from '../utils/auditAnalytics.ts';

type ChartMetricMode = 'occurrences' | 'maxDensity';
type SectionScope = 'all' | PageSection;

interface SemanticDensityPanelProps {
  pages: PageAuditResult[];
  onInspectUrl: (url: string) => void;
}

const RISK_META: Record<
  KeywordRiskStatus,
  { label: string; textClass: string; barClass: string }
> = {
  stuffing: {
    label: 'Переспам',
    textClass: 'text-red-600',
    barClass: 'bg-red-600',
  },
  cannibalization: {
    label: 'Каннибализация',
    textClass: 'text-amber-600',
    barClass: 'bg-amber-500',
  },
  normal: {
    label: 'Норма',
    textClass: 'text-emerald-700',
    barClass: 'bg-blue-600',
  },
};

export function SemanticDensityPanel({
  pages,
  onInspectUrl,
}: SemanticDensityPanelProps) {
  const [sectionScope, setSectionScope] = useState<SectionScope>('all');
  const [metricMode, setMetricMode] = useState<ChartMetricMode>('occurrences');
  const [selectedStem, setSelectedStem] = useState<string | null>(null);

  const scopedPages = useMemo(() => {
    if (sectionScope === 'all') return pages;
    return pages.filter((p) => p.section === sectionScope);
  }, [pages, sectionScope]);

  const { items, totalWordsAnalyzed, scannedPagesCount } = useMemo(
    () => computeSemanticDensity(scopedPages, 10),
    [scopedPages],
  );

  const activeItem: KeywordDensityItem | null = useMemo(() => {
    if (items.length === 0) return null;
    if (selectedStem) {
      const found = items.find((it) => it.stem === selectedStem);
      if (found) return found;
    }
    return items[0];
  }, [items, selectedStem]);

  const maxMetricValue = useMemo(() => {
    if (items.length === 0) return 1;
    if (metricMode === 'occurrences') {
      return Math.max(...items.map((i) => i.totalOccurrences), 1);
    }
    return Math.max(...items.map((i) => i.maxPageDensityPct), 5);
  }, [items, metricMode]);

  const stuffingCount = items.filter((i) => i.riskStatus === 'stuffing').length;
  const cannibalCount = items.filter(
    (i) => i.riskStatus === 'cannibalization',
  ).length;

  return (
    <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
      {/* Header & Controls */}
      <div className="px-5 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-blue-600 shrink-0" />
            <h2 className="text-base font-semibold text-slate-900">
              Семантическая плотность (Топ-10 ключевых слов)
            </h2>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            {scannedPagesCount > 0
              ? `Проанализировано ${totalWordsAnalyzed.toLocaleString('ru-RU')} слов на ${scannedPagesCount} стр. · Риск переспама: ${stuffingCount} · Риск каннибализации: ${cannibalCount}`
              : 'Частотный анализ лемм по всем просканированным страницам для выявления переспама (>4%) и пересечения интентов'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* Section Scope Segmented Control */}
          <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-md">
            {(
              [
                ['all', 'Весь сайт'],
                ['services', 'Услуги'],
                ['articles', 'Статьи'],
                ['core', 'Основные'],
              ] as Array<[SectionScope, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setSectionScope(key)}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  sectionScope === key
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Metric Axis Switcher */}
          <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-md">
            <button
              type="button"
              onClick={() => setMetricMode('occurrences')}
              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                metricMode === 'occurrences'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Вхождения
            </button>
            <button
              type="button"
              onClick={() => setMetricMode('maxDensity')}
              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                metricMode === 'maxDensity'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Макс. плотность %
            </button>
          </div>
        </div>
      </div>

      {scannedPagesCount === 0 ? (
        <div className="p-8 text-center text-sm text-slate-500">
          Запустите сканирование страниц, чтобы извлечь ключевые слова и построить график семантической плотности.
        </div>
      ) : items.length === 0 ? (
        <div className="p-8 text-center text-sm text-slate-500">
          В выбранном разделе недостаточно текстовых данных для анализа.
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12">
          {/* Left: Horizontal Bar Chart */}
          <div className="xl:col-span-7 p-5 space-y-2">
            {/* Axis Header */}
            <div className="flex items-center justify-between text-[11px] font-medium text-slate-400 pb-1 border-b border-slate-100">
              <span>Ключевое слово (лемма)</span>
              <span>
                {metricMode === 'occurrences'
                  ? 'Вхождений / охват страниц'
                  : 'Пиковая плотность на стр. (порог 4.0%)'}
              </span>
            </div>

            <div className="relative space-y-1.5 pt-1">
              {items.map((item, index) => {
                const isSelected = activeItem?.stem === item.stem;
                const value =
                  metricMode === 'occurrences'
                    ? item.totalOccurrences
                    : item.maxPageDensityPct;
                const widthPct = Math.max(
                  4,
                  Math.min(100, Math.round((value / maxMetricValue) * 1000) / 10),
                );
                const thresholdPct =
                  metricMode === 'maxDensity'
                    ? Math.min(100, (4.0 / maxMetricValue) * 100)
                    : null;
                const meta = RISK_META[item.riskStatus];

                return (
                  <button
                    key={item.stem}
                    type="button"
                    onClick={() => setSelectedStem(item.stem)}
                    className={`w-full text-left px-3 py-2 rounded-md transition-colors cursor-pointer grid grid-cols-12 items-center gap-3 ${
                      isSelected
                        ? 'bg-blue-50/70 ring-1 ring-blue-200'
                        : 'hover:bg-slate-50'
                    }`}
                  >
                    {/* Rank + Keyword */}
                    <div className="col-span-4 sm:col-span-3 min-w-0 flex items-baseline gap-2">
                      <span className="font-mono tabular-nums text-[11px] text-slate-400 shrink-0">
                        {String(index + 1).padStart(2, '0')}
                      </span>
                      <span className="text-xs font-semibold text-slate-900 truncate">
                        {item.keyword}
                      </span>
                    </div>

                    {/* Bar Track */}
                    <div className="col-span-4 sm:col-span-5 relative h-5 bg-slate-100 rounded-sm overflow-hidden flex items-center">
                      <div
                        className={`h-full transition-all duration-300 ${meta.barClass}`}
                        style={{ width: `${widthPct}%` }}
                      />
                      {thresholdPct !== null && (
                        <div
                          title="Порог переспама 4.0%"
                          className="absolute top-0 bottom-0 w-px border-l border-dashed border-red-700/70 pointer-events-none"
                          style={{ left: `${thresholdPct}%` }}
                        />
                      )}
                    </div>

                    {/* Tabular Numbers & Risk Label */}
                    <div className="col-span-4 flex items-center justify-end gap-2.5 text-xs whitespace-nowrap">
                      <span className="font-mono tabular-nums font-semibold text-slate-900">
                        {metricMode === 'occurrences'
                          ? `${item.totalOccurrences}`
                          : `${item.maxPageDensityPct.toFixed(1)}%`}
                      </span>
                      <span className="hidden sm:inline font-mono tabular-nums text-[11px] text-slate-500">
                        {item.pagesCount} стр.
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 text-[11px] font-medium ${meta.textClass}`}
                      >
                        {item.riskStatus === 'stuffing' ? (
                          <AlertOctagon className="w-3 h-3 shrink-0" />
                        ) : item.riskStatus === 'cannibalization' ? (
                          <AlertTriangle className="w-3 h-3 shrink-0" />
                        ) : (
                          <CheckCircle2 className="w-3 h-3 shrink-0" />
                        )}
                        <span className="hidden md:inline">{meta.label}</span>
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Compact Legend */}
            <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center gap-x-5 gap-y-1 text-[11px] text-slate-500">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-red-600 inline-block" />
                Переспам (пик ≥ 4.0% на странице)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-amber-500 inline-block" />
                Каннибализация (≥ 25% страниц раздела)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-blue-600 inline-block" />
                Нормальное распределение
              </span>
            </div>
          </div>

          {/* Right: Drilldown for Selected Keyword */}
          <div className="xl:col-span-5 border-t xl:border-t-0 xl:border-l border-slate-200 p-5 flex flex-col justify-between bg-slate-50/40">
            {activeItem && (
              <div className="space-y-4">
                <div className="space-y-1">
                  <div className="text-xs text-slate-500 flex items-center gap-2 flex-wrap">
                    <span>Детализация ключа</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      Доля по сайту: {activeItem.siteDensityPct.toFixed(2)}%
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      Пик: {activeItem.maxPageDensityPct.toFixed(2)}%
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between gap-2">
                    <h3 className="text-lg font-bold text-slate-900">
                      «{activeItem.keyword}»
                    </h3>
                    <span
                      className={`text-xs font-semibold ${RISK_META[activeItem.riskStatus].textClass}`}
                    >
                      {RISK_META[activeItem.riskStatus].label}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600">
                    Словоформы: {activeItem.variants.join(', ')}
                  </p>
                </div>

                <div className="p-3 bg-white border border-slate-200 rounded-md text-xs text-slate-700 leading-relaxed">
                  {activeItem.riskExplanation}
                </div>

                <div className="space-y-2">
                  <div className="text-xs font-semibold text-slate-600">
                    Страницы с наибольшей концентрацией ({activeItem.pagesCount} всего)
                  </div>
                  <div className="bg-white border border-slate-200 rounded-md divide-y divide-slate-200">
                    {activeItem.topPages.map((pg) => (
                      <button
                        key={pg.url}
                        type="button"
                        onClick={() => onInspectUrl(pg.url)}
                        className="w-full text-left px-3 py-2.5 hover:bg-slate-50 transition-colors flex items-center justify-between gap-3 cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
                            <span>{SECTION_LABELS[pg.section]}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono truncate">{pg.path}</span>
                          </div>
                          <div className="text-xs font-medium text-slate-900 truncate">
                            {pg.title}
                          </div>
                        </div>

                        <div className="text-right shrink-0 flex items-center gap-2">
                          <div>
                            <div
                              className={`text-xs font-mono tabular-nums font-semibold ${
                                pg.wordCount >= 50 && pg.densityPct >= 4.0
                                  ? 'text-red-600'
                                  : 'text-slate-900'
                              }`}
                            >
                              {pg.densityPct.toFixed(2)}%
                            </div>
                            <div className="text-[11px] font-mono tabular-nums text-slate-500">
                              {pg.count} / {pg.wordCount} сл.
                            </div>
                          </div>
                          <ArrowUpRight className="w-3.5 h-3.5 text-slate-400" />
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
