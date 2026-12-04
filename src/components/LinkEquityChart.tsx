import { useEffect, useMemo, useRef, useState } from 'react';
import * as d3 from 'd3';
import {
  AlertOctagon,
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  GitFork,
} from 'lucide-react';
import { SECTION_LABELS } from '../data/targetUrls.ts';
import type {
  ConnectivityTier,
  PageAuditResult,
  PageLinkEquityNode,
  PageSection,
  SectionLinkFlow,
} from '../types/audit.ts';
import { computeLinkEquityDistribution } from '../utils/auditAnalytics.ts';

type EquityChartMode = 'flows' | 'scatter';
type TableFilter = 'attention' | 'orphan' | 'weak' | 'top';

interface LinkEquityChartProps {
  pages: PageAuditResult[];
  onInspectUrl: (url: string) => void;
}

const SECTION_COLORS: Record<PageSection, string> = {
  core: '#0F172A',
  services: '#2563EB',
  articles: '#0D9488',
  photoalbums: '#64748B',
};

const TIER_COLORS: Record<ConnectivityTier, string> = {
  orphan: '#DC2626',
  weak: '#D97706',
  healthy: '#2563EB',
};

const SECTION_ORDER: PageSection[] = ['core', 'services', 'articles', 'photoalbums'];

export function LinkEquityChart({ pages, onInspectUrl }: LinkEquityChartProps) {
  const [chartMode, setChartMode] = useState<EquityChartMode>('flows');
  const [tableFilter, setTableFilter] = useState<TableFilter>('attention');
  const [selectedSection, setSelectedSection] = useState<PageSection | 'all'>('all');
  const [hoveredFlow, setHoveredFlow] = useState<SectionLinkFlow | null>(null);
  const [hoveredNode, setHoveredNode] = useState<{
    node: PageLinkEquityNode;
    x: number;
    y: number;
  } | null>(null);

  const svgRef = useRef<SVGSVGElement | null>(null);

  const distribution = useMemo(() => computeLinkEquityDistribution(pages), [pages]);

  // Render D3 visualization
  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl || distribution.nodes.length === 0) return;

    const svg = d3.select(svgEl);
    svg.selectAll('*').remove();

    const width = 820;
    const height = 340;

    svg
      .attr('viewBox', `0 0 ${width} ${height}`)
      .attr('preserveAspectRatio', 'xMidYMid meet');

    if (chartMode === 'flows') {
      const margin = { top: 34, right: 175, bottom: 20, left: 175 };
      const innerH = height - margin.top - margin.bottom;
      const colLeftX = margin.left;
      const colRightX = width - margin.right;
      const nodeWidth = 14;
      const nodeGap = 14;

      // Column headings
      svg
        .append('text')
        .attr('x', colLeftX + nodeWidth)
        .attr('y', 18)
        .attr('text-anchor', 'end')
        .attr('fill', '#64748B')
        .attr('font-size', 11)
        .attr('font-weight', 600)
        .text('Исходящий вес (откуда)');

      svg
        .append('text')
        .attr('x', colRightX)
        .attr('y', 18)
        .attr('text-anchor', 'start')
        .attr('fill', '#64748B')
        .attr('font-size', 11)
        .attr('font-weight', 600)
        .text('Входящий вес (куда)');

      const totalLinks = Math.max(distribution.totalInternalLinks, 1);
      const availableH = innerH - nodeGap * (SECTION_ORDER.length - 1);

      const leftTotals = new Map<PageSection, number>();
      const rightTotals = new Map<PageSection, number>();
      for (const s of SECTION_ORDER) {
        leftTotals.set(s, 0);
        rightTotals.set(s, 0);
      }
      for (const f of distribution.flows) {
        leftTotals.set(f.source, (leftTotals.get(f.source) ?? 0) + f.linkCount);
        rightTotals.set(f.target, (rightTotals.get(f.target) ?? 0) + f.linkCount);
      }

      const computeColumnPositions = (totals: Map<PageSection, number>) => {
        const minNodeH = 18;
        const rawHeights = SECTION_ORDER.map((sec) => {
          const val = totals.get(sec) ?? 0;
          return Math.max(minNodeH, (val / totalLinks) * availableH);
        });
        const sumRaw = rawHeights.reduce((a, b) => a + b, 0) || 1;
        const scaleFactor = availableH / sumRaw;

        const pos = new Map<PageSection, { y: number; h: number }>();
        let cursor = margin.top;
        SECTION_ORDER.forEach((sec, idx) => {
          const h = rawHeights[idx] * scaleFactor;
          pos.set(sec, { y: cursor, h });
          cursor += h + nodeGap;
        });
        return pos;
      };

      const leftPos = computeColumnPositions(leftTotals);
      const rightPos = computeColumnPositions(rightTotals);

      const leftOffset = new Map<PageSection, number>();
      const rightOffset = new Map<PageSection, number>();
      SECTION_ORDER.forEach((s) => {
        leftOffset.set(s, leftPos.get(s)?.y ?? margin.top);
        rightOffset.set(s, rightPos.get(s)?.y ?? margin.top);
      });

      const linkGen = d3
        .linkHorizontal<
          { source: [number, number]; target: [number, number] },
          [number, number]
        >()
        .x((d) => d[0])
        .y((d) => d[1]);

      const flowsGroup = svg.append('g').attr('class', 'flows');

      // Sort flows so bigger ribbons draw cleanly underneath smaller highlights
      const sortedFlows = [...distribution.flows].sort(
        (a, b) => b.linkCount - a.linkCount,
      );

      for (const flow of sortedFlows) {
        const lBox = leftPos.get(flow.source);
        const rBox = rightPos.get(flow.target);
        if (!lBox || !rBox) continue;

        const lTotal = Math.max(leftTotals.get(flow.source) ?? 1, 1);
        const rTotal = Math.max(rightTotals.get(flow.target) ?? 1, 1);

        const srcThickness = Math.max(2, (flow.linkCount / lTotal) * lBox.h);
        const dstThickness = Math.max(2, (flow.linkCount / rTotal) * rBox.h);
        const strokeW = Math.max(2.5, (srcThickness + dstThickness) / 2);

        const y0 = (leftOffset.get(flow.source) ?? lBox.y) + srcThickness / 2;
        const y1 = (rightOffset.get(flow.target) ?? rBox.y) + dstThickness / 2;

        leftOffset.set(
          flow.source,
          (leftOffset.get(flow.source) ?? lBox.y) + srcThickness,
        );
        rightOffset.set(
          flow.target,
          (rightOffset.get(flow.target) ?? rBox.y) + dstThickness,
        );

        const isHighlighted =
          hoveredFlow !== null &&
          hoveredFlow.source === flow.source &&
          hoveredFlow.target === flow.target;
        const isSectionHighlighted =
          selectedSection !== 'all' &&
          (flow.source === selectedSection || flow.target === selectedSection);

        let opacity = 0.28;
        if (hoveredFlow) {
          opacity = isHighlighted ? 0.85 : 0.08;
        } else if (selectedSection !== 'all') {
          opacity = isSectionHighlighted ? 0.65 : 0.08;
        }

        flowsGroup
          .append('path')
          .attr(
            'd',
            linkGen({
              source: [colLeftX + nodeWidth, y0],
              target: [colRightX, y1],
            }) ?? '',
          )
          .attr('fill', 'none')
          .attr('stroke', SECTION_COLORS[flow.source])
          .attr('stroke-width', strokeW)
          .attr('stroke-opacity', opacity)
          .style('cursor', 'pointer')
          .style('transition', 'stroke-opacity 150ms ease')
          .on('mouseenter', () => setHoveredFlow(flow))
          .on('mouseleave', () => setHoveredFlow(null));
      }

      // Draw Left & Right Section Bars + Labels
      const summaryBySec = new Map(
        distribution.sections.map((s) => [s.section, s]),
      );

      for (const sec of SECTION_ORDER) {
        const lBox = leftPos.get(sec);
        const rBox = rightPos.get(sec);
        const secSummary = summaryBySec.get(sec);
        if (!lBox || !rBox || !secSummary) continue;

        // Left Node
        const leftGroup = svg
          .append('g')
          .style('cursor', 'pointer')
          .on('click', () =>
            setSelectedSection((prev) => (prev === sec ? 'all' : sec)),
          );

        leftGroup
          .append('rect')
          .attr('x', colLeftX)
          .attr('y', lBox.y)
          .attr('width', nodeWidth)
          .attr('height', lBox.h)
          .attr('rx', 2)
          .attr('fill', SECTION_COLORS[sec])
          .attr(
            'opacity',
            selectedSection === 'all' || selectedSection === sec ? 1 : 0.35,
          );

        leftGroup
          .append('text')
          .attr('x', colLeftX - 10)
          .attr('y', lBox.y + lBox.h / 2 - 4)
          .attr('text-anchor', 'end')
          .attr('fill', '#0F172A')
          .attr('font-size', 12)
          .attr('font-weight', 600)
          .text(SECTION_LABELS[sec]);

        leftGroup
          .append('text')
          .attr('x', colLeftX - 10)
          .attr('y', lBox.y + lBox.h / 2 + 11)
          .attr('text-anchor', 'end')
          .attr('fill', '#64748B')
          .attr('font-size', 11)
          .attr('font-family', 'JetBrains Mono, monospace')
          .text(`${secSummary.outboundLinks} исх. ссыл.`);

        // Right Node
        const rightGroup = svg
          .append('g')
          .style('cursor', 'pointer')
          .on('click', () =>
            setSelectedSection((prev) => (prev === sec ? 'all' : sec)),
          );

        rightGroup
          .append('rect')
          .attr('x', colRightX)
          .attr('y', rBox.y)
          .attr('width', nodeWidth)
          .attr('height', rBox.h)
          .attr('rx', 2)
          .attr('fill', SECTION_COLORS[sec])
          .attr(
            'opacity',
            selectedSection === 'all' || selectedSection === sec ? 1 : 0.35,
          );

        rightGroup
          .append('text')
          .attr('x', colRightX + nodeWidth + 10)
          .attr('y', rBox.y + rBox.h / 2 - 4)
          .attr('text-anchor', 'start')
          .attr('fill', '#0F172A')
          .attr('font-size', 12)
          .attr('font-weight', 600)
          .text(`${SECTION_LABELS[sec]} (${secSummary.totalEquityPct.toFixed(1)}%)`);

        rightGroup
          .append('text')
          .attr('x', colRightX + nodeWidth + 10)
          .attr('y', rBox.y + rBox.h / 2 + 11)
          .attr('text-anchor', 'start')
          .attr('fill', secSummary.orphanCount > 0 ? '#DC2626' : '#64748B')
          .attr('font-size', 11)
          .attr('font-family', 'JetBrains Mono, monospace')
          .text(
            `${secSummary.inboundLinks} вх. · изол: ${secSummary.orphanCount}`,
          );
      }
    } else {
      // Scatter Mode: Inbound Links (X) vs Internal Link Equity % (Y)
      const margin = { top: 24, right: 28, bottom: 44, left: 56 };
      const innerW = width - margin.left - margin.right;
      const innerH = height - margin.top - margin.bottom;

      const filteredNodes =
        selectedSection === 'all'
          ? distribution.nodes
          : distribution.nodes.filter((nd) => nd.section === selectedSection);

      const maxInbound = Math.max(
        d3.max(filteredNodes, (d) => d.inboundCount) ?? 4,
        4,
      );
      const maxEquity = Math.max(
        d3.max(filteredNodes, (d) => d.equitySharePct) ?? 5,
        2,
      );
      const maxOutbound = Math.max(
        d3.max(filteredNodes, (d) => d.outboundCount) ?? 5,
        1,
      );

      const xScale = d3
        .scaleLinear()
        .domain([-0.4, maxInbound + 0.6])
        .range([0, innerW]);

      const yScale = d3
        .scaleLinear()
        .domain([0, maxEquity * 1.12])
        .range([innerH, 0]);

      const rScale = d3.scaleSqrt().domain([0, maxOutbound]).range([4.5, 13]);

      const g = svg
        .append('g')
        .attr('transform', `translate(${margin.left},${margin.top})`);

      // Highlight Orphan (0 inbound) and Weak (1 inbound) vertical zones
      const xOrphanStart = xScale(-0.4);
      const xOrphanEnd = xScale(0.45);
      g.append('rect')
        .attr('x', xOrphanStart)
        .attr('y', 0)
        .attr('width', Math.max(0, xOrphanEnd - xOrphanStart))
        .attr('height', innerH)
        .attr('fill', '#FEE2E2')
        .attr('opacity', 0.45);

      const xWeakStart = xScale(0.55);
      const xWeakEnd = xScale(1.45);
      g.append('rect')
        .attr('x', xWeakStart)
        .attr('y', 0)
        .attr('width', Math.max(0, xWeakEnd - xWeakStart))
        .attr('height', innerH)
        .attr('fill', '#FEF3C7')
        .attr('opacity', 0.45);

      g.append('text')
        .attr('x', xScale(0))
        .attr('y', 14)
        .attr('text-anchor', 'middle')
        .attr('fill', '#B91C1C')
        .attr('font-size', 10)
        .attr('font-weight', 600)
        .text('Изолированные (0)');

      g.append('text')
        .attr('x', xScale(1))
        .attr('y', 14)
        .attr('text-anchor', 'middle')
        .attr('fill', '#B45309')
        .attr('font-size', 10)
        .attr('font-weight', 600)
        .text('Слабые (1)');

      // Horizontal Gridlines
      const yTicks = yScale.ticks(5);
      g.selectAll('.grid-line')
        .data(yTicks)
        .enter()
        .append('line')
        .attr('x1', 0)
        .attr('x2', innerW)
        .attr('y1', (d) => yScale(d))
        .attr('y2', (d) => yScale(d))
        .attr('stroke', '#E2E8F0')
        .attr('stroke-dasharray', '2,2');

      // Axes
      const xAxis = d3
        .axisBottom(xScale)
        .ticks(Math.min(maxInbound + 1, 10))
        .tickFormat((d) => (Number.isInteger(Number(d)) ? String(d) : ''));

      const yAxis = d3
        .axisLeft(yScale)
        .ticks(5)
        .tickFormat((d) => `${Number(d).toFixed(1)}%`);

      g.append('g')
        .attr('transform', `translate(0,${innerH})`)
        .call(xAxis)
        .call((axis) => axis.select('.domain').attr('stroke', '#CBD5E1'))
        .call((axis) =>
          axis
            .selectAll('text')
            .attr('fill', '#64748B')
            .attr('font-size', 11)
            .attr('font-family', 'JetBrains Mono, monospace'),
        );

      g.append('g')
        .call(yAxis)
        .call((axis) => axis.select('.domain').attr('stroke', '#CBD5E1'))
        .call((axis) =>
          axis
            .selectAll('text')
            .attr('fill', '#64748B')
            .attr('font-size', 11)
            .attr('font-family', 'JetBrains Mono, monospace'),
        );

      // Axis labels
      svg
        .append('text')
        .attr('x', margin.left + innerW / 2)
        .attr('y', height - 8)
        .attr('text-anchor', 'middle')
        .attr('fill', '#64748B')
        .attr('font-size', 11)
        .text('Входящие контекстные ссылки на страницу');

      svg
        .append('text')
        .attr('transform', 'rotate(-90)')
        .attr('x', -(margin.top + innerH / 2))
        .attr('y', 14)
        .attr('text-anchor', 'middle')
        .attr('fill', '#64748B')
        .attr('font-size', 11)
        .text('Ссылочный вес (%)');

      // Deterministic horizontal jitter to separate stacked nodes at 0 or 1 inbound
      g.selectAll('.equity-node')
        .data(filteredNodes)
        .enter()
        .append('circle')
        .attr('cx', (d, idx) => {
          const jitter = ((idx % 7) - 3) * 0.065;
          return xScale(d.inboundCount + jitter);
        })
        .attr('cy', (d) => yScale(d.equitySharePct))
        .attr('r', (d) => rScale(d.outboundCount))
        .attr('fill', (d) => TIER_COLORS[d.tier])
        .attr('fill-opacity', 0.78)
        .attr('stroke', '#FFFFFF')
        .attr('stroke-width', 1.5)
        .style('cursor', 'pointer')
        .on('mouseenter', function (event, d) {
          d3.select(this).attr('stroke', '#0F172A').attr('stroke-width', 2);
          const rect = svgEl.getBoundingClientRect();
          setHoveredNode({
            node: d,
            x: event.clientX - rect.left,
            y: event.clientY - rect.top,
          });
        })
        .on('mouseleave', function () {
          d3.select(this).attr('stroke', '#FFFFFF').attr('stroke-width', 1.5);
          setHoveredNode(null);
        })
        .on('click', (_, d) => onInspectUrl(d.url));
    }
  }, [distribution, chartMode, selectedSection, hoveredFlow, onInspectUrl]);

  const filteredTableNodes = useMemo(() => {
    let base = distribution.nodes;
    if (selectedSection !== 'all') {
      base = base.filter((nd) => nd.section === selectedSection);
    }

    if (tableFilter === 'orphan') {
      return base.filter((nd) => nd.tier === 'orphan');
    }
    if (tableFilter === 'weak') {
      return base.filter((nd) => nd.tier === 'weak');
    }
    if (tableFilter === 'attention') {
      return base
        .filter((nd) => nd.tier === 'orphan' || nd.tier === 'weak')
        .sort((a, b) => a.inboundCount - b.inboundCount || a.equitySharePct - b.equitySharePct);
    }
    return base.slice(0, 12);
  }, [distribution.nodes, selectedSection, tableFilter]);

  // Suggest top donor page (high equity, from Articles or Core, not already linking to target)
  const suggestDonor = (target: PageLinkEquityNode): PageLinkEquityNode | null => {
    return (
      distribution.nodes.find(
        (cand) =>
          cand.url !== target.url &&
          cand.equitySharePct > target.equitySharePct &&
          !cand.outboundTo.includes(target.url) &&
          (cand.section === 'articles' || cand.section === 'core'),
      ) ?? null
    );
  };

  return (
    <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
      {/* Header */}
      <div className="px-5 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <GitFork className="w-4 h-4 text-blue-600 shrink-0" />
            <h2 className="text-base font-semibold text-slate-900">
              Распределение ссылочного веса (Link Equity · D3)
            </h2>
          </div>
          <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
            {distribution.nodes.length > 0
              ? `Контекстных связей: ${distribution.totalInternalLinks} · Изолированных (0 вх.): ${distribution.orphanCount} · Слабых (1 вх.): ${distribution.weakCount} · Устойчивых (2+): ${distribution.healthyCount}`
              : 'Моделирование перетока внутреннего веса (PageRank) между разделами и поиск изолированных страниц'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* Chart Mode Switch */}
          <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-md">
            <button
              type="button"
              onClick={() => setChartMode('flows')}
              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                chartMode === 'flows'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Потоки разделов
            </button>
            <button
              type="button"
              onClick={() => setChartMode('scatter')}
              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                chartMode === 'scatter'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Карта страниц (PageRank)
            </button>
          </div>

          {selectedSection !== 'all' && (
            <button
              type="button"
              onClick={() => setSelectedSection('all')}
              className="px-2.5 py-1 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-md cursor-pointer"
            >
              Сбросить: {SECTION_LABELS[selectedSection]} ×
            </button>
          )}
        </div>
      </div>

      {distribution.nodes.length === 0 ? (
        <div className="p-8 text-center text-sm text-slate-500">
          Запустите сканирование страниц, чтобы построить граф внутренних ссылок и рассчитать распределение ссылочного веса.
        </div>
      ) : (
        <>
          {/* D3 Visualization Canvas */}
          <div className="p-5 relative">
            <div className="w-full overflow-x-auto">
              <svg
                ref={svgRef}
                className="w-full min-w-[640px] h-[340px] block"
                role="img"
                aria-label="График распределения внутреннего ссылочного веса D3"
              />
            </div>

            {/* Interactive Readout / Tooltip */}
            {chartMode === 'flows' && (
              <div className="mt-2 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="text-slate-600">
                  {hoveredFlow ? (
                    <span className="font-medium text-slate-900">
                      Поток: {SECTION_LABELS[hoveredFlow.source]} →{' '}
                      {SECTION_LABELS[hoveredFlow.target]} ·{' '}
                      <span className="font-mono tabular-nums font-semibold text-blue-600">
                        {hoveredFlow.linkCount} ссыл.
                      </span>{' '}
                      (передача веса{' '}
                      <span className="font-mono tabular-nums">
                        {hoveredFlow.equityFlow.toFixed(2)}%
                      </span>
                      )
                    </span>
                  ) : (
                    <span>
                      Наведите на ленту потока для деталей или нажмите на раздел для фильтрации страниц ниже.
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-4 text-[11px] text-slate-500">
                  {SECTION_ORDER.map((sec) => (
                    <span key={sec} className="inline-flex items-center gap-1.5">
                      <span
                        className="w-2.5 h-2.5 rounded-xs inline-block"
                        style={{ backgroundColor: SECTION_COLORS[sec] }}
                      />
                      {SECTION_LABELS[sec]}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {chartMode === 'scatter' && (
              <div className="mt-2 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs">
                <span className="text-slate-600">
                  Размер точки отражает число исходящих ссылок со страницы. Нажмите на точку, чтобы открыть инспектор.
                </span>
                <div className="flex items-center gap-4 text-[11px] text-slate-500">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-red-600 inline-block" />
                    Изолированные (0 вх.)
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-amber-600 inline-block" />
                    Слабые (1 вх.)
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-blue-600 inline-block" />
                    Связанные (2+ вх.)
                  </span>
                </div>
              </div>
            )}

            {hoveredNode && chartMode === 'scatter' && (
              <div
                className="pointer-events-none absolute z-20 bg-slate-900 text-white text-xs rounded-md px-3 py-2 shadow-md max-w-xs"
                style={{
                  left: Math.min(hoveredNode.x + 14, 580),
                  top: Math.max(hoveredNode.y - 12, 12),
                }}
              >
                <div className="font-mono text-[11px] text-slate-300 truncate">
                  {hoveredNode.node.path}
                </div>
                <div className="font-semibold mt-0.5 line-clamp-1">
                  {hoveredNode.node.title}
                </div>
                <div className="mt-1 font-mono tabular-nums text-[11px] text-slate-200">
                  Вес: {hoveredNode.node.equitySharePct.toFixed(2)}% · Вх:{' '}
                  {hoveredNode.node.inboundCount} · Исх:{' '}
                  {hoveredNode.node.outboundCount}
                </div>
              </div>
            )}
          </div>

          {/* Connectivity Action Table */}
          <div className="border-t border-slate-200">
            <div className="px-5 py-3 bg-slate-50/70 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs font-semibold text-slate-700">
                Страницы со слабой связностью и распределение доноров ({filteredTableNodes.length})
              </div>
              <div className="inline-flex items-center p-0.5 bg-slate-200/70 rounded-md">
                {(
                  [
                    ['attention', `Требуют ссылок · ${distribution.orphanCount + distribution.weakCount}`],
                    ['orphan', `Изолированные · ${distribution.orphanCount}`],
                    ['weak', `Слабые (1 вх.) · ${distribution.weakCount}`],
                    ['top', 'Лидеры веса'],
                  ] as Array<[TableFilter, string]>
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setTableFilter(key)}
                    className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      tableFilter === key
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {filteredTableNodes.length === 0 ? (
              <div className="p-6 flex items-center gap-2 text-xs text-emerald-700">
                <CheckCircle2 className="w-4 h-4" />
                В выбранной категории нет страниц с дефицитом входящих ссылок.
              </div>
            ) : (
              <div className="overflow-x-auto max-h-80 overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="sticky top-0 bg-white border-b border-slate-200">
                    <tr className="text-slate-600 font-semibold">
                      <th className="py-2.5 px-5">Страница</th>
                      <th className="py-2.5 px-3 text-right">Вход.</th>
                      <th className="py-2.5 px-3 text-right">Исход.</th>
                      <th className="py-2.5 px-3 text-right">Доля веса</th>
                      <th className="py-2.5 px-4">Связность</th>
                      <th className="py-2.5 px-5">Рекомендуемый донор ссылки</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {filteredTableNodes.map((nd) => {
                      const donor =
                        nd.tier !== 'healthy' ? suggestDonor(nd) : null;
                      return (
                        <tr
                          key={nd.url}
                          onClick={() => onInspectUrl(nd.url)}
                          className="hover:bg-slate-50 cursor-pointer"
                        >
                          <td className="py-2.5 px-5 max-w-[280px]">
                            <div className="text-[11px] text-slate-500">
                              {SECTION_LABELS[nd.section]} ·{' '}
                              <span className="font-mono">{nd.path}</span>
                            </div>
                            <div className="font-medium text-slate-900 truncate">
                              {nd.title}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                            {nd.inboundCount}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                            {nd.outboundCount}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-800">
                            {nd.equitySharePct.toFixed(2)}%
                          </td>
                          <td className="py-2.5 px-4 whitespace-nowrap">
                            {nd.tier === 'orphan' && (
                              <span className="inline-flex items-center gap-1 font-semibold text-red-600">
                                <AlertOctagon className="w-3.5 h-3.5" />
                                Изолирована
                              </span>
                            )}
                            {nd.tier === 'weak' && (
                              <span className="inline-flex items-center gap-1 font-semibold text-amber-600">
                                <AlertTriangle className="w-3.5 h-3.5" />
                                Слабая (1)
                              </span>
                            )}
                            {nd.tier === 'healthy' && (
                              <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                Устойчивая
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-5 max-w-[240px]">
                            {donor ? (
                              <span className="inline-flex items-center gap-1 font-mono text-[11px] text-blue-600 truncate">
                                ← {donor.path}
                                <ArrowUpRight className="w-3 h-3 shrink-0" />
                              </span>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
}
