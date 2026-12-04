import { useMemo, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Flame,
  LayoutGrid,
  List,
  Search,
} from 'lucide-react';
import { SECTION_LABELS } from '../data/targetUrls.ts';
import type {
  ConnectivityTier,
  PageAuditResult,
  PageLinkEquityNode,
  PageSection,
} from '../types/audit.ts';
import { computeLinkEquityDistribution } from '../utils/auditAnalytics.ts';

interface PageRankHeatmapProps {
  pages: PageAuditResult[];
  onInspectUrl: (url: string) => void;
}

type HeatmapViewMode = 'list' | 'grid';
type HeatmapFilter = 'all' | 'needs_links' | 'high_authority';
type HeatmapSort = 'rank_desc' | 'rank_asc' | 'inbound_asc';

type HeatLevel = 'high' | 'medium' | 'weak' | 'orphan';

function getHeatLevel(node: PageLinkEquityNode, maxScore: number): HeatLevel {
  if (node.tier === 'orphan') return 'orphan';
  if (node.tier === 'weak') return 'weak';
  const ratio = maxScore > 0 ? node.equityScore / maxScore : 0;
  if (ratio >= 0.45 || node.equityScore >= 1.25) return 'high';
  return 'medium';
}

const HEAT_STYLES: Record<
  HeatLevel,
  {
    label: string;
    barBg: string;
    tileBg: string;
    tileBorder: string;
    textAccent: string;
    dotColor: string;
  }
> = {
  high: {
    label: 'Высокий вес',
    barBg: 'bg-blue-600/14',
    tileBg: 'bg-blue-600 text-white',
    tileBorder: 'border-blue-700',
    textAccent: 'text-blue-700',
    dotColor: 'bg-blue-600',
  },
  medium: {
    label: 'Стабильный вес',
    barBg: 'bg-emerald-500/12',
    tileBg: 'bg-emerald-50 text-slate-900',
    tileBorder: 'border-emerald-300',
    textAccent: 'text-emerald-700',
    dotColor: 'bg-emerald-600',
  },
  weak: {
    label: 'Слабые связи',
    barBg: 'bg-amber-500/14',
    tileBg: 'bg-amber-50 text-slate-900',
    tileBorder: 'border-amber-300',
    textAccent: 'text-amber-700',
    dotColor: 'bg-amber-500',
  },
  orphan: {
    label: 'Изолирована (0 вх.)',
    barBg: 'bg-red-500/14',
    tileBg: 'bg-red-50 text-slate-900',
    tileBorder: 'border-red-300',
    textAccent: 'text-red-700',
    dotColor: 'bg-red-600',
  },
};

function TierIcon({ level }: { level: HeatLevel }) {
  if (level === 'orphan') {
    return <AlertOctagon className="w-3.5 h-3.5 text-red-600 shrink-0" />;
  }
  if (level === 'weak') {
    return <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />;
  }
  if (level === 'high') {
    return <Flame className="w-3.5 h-3.5 text-blue-600 shrink-0" />;
  }
  return <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />;
}

export function PageRankHeatmap({ pages, onInspectUrl }: PageRankHeatmapProps) {
  const [viewMode, setViewMode] = useState<HeatmapViewMode>('list');
  const [filterMode, setFilterMode] = useState<HeatmapFilter>('all');
  const [sectionFilter, setSectionFilter] = useState<PageSection | 'all'>('all');
  const [sortMode, setSortMode] = useState<HeatmapSort>('rank_desc');
  const [query, setQuery] = useState('');

  const distribution = useMemo(
    () => computeLinkEquityDistribution(pages),
    [pages],
  );

  const maxScore = useMemo(() => {
    if (distribution.nodes.length === 0) return 1;
    return Math.max(...distribution.nodes.map((n) => n.equityScore), 0.1);
  }, [distribution.nodes]);

  const highAuthorityUrls = useMemo(() => {
    const set = new Set<string>();
    for (const nd of distribution.nodes) {
      if (getHeatLevel(nd, maxScore) === 'high') {
        set.add(nd.url);
      }
    }
    return set;
  }, [distribution.nodes, maxScore]);

  const filteredNodes = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = distribution.nodes.filter((nd) => {
      if (sectionFilter !== 'all' && nd.section !== sectionFilter) return false;
      if (filterMode === 'needs_links' && nd.tier !== 'orphan' && nd.tier !== 'weak') {
        return false;
      }
      if (filterMode === 'high_authority' && !highAuthorityUrls.has(nd.url)) {
        return false;
      }
      if (
        q &&
        !nd.path.toLowerCase().includes(q) &&
        !nd.title.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortMode === 'rank_asc') {
        return a.equityScore - b.equityScore || a.inboundCount - b.inboundCount;
      }
      if (sortMode === 'inbound_asc') {
        return a.inboundCount - b.inboundCount || a.equityScore - b.equityScore;
      }
      return b.equityScore - a.equityScore;
    });
  }, [
    distribution.nodes,
    sectionFilter,
    filterMode,
    highAuthorityUrls,
    query,
    sortMode,
  ]);

  const needsLinksCount = distribution.orphanCount + distribution.weakCount;

  const groupedBySection = useMemo(() => {
    const order: PageSection[] = ['core', 'services', 'articles', 'photoalbums'];
    return order
      .map((sec) => ({
        section: sec,
        label: SECTION_LABELS[sec],
        items: filteredNodes.filter((n) => n.section === sec),
      }))
      .filter((g) => g.items.length > 0);
  }, [filteredNodes]);

  const getStatusLabel = (tier: ConnectivityTier, level: HeatLevel) => {
    if (tier === 'orphan') return 'Изолирована (0 вх.)';
    if (tier === 'weak') return 'Нужна перелинковка (1 вх.)';
    return HEAT_STYLES[level].label;
  };

  return (
    <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
      {/* Header & View Mode Switcher */}
      <div className="px-5 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Тепловая карта PageRank по страницам
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Наложение расчетного внутреннего веса (PageRank) на список страниц для поиска доноров веса и целей перелинковки
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="inline-flex border border-slate-200 rounded-md overflow-hidden">
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
                viewMode === 'list'
                  ? 'bg-slate-900 text-white'
                  : 'bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              Список со шкалой
            </button>
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium cursor-pointer transition-colors border-l border-slate-200 ${
                viewMode === 'grid'
                  ? 'bg-slate-900 text-white'
                  : 'bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              Матрица
            </button>
          </div>
        </div>
      </div>

      {distribution.nodes.length === 0 ? (
        <div className="p-8 text-center text-sm text-slate-500">
          Выполните сканирование страниц, чтобы рассчитать внутренний граф ссылок и отобразить тепловую карту PageRank.
        </div>
      ) : (
        <>
          {/* Filter & Legend Strip */}
          <div className="px-5 py-3 bg-slate-50/70 border-b border-slate-200 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setFilterMode('all')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                  filterMode === 'all'
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                Все ({distribution.nodes.length})
              </button>
              <button
                type="button"
                onClick={() => setFilterMode('needs_links')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                  filterMode === 'needs_links'
                    ? 'bg-amber-600 text-white border-amber-600'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-amber-50'
                }`}
              >
                Нужна перелинковка ({needsLinksCount})
              </button>
              <button
                type="button"
                onClick={() => setFilterMode('high_authority')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                  filterMode === 'high_authority'
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-blue-50'
                }`}
              >
                Лидеры веса ({highAuthorityUrls.size})
              </button>

              <select
                value={sectionFilter}
                onChange={(e) =>
                  setSectionFilter(e.target.value as PageSection | 'all')
                }
                aria-label="Фильтр по разделу"
                className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md focus:outline-none focus:border-blue-600"
              >
                <option value="all">Все разделы</option>
                <option value="core">{SECTION_LABELS.core}</option>
                <option value="services">{SECTION_LABELS.services}</option>
                <option value="articles">{SECTION_LABELS.articles}</option>
                <option value="photoalbums">{SECTION_LABELS.photoalbums}</option>
              </select>

              <select
                value={sortMode}
                onChange={(e) => setSortMode(e.target.value as HeatmapSort)}
                aria-label="Сортировка"
                className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md focus:outline-none focus:border-blue-600"
              >
                <option value="rank_desc">По убыванию PageRank</option>
                <option value="rank_asc">Сначала низкий PageRank</option>
                <option value="inbound_asc">Сначала минимум входящих</option>
              </select>
            </div>

            <div className="relative w-full xl:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Поиск по URL или H1..."
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:border-blue-600"
              />
            </div>
          </div>

          {/* Explicit Legend (color + icon + text) */}
          <div className="px-5 py-2.5 border-b border-slate-200 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-slate-600">
            <span className="font-medium text-slate-700">Шкала PageRank:</span>
            <span className="inline-flex items-center gap-1.5">
              <Flame className="w-3.5 h-3.5 text-blue-600" />
              Высокий авторитет (донор веса)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              Сбалансированная связность
            </span>
            <span className="inline-flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
              Слабые связи (1 вх. ссылка)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <AlertOctagon className="w-3.5 h-3.5 text-red-600" />
              Изолированная (0 вх. ссылок)
            </span>
          </div>

          {filteredNodes.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              По заданным фильтрам страницы не найдены.
            </div>
          ) : viewMode === 'list' ? (
            <div className="divide-y divide-slate-200 max-h-[520px] overflow-y-auto">
              {filteredNodes.map((node) => {
                const level = getHeatLevel(node, maxScore);
                const styles = HEAT_STYLES[level];
                const barWidthPct = Math.max(
                  Math.round((node.equityScore / maxScore) * 100),
                  node.tier === 'orphan' ? 4 : 6,
                );

                return (
                  <button
                    key={node.url}
                    type="button"
                    onClick={() => onInspectUrl(node.url)}
                    className="relative w-full text-left px-5 py-3 hover:bg-slate-50/70 transition-colors cursor-pointer group block overflow-hidden"
                  >
                    {/* Proportional PageRank thermal bar overlay */}
                    <div
                      className={`absolute inset-y-0 left-0 pointer-events-none transition-all duration-300 ${styles.barBg}`}
                      style={{ width: `${barWidthPct}%` }}
                    />

                    <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 min-w-0">
                          <TierIcon level={level} />
                          <span className="text-sm font-medium text-slate-900 truncate">
                            {node.title}
                          </span>
                          <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
                        </div>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 pl-5.5 mt-0.5 text-xs text-slate-500">
                          <span className="font-mono truncate max-w-md">
                            {node.path}
                          </span>
                          <span className="text-slate-300">·</span>
                          <span>{SECTION_LABELS[node.section]}</span>
                          <span className="text-slate-300">·</span>
                          <span className={`font-medium ${styles.textAccent}`}>
                            {getStatusLabel(node.tier, level)}
                          </span>
                        </div>
                      </div>

                      <div className="pl-5.5 md:pl-0 flex items-center gap-5 shrink-0 font-mono tabular-nums text-xs">
                        <div className="text-right">
                          <div className="text-slate-400">Вх. / Исх.</div>
                          <div className="font-semibold text-slate-900">
                            {node.inboundCount} / {node.outboundCount}
                          </div>
                        </div>
                        <div className="text-right w-20">
                          <div className="text-slate-400">PageRank</div>
                          <div className={`font-bold text-sm ${styles.textAccent}`}>
                            {node.equityScore.toFixed(2)}
                          </div>
                        </div>
                        <div className="text-right w-14">
                          <div className="text-slate-400">Доля</div>
                          <div className="font-semibold text-slate-700">
                            {node.equitySharePct.toFixed(2)}%
                          </div>
                        </div>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="p-5 space-y-6 max-h-[560px] overflow-y-auto">
              {groupedBySection.map((group) => (
                <div key={group.section} className="space-y-2.5">
                  <div className="flex items-center justify-between text-xs border-b border-slate-200 pb-1.5">
                    <span className="font-semibold text-slate-900">
                      {group.label}
                    </span>
                    <span className="font-mono tabular-nums text-slate-500">
                      {group.items.length} стр.
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6 gap-2.5">
                    {group.items.map((node) => {
                      const level = getHeatLevel(node, maxScore);
                      const styles = HEAT_STYLES[level];
                      const slug =
                        node.path === '/'
                          ? 'Главная (/)'
                          : node.path.split('/').filter(Boolean).pop() ?? node.path;

                      return (
                        <button
                          key={node.url}
                          type="button"
                          onClick={() => onInspectUrl(node.url)}
                          title={`${node.title}\n${node.path}\nPageRank: ${node.equityScore.toFixed(2)} (${node.equitySharePct.toFixed(2)}%)\nВходящих ссылок: ${node.inboundCount}`}
                          className={`text-left p-2.5 rounded-md border transition-transform hover:-translate-y-0.5 cursor-pointer ${styles.tileBg} ${styles.tileBorder}`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-mono tabular-nums text-sm font-bold">
                              {node.equityScore.toFixed(2)}
                            </span>
                            <span
                              className={`text-[11px] font-mono tabular-nums ${
                                level === 'high' ? 'text-blue-100' : 'text-slate-600'
                              }`}
                            >
                              {node.inboundCount} вх.
                            </span>
                          </div>
                          <div
                            className={`mt-1.5 text-xs font-medium truncate ${
                              level === 'high' ? 'text-white' : 'text-slate-900'
                            }`}
                          >
                            {slug}
                          </div>
                          <div
                            className={`mt-0.5 text-[11px] truncate ${
                              level === 'high' ? 'text-blue-100' : 'text-slate-600'
                            }`}
                          >
                            {node.equitySharePct.toFixed(2)}% доли
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </section>
  );
}
