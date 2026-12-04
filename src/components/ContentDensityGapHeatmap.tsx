import { useMemo, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Flame,
  Layers,
} from 'lucide-react';
import { SECTION_LABELS } from '../data/targetUrls.ts';
import type {
  ContentDensityTier,
  PageAuditResult,
  PageContentDensityItem,
  PageSection,
} from '../types/audit.ts';
import { computeContentDensityGaps } from '../utils/auditAnalytics.ts';

interface ContentDensityGapHeatmapProps {
  pages: PageAuditResult[];
  onInspectUrl: (url: string) => void;
}

type TierFilter = 'all' | 'gaps' | 'critical';

function getHeatCellClasses(score: number): {
  bg: string;
  text: string;
  border: string;
} {
  if (score < 40) {
    return {
      bg: 'bg-red-500/18',
      text: 'text-red-900',
      border: 'border-red-300',
    };
  }
  if (score < 70) {
    return {
      bg: 'bg-amber-400/22',
      text: 'text-amber-950',
      border: 'border-amber-300',
    };
  }
  if (score < 90) {
    return {
      bg: 'bg-emerald-500/18',
      text: 'text-emerald-950',
      border: 'border-emerald-300',
    };
  }
  return {
    bg: 'bg-blue-600/18',
    text: 'text-blue-950',
    border: 'border-blue-300',
  };
}

function getTileClasses(
  tier: ContentDensityTier,
  isSelected: boolean,
): string {
  const ring = isSelected ? 'ring-2 ring-slate-900 ring-offset-1' : '';
  if (tier === 'critical_gap') {
    return `bg-red-100/90 hover:bg-red-200/80 border-red-300 text-red-950 ${ring}`;
  }
  if (tier === 'deficit') {
    return `bg-amber-100/85 hover:bg-amber-200/80 border-amber-300 text-amber-950 ${ring}`;
  }
  if (tier === 'optimal') {
    return `bg-emerald-100/80 hover:bg-emerald-200/75 border-emerald-300 text-emerald-950 ${ring}`;
  }
  return `bg-blue-600 hover:bg-blue-700 border-blue-700 text-white ${ring}`;
}

function getTierLabel(tier: ContentDensityTier): string {
  switch (tier) {
    case 'critical_gap':
      return 'Критический пробел';
    case 'deficit':
      return 'Дефицит глубины';
    case 'optimal':
      return 'Оптимально';
    case 'rich':
      return 'Насыщенный контент';
  }
}

export function ContentDensityGapHeatmap({
  pages,
  onInspectUrl,
}: ContentDensityGapHeatmapProps) {
  const [sectionFilter, setSectionFilter] = useState<PageSection | 'all'>('all');
  const [tierFilter, setTierFilter] = useState<TierFilter>('all');
  const [selectedPageUrl, setSelectedPageUrl] = useState<string | null>(null);

  const summary = useMemo(() => computeContentDensityGaps(pages), [pages]);

  const filteredPages = useMemo(() => {
    return summary.pages.filter((p) => {
      if (sectionFilter !== 'all' && p.section !== sectionFilter) return false;
      if (
        tierFilter === 'gaps' &&
        p.tier !== 'critical_gap' &&
        p.tier !== 'deficit'
      ) {
        return false;
      }
      if (tierFilter === 'critical' && p.tier !== 'critical_gap') {
        return false;
      }
      return true;
    });
  }, [summary.pages, sectionFilter, tierFilter]);

  const groupedSections = useMemo(() => {
    const order: PageSection[] = ['core', 'services', 'articles', 'photoalbums'];
    return order
      .filter((sec) => sectionFilter === 'all' || sec === sectionFilter)
      .map((sec) => ({
        section: sec,
        items: filteredPages.filter((p) => p.section === sec),
      }))
      .filter((g) => g.items.length > 0);
  }, [filteredPages, sectionFilter]);

  const activePage: PageContentDensityItem | null = useMemo(() => {
    if (filteredPages.length === 0) return null;
    if (selectedPageUrl) {
      const found = filteredPages.find((p) => p.url === selectedPageUrl);
      if (found) return found;
    }
    return filteredPages[0];
  }, [filteredPages, selectedPageUrl]);

  return (
    <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
      {/* Header */}
      <div className="px-5 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="p-2 rounded-md bg-amber-50 text-amber-700 shrink-0 mt-0.5">
            <Flame className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Тепловая карта пробелов плотности контента по разделам
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Сопоставление объёма текста, доли полезного текста к HTML, структуры H2–H3 и терминологической насыщенности для выявления слабых страниц
            </p>
          </div>
        </div>

        {/* Heat Intensity Legend (Zero-pill inline legend) */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-slate-600 shrink-0">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-xs bg-red-200 border border-red-300" />
            0–39% Критический пробел
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-xs bg-amber-200 border border-amber-300" />
            40–69% Дефицит
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-xs bg-emerald-200 border border-emerald-300" />
            70–89% Норма
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-xs bg-blue-600 border border-blue-700" />
            90–100% Насыщено
          </span>
        </div>
      </div>

      {summary.totalScanned === 0 ? (
        <div className="p-8 text-center text-sm text-slate-500">
          Запустите сканирование страниц, чтобы построить тепловую карту плотности контента и выявить разделы с недостаточной глубиной текста.
        </div>
      ) : (
        <div className="p-5 space-y-6">
          {/* Summary KPI Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="border border-slate-200 rounded-md px-4 py-3 bg-slate-50/50">
              <div className="text-xs text-slate-500">
                Средний индекс плотности контента
              </div>
              <div className="mt-1 flex items-baseline justify-between">
                <span className="text-xl font-bold font-mono tabular-nums text-slate-900">
                  {summary.avgOverallScore} / 100
                </span>
                <span className="text-xs font-mono tabular-nums text-slate-500">
                  по {summary.totalScanned} стр.
                </span>
              </div>
            </div>

            <div className="border border-slate-200 rounded-md px-4 py-3 bg-slate-50/50">
              <div className="text-xs text-slate-500">
                Страниц с пробелами плотности
              </div>
              <div className="mt-1 flex items-baseline justify-between">
                <span className="text-xl font-bold font-mono tabular-nums text-amber-700">
                  {summary.totalGapPages} стр.
                </span>
                <span className="text-xs font-mono tabular-nums text-red-600 font-medium">
                  критических: {summary.totalCriticalGapPages}
                </span>
              </div>
            </div>

            <div className="border border-slate-200 rounded-md px-4 py-3 bg-slate-50/50">
              <div className="text-xs text-slate-500">
                Приоритетный раздел для доработки
              </div>
              <div className="mt-1 flex items-baseline justify-between gap-2">
                <span className="text-sm font-semibold text-slate-900 truncate">
                  {summary.weakestSection
                    ? SECTION_LABELS[summary.weakestSection]
                    : '—'}
                </span>
                {summary.weakestSection && (
                  <button
                    type="button"
                    onClick={() => {
                      setSectionFilter(summary.weakestSection!);
                      setTierFilter('gaps');
                    }}
                    className="text-xs font-medium text-blue-600 hover:text-blue-700 shrink-0 cursor-pointer"
                  >
                    Показать пробелы
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Level 1: Section x Dimension Matrix Heatmap */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900">
                Матрица плотности по разделам (клик по строке фильтрует карту страниц)
              </h3>
              {sectionFilter !== 'all' && (
                <button
                  type="button"
                  onClick={() => setSectionFilter('all')}
                  className="text-xs font-medium text-blue-600 hover:underline cursor-pointer"
                >
                  Показать все разделы
                </button>
              )}
            </div>

            <div className="overflow-x-auto border border-slate-200 rounded-md">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-700 font-semibold">
                    <th className="py-2.5 px-4">Раздел сайта</th>
                    <th className="py-2.5 px-3 text-center">
                      Объём текста
                      <div className="text-[10px] font-normal text-slate-500">
                        % от целевой глубины
                      </div>
                    </th>
                    <th className="py-2.5 px-3 text-center">
                      Текст / HTML
                      <div className="text-[10px] font-normal text-slate-500">
                        индекс чистоты
                      </div>
                    </th>
                    <th className="py-2.5 px-3 text-center">
                      Структура
                      <div className="text-[10px] font-normal text-slate-500">
                        H2–H3, списки, таблицы
                      </div>
                    </th>
                    <th className="py-2.5 px-3 text-center">
                      Семантика
                      <div className="text-[10px] font-normal text-slate-500">
                        словарное разнообразие
                      </div>
                    </th>
                    <th className="py-2.5 px-3 text-center">Итоговый индекс</th>
                    <th className="py-2.5 px-4 text-right">Страниц с дефицитом</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {summary.sections.map((row) => {
                    const isSelected = sectionFilter === row.section;
                    const wordCell = getHeatCellClasses(row.wordDepthPct);
                    const ratioCell = getHeatCellClasses(row.textRatioPctScore);
                    const structCell = getHeatCellClasses(row.avgStructureScore);
                    const semCell = getHeatCellClasses(row.avgSemanticScore);
                    const totalCell = getHeatCellClasses(row.overallScore);

                    return (
                      <tr
                        key={row.section}
                        onClick={() =>
                          setSectionFilter(isSelected ? 'all' : row.section)
                        }
                        className={`cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-blue-50/40'
                            : 'hover:bg-slate-50/70'
                        }`}
                      >
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900">
                            {SECTION_LABELS[row.section]}
                          </div>
                          <div className="text-[11px] font-mono tabular-nums text-slate-500">
                            {row.pagesCount} стр. · цель {row.targetWords} сл.
                          </div>
                        </td>

                        <td className="py-2 px-2">
                          <div
                            className={`rounded px-2.5 py-1.5 text-center border ${wordCell.bg} ${wordCell.border} ${wordCell.text}`}
                          >
                            <div className="font-mono tabular-nums font-bold">
                              {row.wordDepthPct}%
                            </div>
                            <div className="text-[10px] font-mono tabular-nums opacity-85">
                              ср. {row.avgWordCount} сл.
                            </div>
                          </div>
                        </td>

                        <td className="py-2 px-2">
                          <div
                            className={`rounded px-2.5 py-1.5 text-center border ${ratioCell.bg} ${ratioCell.border} ${ratioCell.text}`}
                          >
                            <div className="font-mono tabular-nums font-bold">
                              {row.textRatioPctScore}%
                            </div>
                            <div className="text-[10px] font-mono tabular-nums opacity-85">
                              {row.avgTextToHtmlRatio}% кода
                            </div>
                          </div>
                        </td>

                        <td className="py-2 px-2">
                          <div
                            className={`rounded px-2.5 py-1.5 text-center border ${structCell.bg} ${structCell.border} ${structCell.text}`}
                          >
                            <div className="font-mono tabular-nums font-bold">
                              {row.avgStructureScore}%
                            </div>
                            <div className="text-[10px] opacity-85">индекс</div>
                          </div>
                        </td>

                        <td className="py-2 px-2">
                          <div
                            className={`rounded px-2.5 py-1.5 text-center border ${semCell.bg} ${semCell.border} ${semCell.text}`}
                          >
                            <div className="font-mono tabular-nums font-bold">
                              {row.avgSemanticScore}%
                            </div>
                            <div className="text-[10px] opacity-85">термины</div>
                          </div>
                        </td>

                        <td className="py-2 px-2">
                          <div
                            className={`rounded px-2.5 py-1.5 text-center border ${totalCell.bg} ${totalCell.border} ${totalCell.text}`}
                          >
                            <div className="font-mono tabular-nums font-bold">
                              {row.overallScore} / 100
                            </div>
                          </div>
                        </td>

                        <td className="py-3 px-4 text-right font-mono tabular-nums">
                          <div
                            className={
                              row.gapPagesCount > 0
                                ? 'font-semibold text-red-600'
                                : 'font-semibold text-emerald-700'
                            }
                          >
                            {row.gapPagesCount} из {row.pagesCount} ({row.gapSharePct}%)
                          </div>
                          {row.criticalGapCount > 0 && (
                            <div className="text-[11px] text-red-600">
                              крит. пробел: {row.criticalGapCount}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Level 2: Page-by-Page Tile Heatmap */}
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-slate-600" />
                <h3 className="text-sm font-semibold text-slate-900">
                  Карта страниц по разделам (от самых тонких к насыщенным)
                </h3>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
                  {(
                    [
                      { id: 'all', label: 'Все разделы' },
                      { id: 'core', label: 'Основные' },
                      { id: 'services', label: 'Услуги' },
                      { id: 'articles', label: 'Статьи' },
                      { id: 'photoalbums', label: 'Фото' },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setSectionFilter(item.id)}
                      className={`px-2 py-1 text-xs font-medium rounded transition-colors cursor-pointer ${
                        sectionFilter === item.id
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
                  {(
                    [
                      { id: 'all', label: 'Все' },
                      { id: 'gaps', label: 'Дефицит' },
                      { id: 'critical', label: 'Критично' },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setTierFilter(f.id)}
                      className={`px-2 py-1 text-xs font-medium rounded transition-colors cursor-pointer ${
                        tierFilter === f.id
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {groupedSections.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-md">
                В выбранном фильтре нет страниц с пробелами плотности контента.
              </div>
            ) : (
              <div className="space-y-4">
                {groupedSections.map((group) => (
                  <div key={group.section} className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-800">
                        {SECTION_LABELS[group.section]}
                      </span>
                      <span className="font-mono tabular-nums text-slate-500">
                        {group.items.length} стр.
                      </span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2">
                      {group.items.map((item) => {
                        const isSelected = activePage?.url === item.url;
                        const slug =
                          item.path === '/'
                            ? '/'
                            : item.path.split('/').filter(Boolean).pop() ??
                              item.path;

                        return (
                          <button
                            key={item.url}
                            type="button"
                            onClick={() => setSelectedPageUrl(item.url)}
                            title={`${item.path} — индекс плотности ${item.overallDensityScore}/100 (${item.wordCount} сл.)`}
                            className={`text-left p-2.5 rounded border transition-all cursor-pointer ${getTileClasses(
                              item.tier,
                              isSelected,
                            )}`}
                          >
                            <div className="flex items-baseline justify-between gap-1">
                              <span className="font-mono tabular-nums text-sm font-bold">
                                {item.overallDensityScore}
                              </span>
                              <span className="text-[10px] font-mono tabular-nums opacity-80">
                                {item.wordCount} сл.
                              </span>
                            </div>
                            <div className="mt-1 text-[11px] font-mono truncate opacity-90">
                              {slug}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Selected Page Density Drilldown */}
            {activePage && (
              <div className="border border-slate-200 rounded-md p-4 bg-slate-50/70 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                      {activePage.tier === 'critical_gap' ? (
                        <AlertOctagon className="w-3.5 h-3.5 text-red-600 shrink-0" />
                      ) : activePage.tier === 'deficit' ? (
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      )}
                      <span className="font-semibold text-slate-900">
                        {getTierLabel(activePage.tier)}
                      </span>
                      <span className="text-slate-300">·</span>
                      <span className="font-mono text-slate-600 truncate">
                        {activePage.path}
                      </span>
                      <span className="text-slate-300">·</span>
                      <span className="text-slate-500">
                        {SECTION_LABELS[activePage.section]}
                      </span>
                    </div>
                    <div className="text-sm font-semibold text-slate-900 truncate">
                      {activePage.title}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onInspectUrl(activePage.url)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Открыть в инспекторе
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  <div className="bg-white border border-slate-200 rounded px-3 py-2">
                    <div className="text-slate-500">Объём vs цель</div>
                    <div className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                      {activePage.wordCount} / {activePage.targetWords} сл.
                    </div>
                  </div>
                  <div className="bg-white border border-slate-200 rounded px-3 py-2">
                    <div className="text-slate-500">Текст / HTML</div>
                    <div className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                      {activePage.textToHtmlRatio}%
                    </div>
                  </div>
                  <div className="bg-white border border-slate-200 rounded px-3 py-2">
                    <div className="text-slate-500">Структура блоков</div>
                    <div className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                      H2–H3: {activePage.h2h3Count} · Списки: {activePage.listCount}
                    </div>
                  </div>
                  <div className="bg-white border border-slate-200 rounded px-3 py-2">
                    <div className="text-slate-500">Семантика / Индекс</div>
                    <div className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                      {activePage.semanticScore}% · Итог {activePage.overallDensityScore}/100
                    </div>
                  </div>
                </div>

                <p className="text-xs text-slate-700">
                  <strong className="text-slate-900">Рекомендация:</strong>{' '}
                  {activePage.recommendation}
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
