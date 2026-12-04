import { SECTION_LABELS } from '../data/targetUrls.ts';
import type { AiSiteAudit, PageAuditResult, PageSection } from '../types/audit.ts';
import {
  auditUrlSlugs,
  computeSemanticDensity,
  findCannibalizationPairs,
  findDuplicates,
} from './auditAnalytics.ts';

export interface ExportOptions {
  includeTechnical: boolean;
  includeSemantics: boolean;
  includeAi: boolean;
}

const DEFAULT_OPTIONS: ExportOptions = {
  includeTechnical: true,
  includeSemantics: true,
  includeAi: true,
};

function downloadBlob(content: string, filename: string, mimeType: string) {
  const blob = new Blob(['\uFEFF' + content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function escapeCsv(val: string | number | boolean | undefined): string {
  const str = val === undefined ? '' : String(val);
  if (/[",\n\r;]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function escapeHtml(val: string | number | undefined): string {
  const str = val === undefined ? '' : String(val);
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function dateStamp(): string {
  return new Date().toISOString().slice(0, 10);
}

export function exportAuditCsv(pages: PageAuditResult[]) {
  const headers = [
    'URL',
    'Раздел',
    'Статус аудита',
    'HTTP код',
    'Время ответа (мс)',
    'Title',
    'Длина Title',
    'Meta Description',
    'Длина Description',
    'H1',
    'Слов в контенте',
    'Изображений всего',
    'Без Alt',
    'Формы',
    'CTA',
    'Внутренних ссылок',
    'Schema.org',
    'Критических ошибок',
    'Предупреждений',
    'Список проблем',
    'AI Title (рекомендация)',
    'AI Description (рекомендация)',
  ];

  const rows = pages.map((p) => {
    const crit = (p.issues ?? []).filter((i) => i.severity === 'critical').length;
    const warn = (p.issues ?? []).filter((i) => i.severity === 'warning').length;
    const issuesText = (p.issues ?? []).map((i) => i.title).join(' | ');

    return [
      p.url,
      SECTION_LABELS[p.section],
      p.status,
      p.httpStatus ?? '',
      p.responseTimeMs ?? '',
      p.title ?? '',
      p.titleLength ?? '',
      p.description ?? '',
      p.descriptionLength ?? '',
      (p.h1List ?? []).join(' / '),
      p.wordCount ?? '',
      p.imagesTotal ?? '',
      p.imagesMissingAlt ?? '',
      p.formsCount ?? '',
      p.ctaCount ?? '',
      p.internalLinksCount ?? '',
      (p.schemaTypes ?? []).join(', '),
      crit,
      warn,
      issuesText,
      p.aiAudit?.suggestedTitle ?? '',
      p.aiAudit?.suggestedDescription ?? '',
    ]
      .map(escapeCsv)
      .join(';');
  });

  const csv = [headers.join(';'), ...rows].join('\n');
  downloadBlob(
    csv,
    `pavelsamuta-audit-${dateStamp()}.csv`,
    'text/csv;charset=utf-8;',
  );
}

export function exportAuditMarkdown(
  pages: PageAuditResult[],
  inboundMap: Map<string, string[]>,
  siteAudit: AiSiteAudit | null,
  options: ExportOptions = DEFAULT_OPTIONS,
) {
  const scanned = pages.filter((p) => p.status === 'done');
  const duplicates = findDuplicates(pages);
  const cannibalization = findCannibalizationPairs(pages);
  const slugIssues = auditUrlSlugs(pages);
  const density = computeSemanticDensity(pages, 10);

  const lines: string[] = [
    `# Аудит сайта и контента: pavelsamuta.com`,
    `Дата выгрузки: ${new Date().toLocaleString('ru-RU')}`,
    `Страниц в выборке: ${pages.length} · Просканировано: ${scanned.length}`,
    '',
  ];

  if (options.includeAi && siteAudit) {
    lines.push('## Стратегическое резюме (AI-анализ)');
    lines.push(siteAudit.executiveSummary);
    lines.push('');
    lines.push('### Позиционирование и воронка');
    lines.push(siteAudit.positioningAndFunnel);
    lines.push('');
    lines.push('### Каннибализация и структура');
    lines.push(siteAudit.cannibalizationStrategy);
    lines.push('');
    lines.push('### Техническая дорожная карта');
    lines.push(siteAudit.technicalAndSchemaRoadmap);
    lines.push('');
    if (siteAudit.quickWins.length > 0) {
      lines.push('### Быстрые победы (Quick Wins)');
      for (const qw of siteAudit.quickWins) {
        lines.push(`- **${qw.area}** (${qw.affectedScope}): ${qw.task} — *${qw.impact}*`);
      }
      lines.push('');
    }
  }

  if (options.includeSemantics) {
    lines.push('## Семантическая плотность (Топ-10 ключевых слов)');
    if (density.items.length === 0) {
      lines.push('Недостаточно данных для частотного анализа.');
    } else {
      for (const item of density.items) {
        lines.push(
          `- **${item.keyword}** (${item.totalOccurrences} вхожд., ${item.pagesCount} стр., макс. плотность ${item.maxPageDensityPct.toFixed(2)}%): ${item.riskExplanation}`,
        );
      }
    }
    lines.push('');

    lines.push('## Дубли мета-тегов и H1');
    if (duplicates.length === 0) {
      lines.push('Точных дублей Title, Description или H1 не обнаружено.');
    } else {
      for (const d of duplicates) {
        lines.push(`- **${d.type.toUpperCase()}**: "${d.value}" (${d.urls.join(', ')})`);
      }
    }
    lines.push('');

    lines.push('## Каннибализация и пересечение тем');
    for (const pair of cannibalization.slice(0, 15)) {
      lines.push(
        `- [${pair.similarityScore}%] ${pair.urlA} ↔ ${pair.urlB} — ${pair.reason}`,
      );
    }
    lines.push('');

    lines.push('## Проблемы URL-слагов');
    for (const s of slugIssues) {
      lines.push(`- ${s.path}: ${s.issueType} — ${s.explanation}`);
    }
    lines.push('');
  }

  if (options.includeTechnical) {
    lines.push('## Детальный реестр страниц');
    for (const p of pages) {
      const inCount = inboundMap.get(p.url)?.length ?? 0;
      const crit = (p.issues ?? []).filter((i) => i.severity === 'critical');
      const warn = (p.issues ?? []).filter((i) => i.severity === 'warning');
      lines.push(`### ${p.path} (${SECTION_LABELS[p.section]})`);
      lines.push(
        `HTTP: ${p.httpStatus ?? '—'} | Скорость: ${p.responseTimeMs ?? '—'} мс | Слов: ${p.wordCount ?? '—'} | Входящих ссылок: ${inCount}`,
      );
      lines.push(`Title (${p.titleLength ?? 0}): ${p.title || '—'}`);
      lines.push(`Description (${p.descriptionLength ?? 0}): ${p.description || '—'}`);
      lines.push(`H1: ${(p.h1List ?? []).join(' / ') || '—'}`);
      if (crit.length > 0 || warn.length > 0) {
        lines.push('Выявленные проблемы:');
        for (const issue of [...crit, ...warn]) {
          lines.push(`- [${issue.severity.toUpperCase()}] ${issue.title}: ${issue.recommendation}`);
        }
      }
      if (options.includeAi && p.aiAudit) {
        lines.push('AI-разбор страницы:');
        lines.push(`- Вердикт: ${p.aiAudit.contentVerdict}`);
        lines.push(`- Рекомендуемый Title: ${p.aiAudit.suggestedTitle}`);
        lines.push(`- Рекомендуемый Description: ${p.aiAudit.suggestedDescription}`);
      }
      lines.push('');
    }
  }

  downloadBlob(
    lines.join('\n'),
    `pavelsamuta-audit-report-${dateStamp()}.md`,
    'text/markdown;charset=utf-8;',
  );
}

export function exportAuditJson(
  pages: PageAuditResult[],
  inboundMap: Map<string, string[]>,
  siteAudit: AiSiteAudit | null,
  options: ExportOptions = DEFAULT_OPTIONS,
) {
  const scanned = pages.filter((p) => p.status === 'done');
  const payload = {
    generatedAt: new Date().toISOString(),
    domain: 'pavelsamuta.com',
    totalPages: pages.length,
    scannedPages: scanned.length,
    ...(options.includeAi ? { siteAudit } : {}),
    ...(options.includeSemantics
      ? {
          semanticDensity: computeSemanticDensity(pages, 10),
          duplicates: findDuplicates(pages),
          cannibalization: findCannibalizationPairs(pages),
          slugIssues: auditUrlSlugs(pages),
        }
      : {}),
    ...(options.includeTechnical
      ? {
          pages: pages.map((p) => ({
            ...p,
            extractedText: undefined,
            inboundLinksCount: inboundMap.get(p.url)?.length ?? 0,
            inboundLinks: inboundMap.get(p.url) ?? [],
            aiAudit: options.includeAi ? p.aiAudit : undefined,
          })),
        }
      : {}),
  };

  downloadBlob(
    JSON.stringify(payload, null, 2),
    `pavelsamuta-audit-${dateStamp()}.json`,
    'application/json;charset=utf-8;',
  );
}

export function exportAuditHtml(
  pages: PageAuditResult[],
  inboundMap: Map<string, string[]>,
  siteAudit: AiSiteAudit | null,
  options: ExportOptions = DEFAULT_OPTIONS,
) {
  const scanned = pages.filter((p) => p.status === 'done');
  const totalCritical = pages.reduce(
    (s, p) => s + (p.issues ?? []).filter((i) => i.severity === 'critical').length,
    0,
  );
  const totalWarnings = pages.reduce(
    (s, p) => s + (p.issues ?? []).filter((i) => i.severity === 'warning').length,
    0,
  );
  const avgWords =
    scanned.length > 0
      ? Math.round(
          scanned.reduce((s, p) => s + (p.wordCount ?? 0), 0) / scanned.length,
        )
      : 0;

  const density = computeSemanticDensity(pages, 10);
  const duplicates = findDuplicates(pages);
  const cannibalization = findCannibalizationPairs(pages);
  const orphanPages = scanned.filter(
    (p) => p.path !== '/' && (inboundMap.get(p.url)?.length ?? 0) === 0,
  );

  const sections: PageSection[] = ['core', 'services', 'articles', 'photoalbums'];
  const maxOcc = Math.max(...density.items.map((i) => i.totalOccurrences), 1);

  const html = `<!doctype html>
<html lang="ru">
<head>
  <meta charset="UTF-8" />
  <title>Отчет по аудиту сайта pavelsamuta.com (${dateStamp()})</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; background: #ffffff; margin: 0; padding: 32px; line-height: 1.5; font-size: 13px; }
    .container { max-width: 1080px; margin: 0 auto; }
    h1 { font-size: 24px; margin: 0 0 6px; }
    h2 { font-size: 17px; margin: 28px 0 10px; padding-bottom: 6px; border-bottom: 1px solid #e2e8f0; }
    h3 { font-size: 14px; margin: 16px 0 6px; }
    .meta { color: #64748b; font-size: 12px; margin-bottom: 24px; }
    .kpi-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 24px; }
    .kpi { border: 1px solid #e2e8f0; border-radius: 6px; padding: 14px; }
    .kpi-label { font-size: 11px; color: #64748b; }
    .kpi-val { font-size: 20px; font-weight: 700; margin-top: 4px; font-variant-numeric: tabular-nums; }
    table { width: 100%; border-collapse: collapse; margin-top: 8px; font-size: 12px; }
    th, td { border-bottom: 1px solid #e2e8f0; padding: 8px 10px; text-align: left; vertical-align: top; }
    th { background: #f8fafc; font-weight: 600; color: #475569; }
    .num { text-align: right; font-variant-numeric: tabular-nums; font-family: ui-monospace, monospace; }
    .mono { font-family: ui-monospace, monospace; font-size: 11px; }
    .crit { color: #dc2626; font-weight: 600; }
    .warn { color: #d97706; font-weight: 600; }
    .ok { color: #15803d; font-weight: 600; }
    .bar-wrap { width: 160px; height: 10px; background: #f1f5f9; border-radius: 2px; overflow: hidden; display: inline-block; vertical-align: middle; }
    .bar-fill { height: 100%; background: #2563eb; }
    .bar-fill.crit-bar { background: #dc2626; }
    .bar-fill.warn-bar { background: #d97706; }
    .box { border: 1px solid #e2e8f0; border-radius: 6px; padding: 14px; margin: 10px 0; background: #f8fafc; }
    ul { margin: 6px 0 0 18px; padding: 0; }
    li { margin-bottom: 4px; }
    @media print {
      body { padding: 12px; }
      .no-print { display: none; }
      h2 { page-break-after: avoid; }
      tr { page-break-inside: avoid; }
    }
  </style>
</head>
<body>
  <div class="container">
    <h1>Аудит сайта и контента: pavelsamuta.com</h1>
    <div class="meta">
      Сформировано: ${escapeHtml(new Date().toLocaleString('ru-RU'))} · Страниц в отчете: ${pages.length} · Проверено: ${scanned.length}
    </div>

    <div class="kpi-grid">
      <div class="kpi"><div class="kpi-label">Проверено страниц</div><div class="kpi-val">${scanned.length} / ${pages.length}</div></div>
      <div class="kpi"><div class="kpi-label">Критические ошибки</div><div class="kpi-val crit">${totalCritical}</div></div>
      <div class="kpi"><div class="kpi-label">Предупреждения</div><div class="kpi-val warn">${totalWarnings}</div></div>
      <div class="kpi"><div class="kpi-label">Средний объем текста</div><div class="kpi-val">${avgWords} сл.</div></div>
    </div>

    <h2>Срез по разделам сайта</h2>
    <table>
      <thead>
        <tr>
          <th>Раздел</th>
          <th class="num">URL</th>
          <th class="num">Ср. слов</th>
          <th class="num">Title / Desc ОК</th>
          <th class="num">Schema.org</th>
          <th class="num">Крит. ошибки</th>
          <th class="num">Предупр.</th>
        </tr>
      </thead>
      <tbody>
        ${sections
          .map((sec) => {
            const list = pages.filter((p) => p.section === sec);
            if (list.length === 0) return '';
            const listDone = list.filter((p) => p.status === 'done');
            const avg =
              listDone.length > 0
                ? Math.round(
                    listDone.reduce((s, p) => s + (p.wordCount ?? 0), 0) /
                      listDone.length,
                  )
                : 0;
            const metaOk = listDone.filter(
              (p) => Boolean(p.title) && Boolean(p.description),
            ).length;
            const schOk = listDone.filter(
              (p) => (p.schemaTypes?.length ?? 0) > 0,
            ).length;
            const cr = list.reduce(
              (s, p) =>
                s + (p.issues ?? []).filter((i) => i.severity === 'critical').length,
              0,
            );
            const wn = list.reduce(
              (s, p) =>
                s + (p.issues ?? []).filter((i) => i.severity === 'warning').length,
              0,
            );
            return `<tr>
              <td><strong>${escapeHtml(SECTION_LABELS[sec])}</strong></td>
              <td class="num">${list.length}</td>
              <td class="num">${avg}</td>
              <td class="num">${metaOk} / ${listDone.length}</td>
              <td class="num">${schOk} / ${listDone.length}</td>
              <td class="num crit">${cr}</td>
              <td class="num warn">${wn}</td>
            </tr>`;
          })
          .join('')}
      </tbody>
    </table>

    ${
      options.includeAi && siteAudit
        ? `
      <h2>Стратегическое резюме (AI-анализ)</h2>
      <div class="box">
        <h3>Итоговый диагноз</h3>
        <p>${escapeHtml(siteAudit.executiveSummary)}</p>
        <h3>Позиционирование и воронка</h3>
        <p>${escapeHtml(siteAudit.positioningAndFunnel)}</p>
        <h3>Каннибализация и структура</h3>
        <p>${escapeHtml(siteAudit.cannibalizationStrategy)}</p>
        <h3>Техническая дорожная карта</h3>
        <p>${escapeHtml(siteAudit.technicalAndSchemaRoadmap)}</p>
      </div>
      ${
        siteAudit.quickWins.length > 0
          ? `<h3>Быстрые победы (Quick Wins)</h3>
             <table>
               <thead><tr><th>Направление</th><th>Задача</th><th>Охват</th><th>Эффект</th></tr></thead>
               <tbody>
                 ${siteAudit.quickWins
                   .map(
                     (qw) =>
                       `<tr><td><strong>${escapeHtml(qw.area)}</strong></td><td>${escapeHtml(qw.task)}</td><td class="mono">${escapeHtml(qw.affectedScope)}</td><td>${escapeHtml(qw.impact)}</td></tr>`,
                   )
                   .join('')}
               </tbody>
             </table>`
          : ''
      }
    `
        : ''
    }

    ${
      options.includeSemantics
        ? `
      <h2>Семантическая плотность (Топ-10 ключевых слов)</h2>
      <table>
        <thead>
          <tr>
            <th>Ключевое слово</th>
            <th>График</th>
            <th class="num">Вхождений</th>
            <th class="num">Страниц</th>
            <th class="num">Макс. плотность</th>
            <th>Статус</th>
          </tr>
        </thead>
        <tbody>
          ${density.items
            .map((item) => {
              const pct = Math.max(4, Math.round((item.totalOccurrences / maxOcc) * 100));
              const cls =
                item.riskStatus === 'stuffing'
                  ? 'crit'
                  : item.riskStatus === 'cannibalization'
                    ? 'warn'
                    : 'ok';
              const barCls =
                item.riskStatus === 'stuffing'
                  ? 'crit-bar'
                  : item.riskStatus === 'cannibalization'
                    ? 'warn-bar'
                    : '';
              const label =
                item.riskStatus === 'stuffing'
                  ? 'Переспам'
                  : item.riskStatus === 'cannibalization'
                    ? 'Каннибализация'
                    : 'Норма';
              return `<tr>
                <td><strong>${escapeHtml(item.keyword)}</strong><div style="font-size:11px;color:#64748b">${escapeHtml(item.variants.join(', '))}</div></td>
                <td><div class="bar-wrap"><div class="bar-fill ${barCls}" style="width:${pct}%"></div></div></td>
                <td class="num">${item.totalOccurrences}</td>
                <td class="num">${item.pagesCount}</td>
                <td class="num">${item.maxPageDensityPct.toFixed(2)}%</td>
                <td class="${cls}">${label}</td>
              </tr>`;
            })
            .join('')}
        </tbody>
      </table>

      <h2>Дубли, каннибализация и изолированные страницы</h2>
      <p><strong>Точные дубли Title/Description/H1:</strong> ${duplicates.length} · <strong>Пар с пересечением тем:</strong> ${cannibalization.length} · <strong>Изолированных страниц (0 вход. ссылок):</strong> ${orphanPages.length}</p>
      ${
        cannibalization.length > 0
          ? `<table>
               <thead><tr><th>Страница A</th><th>Страница B</th><th class="num">Сходство</th><th>Комментарий</th></tr></thead>
               <tbody>
                 ${cannibalization
                   .slice(0, 15)
                   .map(
                     (c) =>
                       `<tr><td class="mono">${escapeHtml(new URL(c.urlA).pathname)}</td><td class="mono">${escapeHtml(new URL(c.urlB).pathname)}</td><td class="num">${c.similarityScore}%</td><td>${escapeHtml(c.reason)}</td></tr>`,
                   )
                   .join('')}
               </tbody>
             </table>`
          : ''
      }
    `
        : ''
    }

    ${
      options.includeTechnical
        ? `
      <h2>Постраничная диагностика (${pages.length})</h2>
      <table>
        <thead>
          <tr>
            <th>URL / Раздел</th>
            <th class="num">HTTP</th>
            <th class="num">Слов</th>
            <th class="num">Title / Desc</th>
            <th>Ключевые замечания</th>
          </tr>
        </thead>
        <tbody>
          ${pages
            .map((p) => {
              const important = (p.issues ?? []).filter(
                (i) => i.severity !== 'info',
              );
              const issuesHtml =
                important.length === 0
                  ? '<span class="ok">Без замечаний</span>'
                  : `<ul>${important
                      .map(
                        (i) =>
                          `<li><span class="${i.severity === 'critical' ? 'crit' : 'warn'}">${escapeHtml(i.title)}</span> — ${escapeHtml(i.recommendation)}</li>`,
                      )
                      .join('')}</ul>`;
              return `<tr>
                <td><div class="mono">${escapeHtml(p.path)}</div><div style="font-size:11px;color:#64748b">${escapeHtml(SECTION_LABELS[p.section])} · ${escapeHtml(p.h1List?.[0] || p.title || '—')}</div></td>
                <td class="num">${p.httpStatus ?? '—'}</td>
                <td class="num">${p.wordCount ?? '—'}</td>
                <td class="num">${p.titleLength ?? 0} / ${p.descriptionLength ?? 0}</td>
                <td>${issuesHtml}</td>
              </tr>`;
            })
            .join('')}
        </tbody>
      </table>
    `
        : ''
    }
  </div>
</body>
</html>`;

  downloadBlob(
    html,
    `pavelsamuta-audit-report-${dateStamp()}.html`,
    'text/html;charset=utf-8;',
  );
}
