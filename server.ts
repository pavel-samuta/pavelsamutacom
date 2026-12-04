import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import * as cheerio from 'cheerio';
import { GoogleGenAI, Type } from '@google/genai';
import { classifyUrl } from './src/data/targetUrls.ts';
import {
  deleteUserAuditRuns,
  deleteUserPageSnapshots,
  getUserStorageInventory,
  loadUserAuditState,
  pruneUserSnapshotPages,
  recordUserAuditRun,
  saveUserAuditState,
} from './src/db/audits.ts';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import type {
  AiPageAudit,
  AiSiteAudit,
  AuditIssue,
  CompetitorAuditResult,
  HeadingItem,
  PageAuditResult,
  PageSection,
} from './src/types/audit.ts';
import {
  computeFleschKincaidReadability,
  computeLighthouseMetrics,
  extractTopKeywordsFromText,
} from './src/utils/auditAnalytics.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY не задан на сервере.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function normalizeUrl(rawHref: string, baseUrl: string): string | null {
  try {
    const resolved = new URL(rawHref, baseUrl);
    if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') {
      return null;
    }
    resolved.hash = '';
    const pathname =
      resolved.pathname === '/' ? '/' : resolved.pathname.replace(/\/+$/, '');
    return `${resolved.origin}${pathname}${resolved.search}`;
  } catch {
    return null;
  }
}

function countWords(text: string): number {
  const cleaned = text.trim();
  if (!cleaned) return 0;
  return cleaned.split(/\s+/).filter((w) => /[a-zA-Zа-яА-ЯёЁ0-9]/.test(w)).length;
}

const NETHOUSE_PLATFORM_GUIDE = `Профиль проекта: сайт pavelsamuta.com — коммерческий B2B-сайт инженерного решения с сопровождением до изготовления и воспроизводимого результата (не просто «лендинг чертежей»). Основные задачи: превращение производственной проблемы (простой линии, недоступный импортный узел, дорогая/нестабильная конструкция, застрявшая разработка) в квалифицированное обращение и передача материалов внутри предприятия (инженер → технический директор → руководитель).
Главный смысловой разрыв, который важно устранять: на главной первый заголовок задаёт узкую рамку («Реверс-инжиниринг деталей и разработка КД в СНГ»), хотя по содержанию предлагается техническое ведение задачи до согласованного результата и воспроизводимого изготовления («Чертёж — не продукт»).
Существующие сильные факты (нужно не добавлять новые цифры, а раскрыть базу расчёта по 6 блокам — исходная ситуация, ограничение, роль, инженерное изменение, проверка, экономический результат): -35% себестоимости корпуса, -15% производственного цикла, комплект шестерён ~$500 с ресурсом 2,5x, экономический эффект для Жодинской ТЭЦ ~$4,7 млн.
Платформа сайта: конструктор сайтов Nethouse (https://nethouse.ru/, инструкции https://nethouse.ru/about/instructions).
Учитывай реальные разделы и ограничения Nethouse CMS:
- Редактирование сайта: «Каталог товаров и услуги» (/services), «Статьи» (/articles), «Фотогалерея» (/photoalbums/ID — числовые ID назначает Nethouse автоматически), «Контактная информация», «Доставка и текстовые страницы» (отдельные посадочные под сценарии входа и документы для передачи внутри предприятия), «Меню», «Элементы оформления», «Лид-форма и счетчик для акций», Редактор 2.0.
- Документы для внутренней передачи: вместо технических имён PDF (например, MediaKit_Pavel_Samuta_2026_10_pages.pdf) использовать понятные названия без открытия («Павел Самута: компетенции, проекты и порядок работы»), кейс на 1 страницу, чек-лист исходных данных, памятку заказа аналога, критерии приёмки и краткую записку руководителю.
- Настройка сайта: «SEO-настройки» (Title, Description, H1, robots/индексация, ЧПУ текстовых страниц и статей), «Основные настройки» и «Домены» (HTTPS, склейка www, скрытие копирайта Nethouse), «Дизайн сайта» (адаптивные шаблоны), «Виджеты и приложения» (онлайн-консультант, Яндекс Метрика с Вебвизором, вставка произвольного кода / Schema.org JSON-LD в head).
- НЕ предлагай правку .htaccess, nginx.conf, серверного PHP/JS-кода или произвольную смену URL фотоальбомов без возможностей панели Nethouse. Указывай конкретный раздел панели Nethouse для каждого исправления.`;

function buildDeterministicIssues(
  page: Omit<PageAuditResult, 'issues' | 'status'>,
): AuditIssue[] {
  const issues: AuditIssue[] = [];
  const section: PageSection = page.section;

  if ((page.httpStatus ?? 0) >= 400 || (page.httpStatus ?? 0) === 0) {
    issues.push({
      id: 'http-error',
      severity: 'critical',
      category: 'technical',
      title: `Ошибка HTTP ${page.httpStatus ?? 'сети'}`,
      detail: `Страница вернула код ответа ${page.httpStatus ?? 'ошибка соединения'}.`,
      recommendation:
        'Проверьте доступность страницы на сервере, настройте 301-редирект или восстановите маршрут.',
    });
    return issues;
  }

  if (page.redirected) {
    issues.push({
      id: 'redirected',
      severity: 'warning',
      category: 'technical',
      title: 'Обнаружен редирект URL',
      detail: `Запрошенный URL перенаправляет на ${page.finalUrl}.`,
      recommendation:
        'Обновите внутренние ссылки и карту сайта sitemap.xml на конечный канонический URL.',
    });
  }

  if (page.noindex) {
    issues.push({
      id: 'noindex',
      severity: 'critical',
      category: 'technical',
      title: 'Страница закрыта от индексации (noindex)',
      detail: `Мета-тег robots содержит директиву "${page.robots}".`,
      recommendation:
        'В панели Nethouse («SEO-настройки» страницы или общие настройки индексации) откройте страницу для поисковых систем.',
    });
  }

  if ((page.responseTimeMs ?? 0) > 1500) {
    issues.push({
      id: 'slow-ttfb',
      severity: 'warning',
      category: 'technical',
      title: `Медленный ответ сервера (${page.responseTimeMs} мс)`,
      detail: 'Время ответа превышает рекомендуемый порог в 1500 мс.',
      recommendation:
        'Сократите вес загружаемых изображений в каталоге/статьях и проверьте лишние скрипты в разделе Nethouse «Виджеты и приложения».',
    });
  }

  // Title checks
  const titleLen = page.titleLength ?? 0;
  if (!page.title) {
    issues.push({
      id: 'missing-title',
      severity: 'critical',
      category: 'seo',
      title: 'Отсутствует тег <title>',
      detail: 'На странице не найден заголовок Title для поисковой выдачи.',
      recommendation:
        'Заполните поле Title в Nethouse («Редактирование страницы → SEO-настройки») длиной 45–65 символов с основным ключом.',
    });
  } else if (titleLen < 30) {
    issues.push({
      id: 'short-title',
      severity: 'warning',
      category: 'seo',
      title: `Слишком короткий Title (${titleLen} симв.)`,
      detail: `Текущий Title: «${page.title}». Не используется потенциал ключевых фраз.`,
      recommendation:
        'В «SEO-настройки» Nethouse расширьте Title до 45–65 символов, добавив уточнение услуги, стандарта (ЕСКД/ГОСТ) или выгоды.',
    });
  } else if (titleLen > 70) {
    issues.push({
      id: 'long-title',
      severity: 'warning',
      category: 'seo',
      title: `Слишком длинный Title (${titleLen} симв.)`,
      detail: 'Заголовок может обрезаться в сниппете Google и Яндекса (норма до 65–70 символов).',
      recommendation:
        'В «SEO-настройки» Nethouse сократите Title до 50–65 символов, вынеся главное ключевое слово в начало.',
    });
  }

  // Meta description checks
  const descLen = page.descriptionLength ?? 0;
  if (!page.description) {
    issues.push({
      id: 'missing-desc',
      severity: 'critical',
      category: 'seo',
      title: 'Отсутствует Meta Description',
      detail: 'Поисковая система будет формировать сниппет из случайного фрагмента текста.',
      recommendation:
        'Заполните Description (120–160 символов) в карточке страницы Nethouse («SEO-настройки») с УТП и призывом к действию.',
    });
  } else if (descLen < 70) {
    issues.push({
      id: 'short-desc',
      severity: 'warning',
      category: 'seo',
      title: `Короткий Meta Description (${descLen} симв.)`,
      detail: 'Описание короче 70 символов снижает кликабельность (CTR) в поиске.',
      recommendation:
        'Дополните Description в «SEO-настройки» Nethouse до 130–160 символов: укажите сроки, формат выдачи (STEP/DXF/ЕСКД) и призыв.',
    });
  } else if (descLen > 175) {
    issues.push({
      id: 'long-desc',
      severity: 'warning',
      category: 'seo',
      title: `Длинный Meta Description (${descLen} симв.)`,
      detail: 'Текст превышает 175 символов и будет обрезан многоточием в выдаче.',
      recommendation:
        'Сожмите ключевой смысл в «SEO-настройки» Nethouse до 145–160 символов.',
    });
  }

  // H1 checks
  const h1Count = page.h1List?.length ?? 0;
  if (h1Count === 0) {
    issues.push({
      id: 'missing-h1',
      severity: 'critical',
      category: 'seo',
      title: 'Отсутствует заголовок H1',
      detail: 'На странице нет главного заголовка <h1> в контентной области.',
      recommendation:
        'Добавьте ровно один релевантный заголовок H1, отражающий суть страницы.',
    });
  } else if (h1Count > 1) {
    issues.push({
      id: 'multiple-h1',
      severity: 'warning',
      category: 'seo',
      title: `Несколько заголовков H1 (${h1Count} шт.)`,
      detail: `Найдены H1: ${page.h1List?.slice(0, 3).join(' | ')}`,
      recommendation:
        'Оставьте один главный H1, остальные заголовки переведите в H2 или H3.',
    });
  } else if (
    page.title &&
    page.h1List?.[0] &&
    page.title.trim().toLowerCase() === page.h1List[0].trim().toLowerCase()
  ) {
    issues.push({
      id: 'h1-equals-title',
      severity: 'info',
      category: 'seo',
      title: 'H1 полностью дублирует Title',
      detail: 'Точное совпадение H1 и Title упускает возможность охватить дополнительные словоформы.',
      recommendation:
        'Сделайте Title более SEO-ориентированным, а H1 — более емким и понятным посетителю.',
    });
  }

  // Canonical & OpenGraph
  if (!page.canonical) {
    issues.push({
      id: 'missing-canonical',
      severity: 'warning',
      category: 'technical',
      title: 'Не задан тег rel="canonical"',
      detail: 'Отсутствует канонический адрес, что повышает риск дублей при появлении GET-параметров.',
      recommendation: 'Настройте вывод самоссылающегося <link rel="canonical">.',
    });
  } else if (page.canonicalMatchesSelf === false) {
    issues.push({
      id: 'canonical-mismatch',
      severity: 'warning',
      category: 'technical',
      title: 'Canonical указывает на другой URL',
      detail: `Canonical: ${page.canonical}`,
      recommendation:
        'Убедитесь, что это не ошибка шаблона; если страница самостоятельная, исправьте canonical.',
    });
  }

  if (!page.ogImage || !page.ogTitle) {
    issues.push({
      id: 'incomplete-og',
      severity: 'info',
      category: 'seo',
      title: 'Неполная разметка OpenGraph',
      detail: `Отсутствует ${!page.ogTitle ? 'og:title' : ''}${!page.ogTitle && !page.ogImage ? ' и ' : ''}${!page.ogImage ? 'og:image' : ''}.`,
      recommendation:
        'Задайте og:title, og:description и og:image (1200x630) для корректного предпросмотра ссылок в Telegram и соцсетях.',
    });
  }

  // Structured data
  if (!page.schemaTypes || page.schemaTypes.length === 0) {
    issues.push({
      id: 'missing-schema',
      severity: 'warning',
      category: 'seo',
      title: 'Нет микроразметки Schema.org (JSON-LD)',
      detail: 'Не обнаружены структурированные данные Service, Article, FAQPage или BreadcrumbList.',
      recommendation:
        section === 'services'
          ? 'Через настройки Nethouse («Виджеты и приложения» / произвольный HTML в <head> или вставку кода) добавьте JSON-LD Service + FAQPage.'
          : section === 'articles'
            ? 'Через вставку HTML-кода в Nethouse добавьте JSON-LD Article + Person (автор) + FAQPage.'
            : 'Добавьте базовый JSON-LD Organization / LocalBusiness через раздел Nethouse «Виджеты и приложения / HTML-код».',
    });
  }

  // Content depth thresholds by section
  const wc = page.wordCount ?? 0;
  if (section === 'articles' && wc < 350) {
    issues.push({
      id: 'thin-article',
      severity: wc < 150 ? 'critical' : 'warning',
      category: 'content',
      title: `Недостаточный объем статьи (${wc} сл.)`,
      detail: 'Для экспертных инженерных статей рекомендуется глубина от 600–1200 слов с примерами и стандартами.',
      recommendation:
        'Дополните материал разбором типовых ошибок, таблицей допусков/стандартов (ГОСТ/ЕСКД), кейсом и блоком перелинковки на услугу.',
    });
  } else if (section === 'services' && wc < 220) {
    issues.push({
      id: 'thin-service',
      severity: wc < 100 ? 'critical' : 'warning',
      category: 'content',
      title: `Мало текста на коммерческой странице (${wc} сл.)`,
      detail: 'Посадочной странице услуги не хватает описания этапов работы, сроков, форматов выдачи и кейсов.',
      recommendation:
        'Добавьте состав услуги, входные данные от заказчика, итоговые форматы (STEP/DXF/КД по ГОСТ), сроки и ответы на возражения.',
    });
  } else if (section === 'photoalbums' && wc < 60) {
    issues.push({
      id: 'thin-album',
      severity: 'warning',
      category: 'content',
      title: `Фотоальбом без текстового описания (${wc} сл.)`,
      detail: 'Поисковые системы не могут ранжировать галерею без контекстного описания проектов.',
      recommendation:
        'Добавьте к каждому кейсу в альбоме 2–3 абзаца: задачу клиента, примененное ПО, сложность и результат.',
    });
  }

  // Headings depth inside articles/services
  const h2Count = (page.headings ?? []).filter((h) => h.level === 2).length;
  if ((section === 'articles' || section === 'services') && wc > 300 && h2Count === 0) {
    issues.push({
      id: 'no-h2',
      severity: 'warning',
      category: 'content',
      title: 'Текст не структурирован подзаголовками H2',
      detail: 'Сплошной текст без подзаголовков H2 ухудшает сканируемость и удержание читателя.',
      recommendation: 'Разбейте материал на логические блоки с H2–H3 и маркированными списками.',
    });
  }

  // Media alt checks
  if ((page.imagesMissingAlt ?? 0) > 0) {
    issues.push({
      id: 'missing-alt',
      severity: (page.imagesMissingAlt ?? 0) >= 3 ? 'warning' : 'info',
      category: 'media',
      title: `Изображения без атрибута alt (${page.imagesMissingAlt} из ${page.imagesTotal})`,
      detail: 'Пустой alt снижает доступность и лишает трафика из Поиска по картинкам (особенно важно для 3D-моделей и чертежей).',
      recommendation:
        'Пропишите осмысленные alt-описания для чертежей, 3D-рендеров и схем.',
    });
  }

  // Broken links / dead hrefs inside content
  if ((page.brokenHrefCount ?? 0) > 0) {
    issues.push({
      id: 'broken-links',
      severity: 'critical',
      category: 'technical',
      title: `Битые или пустые ссылки (${page.brokenHrefCount} шт.)`,
      detail: `В контентной зоне обнаружены ссылки с href="#", пустым href или javascript: (${page.brokenHrefCount} шт.).`,
      recommendation:
        'Замените заглушки на корректные URL или кнопки <button>, чтобы не терять ссылочный вес и доступность.',
    });
  }

  // Conversion checks
  if (section === 'services' && (page.ctaCount ?? 0) === 0 && (page.formsCount ?? 0) === 0) {
    issues.push({
      id: 'no-cta-service',
      severity: 'critical',
      category: 'conversion',
      title: 'На странице услуги не обнаружен явный CTA / форма заявки',
      detail: 'Потенциальный заказчик не видит прямого целевого действия в теле страницы.',
      recommendation:
        'В Редакторе 2.0 Nethouse добавьте блок «Лид-форма», кнопку заказа в карточке «Каталог товаров и услуги» и ссылки на мессенджеры.',
    });
  }

  if (section === 'articles' && (page.internalLinks?.length ?? 0) === 0) {
    issues.push({
      id: 'no-internal-links-article',
      severity: 'warning',
      category: 'conversion',
      title: 'Статья не ссылается на услуги или другие материалы',
      detail: 'В основном контенте статьи нет внутренних ссылок (тупиковая страница без передачи веса).',
      recommendation:
        'Добавьте контекстные ссылки на релевантную услугу и 2–3 смежные статьи.',
    });
  }

  if (page.hasUploadLimitationNotice) {
    issues.push({
      id: 'upload-limitation-notice',
      severity: 'warning',
      category: 'conversion',
      title: 'Трение при отправке ТЗ: предупреждение «вложения не загружаются»',
      detail: 'Форма на странице отправляет B2B-клиента вручную искать мессенджер вместо прямой загрузки фото детали или STEP-файла.',
      recommendation:
        'Замените стандартный блок на форму с полем загрузки файла (STEP/IGES/PDF/фото) через «Виджеты и приложения» Nethouse (Tally / Typeform / Яндекс Формы) либо добавьте 1-кликовую кнопку «Отправить STEP в Telegram».',
    });
  }

  if ((page.pdfLinks?.length ?? 0) > 0) {
    issues.push({
      id: 'pdf-documents-detected',
      severity: 'info',
      category: 'content',
      title: `Обнаружены ссылки на PDF (${page.pdfLinks?.length} шт.) вместо HTML-лонгридов`,
      detail: 'PDF-файлы хуже ранжируются в поиске и неудобны для чтения и репоста со смартфона из Telegram/LinkedIn.',
      recommendation:
        'Опубликуйте ключевые материалы как веб-статьи в разделе Nethouse «Статьи» с H2/таблицами и Open Graph, оставив PDF кнопкой скачивания в конце.',
    });
  }

  if (page.hasNethouseCopyright) {
    issues.push({
      id: 'nethouse-copyright-visible',
      severity: 'info',
      category: 'conversion',
      title: 'В футере отображается копирайт конструктора Nethouse',
      detail: 'Кнопка/подпись конструктора в подвале снижает восприятие статуса для B2B-контрактов на 5 000–30 000+ BYN.',
      recommendation:
        'Отключите отображение копирайта в панели Nethouse («Основные настройки» / «Платные услуги», инструкция «Как скрыть копирайт Nethouse?»).',
    });
  }

  return issues;
}

async function crawlSingleUrl(rawUrl: string): Promise<PageAuditResult> {
  const baseEntry = classifyUrl(rawUrl);
  const startTime = Date.now();

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 15000);

    const response = await fetch(baseEntry.url, {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (compatible; PavelSamutaSiteAuditor/1.0; +https://pavelsamuta.com)',
        Accept: 'text/html,application/xhtml+xml',
        'Accept-Language': 'ru-RU,ru;q=0.9,en;q=0.8',
      },
    });
    clearTimeout(timeoutId);

    const responseTimeMs = Date.now() - startTime;
    const html = await response.text();
    const htmlSizeKb = Math.round((Buffer.byteLength(html, 'utf8') / 1024) * 10) / 10;
    const generator =
      response.headers.get('x-generator') || undefined;

    const $ = cheerio.load(html);

    const title = $('head > title').first().text().replace(/\s+/g, ' ').trim();
    const description =
      $('meta[name="description"]').attr('content')?.replace(/\s+/g, ' ').trim() ?? '';
    const canonical = $('link[rel="canonical"]').attr('href')?.trim() ?? '';
    const robots = $('meta[name="robots"]').attr('content')?.trim() ?? '';
    const noindex = /noindex/i.test(robots);

    const ogTitle = $('meta[property="og:title"]').attr('content')?.trim() ?? '';
    const ogDescription =
      $('meta[property="og:description"]').attr('content')?.trim() ?? '';
    const ogImage = $('meta[property="og:image"]').attr('content')?.trim() ?? '';

    const metaGenerator = $('meta[name="generator"]').attr('content')?.trim();
    const detectedGenerator = generator || metaGenerator || undefined;

    // Extract JSON-LD Schema.org types
    const schemaTypes: string[] = [];
    $('script[type="application/ld+json"]').each((_, el) => {
      try {
        const parsed = JSON.parse($(el).text());
        const collectTypes = (node: unknown) => {
          if (!node || typeof node !== 'object') return;
          if (Array.isArray(node)) {
            node.forEach(collectTypes);
            return;
          }
          const rec = node as Record<string, unknown>;
          if (typeof rec['@type'] === 'string') {
            schemaTypes.push(rec['@type']);
          } else if (Array.isArray(rec['@type'])) {
            rec['@type'].forEach((t) => {
              if (typeof t === 'string') schemaTypes.push(t);
            });
          }
          if (rec['@graph']) collectTypes(rec['@graph']);
        };
        collectTypes(parsed);
      } catch {
        // Ignore malformed JSON-LD
      }
    });

    // Clone body & strip global header/footer/nav boilerplate to isolate main content
    const $contentRoot = $('body').clone();
    $contentRoot
      .find(
        'script, style, noscript, svg, template, header.site-header, .site-header, footer, .site-footer, #top_contacts_widget, .menu-cart-wrapper, .js-combo-box__content_menu, .share-buttons, .breadcrumbs, [aria-hidden="true"]',
      )
      .remove();

    const h1List: string[] = [];
    const headings: HeadingItem[] = [];
    $contentRoot.find('h1, h2, h3').each((_, el) => {
      const tag = el.tagName?.toLowerCase();
      const text = $(el).text().replace(/\s+/g, ' ').trim();
      if (!text) return;
      if (tag === 'h1') {
        h1List.push(text);
        headings.push({ level: 1, text });
      } else if (tag === 'h2') {
        headings.push({ level: 2, text });
      } else if (tag === 'h3') {
        headings.push({ level: 3, text });
      }
    });

    const paragraphCount = $contentRoot.find('p').filter((_, el) => {
      return $(el).text().trim().length > 15;
    }).length;
    const listCount = $contentRoot.find('ul, ol').length;
    const tableCount = $contentRoot.find('table').length;

    const rawText = $contentRoot
      .text()
      .replace(/\s+/g, ' ')
      .trim();
    const wordCount = countWords(rawText);
    const charCountNoSpaces = rawText.replace(/\s+/g, '').length;
    const readingTimeMin = Math.max(1, Math.round((wordCount / 180) * 10) / 10);
    const textToHtmlRatio =
      html.length > 0
        ? Math.round((Buffer.byteLength(rawText, 'utf8') / Buffer.byteLength(html, 'utf8')) * 1000) / 10
        : 0;

    // Images inside main content
    let imagesTotal = 0;
    let imagesMissingAlt = 0;
    let imagesMissingDimensions = 0;
    $contentRoot.find('img').each((_, el) => {
      const src = $(el).attr('src') || $(el).attr('data-src') || '';
      if (!src || src.startsWith('data:image/svg')) return;
      imagesTotal += 1;
      const alt = $(el).attr('alt');
      if (alt === undefined || alt.trim() === '') {
        imagesMissingAlt += 1;
      }
      if (!$(el).attr('width') && !$(el).attr('height')) {
        imagesMissingDimensions += 1;
      }
    });

    // Conversion signals inside content + contact blocks
    const formsCount = $contentRoot.find('form').length;
    const phoneLinksCount = $('a[href^="tel:"]').length;
    const emailLinksCount = $('a[href^="mailto:"]').length;
    const messengerLinksCount = $(
      'a[href*="t.me"], a[href*="telegram"], a[href*="wa.me"], a[href*="whatsapp"], a[href*="viber"]',
    ).length;
    const hasPriceMention = /(от\s+\d|byn|руб|₽|\$\s*\d)/i.test(rawText);
    const ctaElements = $contentRoot
      .find('button, input[type="submit"], a.btn, a.button, [class*="btn"], [class*="order"], [class*="feedback"], form, a[href^="tel:"], a[href*="t.me"], a[href*="wa.me"], a[href*="/contacts"]');
    const ctaCount = $contentRoot
      .find('button, input[type="submit"], a.btn, a.button, [class*="btn"], [class*="order"], [class*="feedback"]')
      .filter((_, el) => {
        const text = $(el).text().trim();
        return text.length > 0 || el.tagName?.toLowerCase() === 'input';
      }).length;

    const allContentNodes = $contentRoot.find('*').toArray();
    const totalNodesCount = Math.max(allContentNodes.length, 1);
    const nodeIndexMap = new Map<object, number>();
    allContentNodes.forEach((node, idx) => nodeIndexMap.set(node, idx));

    let topCta = 0;
    let middleCta = 0;
    let bottomCta = 0;
    const ctaLabelsSet = new Set<string>();

    ctaElements.each((_, el) => {
      const tag = el.tagName?.toLowerCase();
      const rawLabel =
        tag === 'input'
          ? ($(el).attr('value') || 'Отправить').trim()
          : $(el).text().replace(/\s+/g, ' ').trim();
      if (tag !== 'form' && !rawLabel && tag !== 'input') return;
      if (rawLabel && rawLabel.length <= 45) {
        ctaLabelsSet.add(rawLabel);
      } else if (tag === 'form') {
        ctaLabelsSet.add('Форма заявки');
      }

      const idx = nodeIndexMap.get(el) ?? Math.floor(totalNodesCount * 0.5);
      const ratio = idx / totalNodesCount;
      if (ratio <= 0.28) {
        topCta += 1;
      } else if (ratio <= 0.72) {
        middleCta += 1;
      } else {
        bottomCta += 1;
      }
    });

    const ctaZones = {
      top: topCta,
      middle: middleCta,
      bottom: bottomCta,
      labels: Array.from(ctaLabelsSet).slice(0, 8),
    };

    // Links inside content area (contextual links) & PDF links across page
    const internalLinksSet = new Set<string>();
    const pdfLinksSet = new Set<string>();
    let externalLinksCount = 0;
    let brokenHrefCount = 0;
    const baseOrigin = new URL(baseEntry.url).origin;

    $('a[href]').each((_, el) => {
      const href = $(el).attr('href')?.trim() ?? '';
      if (/\.pdf(\?|$|#)/i.test(href)) {
        const resolvedPdf = normalizeUrl(href, baseEntry.url);
        if (resolvedPdf) pdfLinksSet.add(resolvedPdf);
      }
    });

    $contentRoot.find('a[href]').each((_, el) => {
      const href = $(el).attr('href')?.trim() ?? '';
      if (!href || href === '#' || href.startsWith('javascript:')) {
        brokenHrefCount += 1;
        return;
      }
      if (href.startsWith('tel:') || href.startsWith('mailto:')) return;
      const resolved = normalizeUrl(href, baseEntry.url);
      if (!resolved) return;
      try {
        const parsed = new URL(resolved);
        if (parsed.origin === baseOrigin) {
          internalLinksSet.add(resolved);
        } else {
          externalLinksCount += 1;
        }
      } catch {
        // Ignore malformed
      }
    });

    const finalNormalized = normalizeUrl(response.url, baseEntry.url) ?? baseEntry.url;
    const requestedNormalized = normalizeUrl(baseEntry.url, baseEntry.url) ?? baseEntry.url;
    const redirected = finalNormalized !== requestedNormalized;

    let canonicalMatchesSelf: boolean | undefined;
    if (canonical) {
      const normCan = normalizeUrl(canonical, baseEntry.url);
      canonicalMatchesSelf = normCan === requestedNormalized || normCan === finalNormalized;
    }

    const fullBodyText = $('body').text().replace(/\s+/g, ' ').trim();
    const hasViewport = $('meta[name="viewport"]').length > 0;
    const hasAnalytics =
      /mc\.yandex\.ru|ym\s*\(|googletagmanager\.com|gtag\s*\(/i.test(html);
    const hasShareButtons =
      $('.share-buttons, .ya-share2, [class*="share"], a[href*="t.me/share"], a[href*="vk.com/share"]').length > 0;
    const trustMatches =
      rawText.match(
        /(отзыв|кейс|сертификат|договор|гарант|гост|ескд|портфолио|опыт\s+работ|лет\s+опыта)/gi,
      ) ?? [];
    const trustSignalsCount = trustMatches.length;

    const hasFileUploadInput = $('input[type="file"]').length > 0;
    const hasUploadLimitationNotice =
      /(вложени[яе]\s+не\s+загружаются|файл[ы]?\s+не\s+прикрепляются|прикрепить\s+файл\s+не\s+получится|не\s+загружаются\s+файлы)/i.test(
        fullBodyText,
      );
    const hasNethouseCopyright =
      /(сделать\s+интернет-магазин|создать\s+сайт\s+на\s+nethouse|работает\s+на\s+nethouse|nethouse\.ru\/\?utm|nethouse-copyright)/i.test(
        html,
      );
    const hasNarrowHoursMention =
      /(0?9[:.]00\s*[-–—]\s*16[:.]00)/i.test(fullBodyText);
    const heroSlice = rawText.slice(0, 2600);
    const heroMetricMatches =
      heroSlice.match(/(18\+\s*лет|600\+\s*проект)/gi) ?? [];
    const hasDuplicateHeroMetrics = heroMetricMatches.length >= 3;
    const hasTechLprTerms =
      /(ескд|гост|допуск|step|dxf|чпу|кд\b|технадзор|fat\b)/i.test(rawText);
    const hasBizLprTerms =
      /(tco|nda|эдо|окупаемост|экономи[яи]|бюджет|стоимост[ьи]\s+просто|договор|\bрф\b|\bрб\b|\bрк\b|\$4[.,]7)/i.test(
        rawText,
      );
    const hasDecisionMakerSegmentation = hasTechLprTerms && hasBizLprTerms;

    const firstH1Lower = (h1List[0] ?? '').toLowerCase().replace(/ё/g, 'е');
    const homepageNarrowH1Match =
      (baseEntry.path === '/' || baseEntry.path === '') &&
      /реверс-инжиниринг/.test(firstH1Lower) &&
      /разработка\s+кд/.test(firstH1Lower);

    const hasDrawingNotProductBlock =
      /(черт[её]ж\s*[—–-]\s*не\s*продукт)/i.test(fullBodyText);

    const hasResponsibilityBoundaries =
      /(границ[ыа]\s+ответственност|критери[ий]\s+при[её]мк|контрольн[ыех]+\s+точ|при[её]мк[аи]\s+этап|согласованн[ого]+\s+результат)/i.test(
        fullBodyText,
      );

    const caseClaimsFound: string[] = [];
    if (/(35%|на\s+35\s*%)/i.test(fullBodyText)) caseClaimsFound.push('35%-casing');
    if (/(15%|цикл.{0,25}15)/i.test(fullBodyText)) caseClaimsFound.push('15%-cycle');
    if (/(\$\s*500|500\s*\$|2[.,]5\s*раз)/i.test(fullBodyText)) {
      caseClaimsFound.push('500-2.5x-gears');
    }
    if (/(4[.,]7\s*млн|жодинск)/i.test(fullBodyText)) {
      caseClaimsFound.push('4.7m-zhodino');
    }

    const pdfList = Array.from(pdfLinksSet).slice(0, 20);
    const technicalPdfFilenames = pdfList
      .map((u) => {
        try {
          return decodeURIComponent(new URL(u).pathname.split('/').pop() || '');
        } catch {
          return u.split('/').pop() || '';
        }
      })
      .filter((name) =>
        /^[A-Za-z0-9_.-]+$/.test(name) || /(_|202\d|\d+_pages)/i.test(name),
      );

    const repeatedCycleMatches =
      fullBodyText.match(
        /(без\s+(готового\s+)?тз|полн(ый|ого)\s+цикл|от\s+идеи\s+до\s+изготовления|сопровождени[ея]\s+до)/gi,
      ) ?? [];
    const repeatedCycleMentions = repeatedCycleMatches.length;

    const navLinks: Array<{ text: string; path: string; href: string }> = [];
    if (baseEntry.section === 'core') {
      const seenNav = new Set<string>();
      $('header a, nav a, .menu a').each((_, el) => {
        const text = $(el).text().replace(/\s+/g, ' ').trim();
        const rawHref = $(el).attr('href')?.trim() ?? '';
        if (
          !text ||
          !rawHref ||
          rawHref === '#' ||
          rawHref.startsWith('tel:') ||
          rawHref.startsWith('mailto:') ||
          /t\.me|wa\.me|whatsapp|telegram|viber|Поделиться/i.test(
            `${text} ${rawHref}`,
          )
        ) {
          return;
        }
        const resolved = normalizeUrl(rawHref, baseEntry.url);
        if (!resolved) return;
        try {
          const parsed = new URL(resolved);
          if (parsed.origin !== baseOrigin) return;
          const navPath = parsed.pathname || '/';
          const key = `${text}::${navPath}`;
          if (seenNav.has(key)) return;
          seenNav.add(key);
          navLinks.push({ text, path: navPath, href: resolved });
        } catch {
          // Ignore malformed nav URL
        }
      });
    }

    const partialResult: Omit<PageAuditResult, 'issues' | 'status'> = {
      url: baseEntry.url,
      path: baseEntry.path,
      section: baseEntry.section,
      scannedAt: new Date().toISOString(),
      httpStatus: response.status,
      finalUrl: response.url,
      redirected,
      responseTimeMs,
      htmlSizeKb,
      generator: detectedGenerator,
      title,
      titleLength: title.length,
      description,
      descriptionLength: description.length,
      canonical: canonical || undefined,
      canonicalMatchesSelf,
      robots: robots || undefined,
      noindex,
      ogTitle: ogTitle || undefined,
      ogDescription: ogDescription || undefined,
      ogImage: ogImage || undefined,
      h1List,
      headings: headings.slice(0, 40),
      wordCount,
      charCountNoSpaces,
      readingTimeMin,
      textToHtmlRatio,
      paragraphCount,
      listCount,
      tableCount,
      excerpt: rawText.slice(0, 280),
      extractedText: rawText.slice(0, 9000),
      formsCount,
      phoneLinksCount,
      emailLinksCount,
      messengerLinksCount,
      hasPriceMention,
      ctaCount,
      ctaZones,
      imagesTotal,
      imagesMissingAlt,
      imagesMissingDimensions,
      internalLinks: Array.from(internalLinksSet),
      internalLinksCount: internalLinksSet.size,
      externalLinksCount,
      brokenHrefCount,
      schemaTypes: Array.from(new Set(schemaTypes)),
      hasViewport,
      hasAnalytics,
      hasShareButtons,
      trustSignalsCount,
      pdfLinks: Array.from(pdfLinksSet).slice(0, 20),
      hasFileUploadInput,
      hasUploadLimitationNotice,
      hasNethouseCopyright,
      hasNarrowHoursMention,
      hasDuplicateHeroMetrics,
      hasDecisionMakerSegmentation,
      homepageNarrowH1Match,
      hasDrawingNotProductBlock,
      hasResponsibilityBoundaries,
      caseClaimsFound,
      technicalPdfFilenames,
      repeatedCycleMentions,
      navLinks: navLinks.length > 0 ? navLinks.slice(0, 15) : undefined,
    };

    const issues = buildDeterministicIssues(partialResult);

    return {
      ...partialResult,
      status: 'done',
      issues,
    };
  } catch (err) {
    const responseTimeMs = Date.now() - startTime;
    const message =
      err instanceof Error ? err.message : 'Неизвестная ошибка при загрузке URL';
    return {
      url: baseEntry.url,
      path: baseEntry.path,
      section: baseEntry.section,
      status: 'error',
      scannedAt: new Date().toISOString(),
      responseTimeMs,
      errorMessage: message,
      issues: [
        {
          id: 'fetch-failed',
          severity: 'critical',
          category: 'technical',
          title: 'Не удалось загрузить страницу',
          detail: message,
          recommendation: 'Повторите сканирование или проверьте доступность сервера.',
        },
      ],
    };
  }
}

function validatePublicCompetitorUrl(rawInput: string): URL | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;
  const candidate = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    const host = parsed.hostname.toLowerCase();
    if (
      !host ||
      !host.includes('.') ||
      host === 'localhost' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      /^127\./.test(host) ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return null;
    }
    parsed.hash = '';
    return parsed;
  } catch {
    return null;
  }
}

async function crawlCompetitorUrl(rawUrl: string): Promise<CompetitorAuditResult> {
  const parsedUrl = validatePublicCompetitorUrl(rawUrl);
  if (!parsedUrl) {
    return {
      url: rawUrl.trim(),
      domain: rawUrl.trim(),
      path: '/',
      status: 'error',
      errorMessage: 'Укажите корректный публичный HTTP/HTTPS URL конкурента.',
      scannedAt: new Date().toISOString(),
      wordCount: 0,
      textToHtmlRatio: 0,
      headingsCount: 0,
      paragraphCount: 0,
      listCount: 0,
      tableCount: 0,
      imagesTotal: 0,
      imagesMissingAlt: 0,
      imagesMissingDimensions: 0,
      schemaTypes: [],
      hasCanonical: false,
      hasOgTags: false,
      hasViewport: false,
      ctaCount: 0,
      formsCount: 0,
      readabilityScore: null,
      topKeywords: [],
      avgTopKeywordDensityPct: 0,
      lighthouse: {
        performanceScore: 0,
        seoScore: 0,
        accessibilityScore: 0,
        bestPracticesScore: 0,
        estimatedLcpMs: 0,
        clsRisk: 'high',
        responseTimeMs: 0,
        htmlSizeKb: 0,
      },
    };
  }

  const targetUrl = parsedUrl.toString();
  const domain = parsedUrl.hostname.replace(/^www\./i, '');
  const pathPart = parsedUrl.pathname || '/';
  const startTime = Date.now();

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 15000);

    const response = await fetch(targetUrl, {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (compatible; SiteAuditBenchmarker/1.0)',
        Accept: 'text/html,application/xhtml+xml',
        'Accept-Language': 'ru-RU,ru;q=0.9,en;q=0.8',
      },
    });
    clearTimeout(timeoutId);

    const responseTimeMs = Date.now() - startTime;
    const html = await response.text();
    const htmlSizeKb =
      Math.round((Buffer.byteLength(html, 'utf8') / 1024) * 10) / 10;

    if (!response.ok) {
      return {
        url: targetUrl,
        domain,
        path: pathPart,
        status: 'error',
        httpStatus: response.status,
        errorMessage: `Сервер вернул код HTTP ${response.status}`,
        scannedAt: new Date().toISOString(),
        wordCount: 0,
        textToHtmlRatio: 0,
        headingsCount: 0,
        paragraphCount: 0,
        listCount: 0,
        tableCount: 0,
        imagesTotal: 0,
        imagesMissingAlt: 0,
        imagesMissingDimensions: 0,
        schemaTypes: [],
        hasCanonical: false,
        hasOgTags: false,
        hasViewport: false,
        ctaCount: 0,
        formsCount: 0,
        readabilityScore: null,
        topKeywords: [],
        avgTopKeywordDensityPct: 0,
        lighthouse: {
          performanceScore: 0,
          seoScore: 0,
          accessibilityScore: 0,
          bestPracticesScore: 0,
          estimatedLcpMs: 0,
          clsRisk: 'high',
          responseTimeMs,
          htmlSizeKb,
        },
      };
    }

    const $ = cheerio.load(html);
    const title = $('head > title').first().text().replace(/\s+/g, ' ').trim();
    const description =
      $('meta[name="description"]').attr('content')?.replace(/\s+/g, ' ').trim() ?? '';
    const canonical = $('link[rel="canonical"]').attr('href')?.trim() ?? '';
    const ogTitle = $('meta[property="og:title"]').attr('content')?.trim() ?? '';
    const ogImage = $('meta[property="og:image"]').attr('content')?.trim() ?? '';
    const hasViewport = $('meta[name="viewport"]').length > 0;

    // Performance / DOM signals from full HTML
    const domNodesCount = $('*').length;
    const blockingScriptsCount = $('head script[src]')
      .filter((_, el) => {
        const hasAsync = $(el).attr('async') !== undefined;
        const hasDefer = $(el).attr('defer') !== undefined;
        const type = ($(el).attr('type') || '').toLowerCase();
        return !hasAsync && !hasDefer && type !== 'module';
      })
      .length;
    const stylesheetsCount = $('link[rel="stylesheet"]').length;

    const schemaTypes: string[] = [];
    $('script[type="application/ld+json"]').each((_, el) => {
      try {
        const parsed = JSON.parse($(el).text());
        const collect = (node: unknown) => {
          if (!node || typeof node !== 'object') return;
          if (Array.isArray(node)) {
            node.forEach(collect);
            return;
          }
          const rec = node as Record<string, unknown>;
          if (typeof rec['@type'] === 'string') {
            schemaTypes.push(rec['@type']);
          } else if (Array.isArray(rec['@type'])) {
            rec['@type'].forEach((t) => {
              if (typeof t === 'string') schemaTypes.push(t);
            });
          }
          if (rec['@graph']) collect(rec['@graph']);
        };
        collect(parsed);
      } catch {
        // Ignore malformed JSON-LD
      }
    });

    const $contentRoot = $('body').clone();
    $contentRoot
      .find(
        'script, style, noscript, svg, template, header, footer, nav, .site-header, .site-footer, .breadcrumbs, [aria-hidden="true"]',
      )
      .remove();

    const h1List: string[] = [];
    let headingsCount = 0;
    $contentRoot.find('h1, h2, h3').each((_, el) => {
      const text = $(el).text().replace(/\s+/g, ' ').trim();
      if (!text) return;
      headingsCount += 1;
      if (el.tagName?.toLowerCase() === 'h1') {
        h1List.push(text);
      }
    });

    const paragraphCount = $contentRoot
      .find('p')
      .filter((_, el) => $(el).text().trim().length > 15).length;
    const listCount = $contentRoot.find('ul, ol').length;
    const tableCount = $contentRoot.find('table').length;

    const rawText = $contentRoot.text().replace(/\s+/g, ' ').trim();
    const wordCount = countWords(rawText);
    const textToHtmlRatio =
      html.length > 0
        ? Math.round(
            (Buffer.byteLength(rawText, 'utf8') / Buffer.byteLength(html, 'utf8')) *
              1000,
          ) / 10
        : 0;

    let imagesTotal = 0;
    let imagesMissingAlt = 0;
    let imagesMissingDimensions = 0;
    $contentRoot.find('img').each((_, el) => {
      const src = $(el).attr('src') || $(el).attr('data-src') || '';
      if (!src || src.startsWith('data:image/svg')) return;
      imagesTotal += 1;
      const alt = $(el).attr('alt');
      if (alt === undefined || alt.trim() === '') imagesMissingAlt += 1;
      if (!$(el).attr('width') && !$(el).attr('height')) {
        imagesMissingDimensions += 1;
      }
    });

    const formsCount = $contentRoot.find('form').length;
    const ctaCount = $contentRoot
      .find(
        'button, input[type="submit"], a.btn, a.button, [class*="btn"], [class*="order"], [class*="feedback"]',
      )
      .filter((_, el) => {
        const text = $(el).text().trim();
        return text.length > 0 || el.tagName?.toLowerCase() === 'input';
      }).length;

    const readability = computeFleschKincaidReadability({
      status: 'done',
      extractedText: rawText.slice(0, 9000),
      excerpt: rawText.slice(0, 280),
      wordCount,
    });

    const keywordSource = [title, h1List.join(' '), rawText].join(' ');
    const { topKeywords, avgTopKeywordDensityPct } = extractTopKeywordsFromText(
      keywordSource,
      wordCount,
      6,
    );

    const lighthouse = computeLighthouseMetrics({
      responseTimeMs,
      htmlSizeKb,
      textToHtmlRatio,
      imagesTotal,
      imagesMissingAlt,
      imagesMissingDimensions,
      titleLength: title.length,
      descriptionLength: description.length,
      h1Count: h1List.length,
      headingsCount,
      hasCanonical: Boolean(canonical),
      hasOgTags: Boolean(ogTitle) && Boolean(ogImage),
      hasSchema: schemaTypes.length > 0,
      hasViewport,
      blockingScriptsCount,
      stylesheetsCount,
      domNodesCount,
      isHttps: (response.url || targetUrl).startsWith('https://'),
    });

    return {
      url: targetUrl,
      domain,
      path: pathPart,
      status: 'done',
      scannedAt: new Date().toISOString(),
      httpStatus: response.status,
      finalUrl: response.url,
      title,
      description,
      h1: h1List[0] || '',
      wordCount,
      textToHtmlRatio,
      headingsCount,
      paragraphCount,
      listCount,
      tableCount,
      imagesTotal,
      imagesMissingAlt,
      imagesMissingDimensions,
      schemaTypes: Array.from(new Set(schemaTypes)),
      hasCanonical: Boolean(canonical),
      hasOgTags: Boolean(ogTitle) && Boolean(ogImage),
      hasViewport,
      ctaCount,
      formsCount,
      readabilityScore: readability.score,
      topKeywords,
      avgTopKeywordDensityPct,
      lighthouse,
    };
  } catch (err) {
    const responseTimeMs = Date.now() - startTime;
    const message =
      err instanceof Error
        ? err.name === 'AbortError'
          ? 'Превышено время ожидания (15 сек)'
          : err.message
        : 'Не удалось загрузить страницу конкурента';
    return {
      url: targetUrl,
      domain,
      path: pathPart,
      status: 'error',
      errorMessage: message,
      scannedAt: new Date().toISOString(),
      wordCount: 0,
      textToHtmlRatio: 0,
      headingsCount: 0,
      paragraphCount: 0,
      listCount: 0,
      tableCount: 0,
      imagesTotal: 0,
      imagesMissingAlt: 0,
      imagesMissingDimensions: 0,
      schemaTypes: [],
      hasCanonical: false,
      hasOgTags: false,
      hasViewport: false,
      ctaCount: 0,
      formsCount: 0,
      readabilityScore: null,
      topKeywords: [],
      avgTopKeywordDensityPct: 0,
      lighthouse: {
        performanceScore: 0,
        seoScore: 0,
        accessibilityScore: 0,
        bestPracticesScore: 0,
        estimatedLcpMs: 0,
        clsRisk: 'high',
        responseTimeMs,
        htmlSizeKb: 0,
      },
    };
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '8mb' }));

  app.get('/api/user/audit-state', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user?.uid;
      if (!uid) {
        res.status(401).json({ error: 'Пользователь не идентифицирован.' });
        return;
      }
      const domain =
        typeof req.query.domain === 'string' && req.query.domain.trim()
          ? req.query.domain.trim()
          : 'pavelsamuta.com';
      const data = await loadUserAuditState(
        uid,
        req.user?.email ?? '',
        typeof req.user?.name === 'string' ? req.user.name : undefined,
        domain,
      );
      res.json(data);
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Не удалось загрузить сохраненные данные аудита.';
      res.status(500).json({ error: message });
    }
  });

  app.put('/api/user/audit-state', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user?.uid;
      if (!uid) {
        res.status(401).json({ error: 'Пользователь не идентифицирован.' });
        return;
      }
      const pages = req.body?.pages;
      if (!Array.isArray(pages)) {
        res.status(400).json({ error: 'Некорректный формат массива страниц.' });
        return;
      }
      const domain =
        typeof req.body?.domain === 'string' && req.body.domain.trim()
          ? req.body.domain.trim()
          : 'pavelsamuta.com';
      const siteAudit = (req.body?.siteAudit ?? null) as AiSiteAudit | null;

      const result = await saveUserAuditState(
        uid,
        req.user?.email ?? '',
        typeof req.user?.name === 'string' ? req.user.name : undefined,
        {
          domain,
          pages: pages as PageAuditResult[],
          siteAudit,
        },
      );
      res.json(result);
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Не удалось сохранить состояние аудита.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/user/audit-runs', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user?.uid;
      if (!uid) {
        res.status(401).json({ error: 'Пользователь не идентифицирован.' });
        return;
      }
      const scannedCount = Number(req.body?.scannedCount ?? 0);
      const criticalCount = Number(req.body?.criticalCount ?? 0);
      const warningCount = Number(req.body?.warningCount ?? 0);
      const avgReadability =
        typeof req.body?.avgReadability === 'string'
          ? req.body.avgReadability
          : null;
      const domain =
        typeof req.body?.domain === 'string' && req.body.domain.trim()
          ? req.body.domain.trim()
          : 'pavelsamuta.com';

      const runs = await recordUserAuditRun(
        uid,
        req.user?.email ?? '',
        typeof req.user?.name === 'string' ? req.user.name : undefined,
        {
          domain,
          scannedCount: Number.isFinite(scannedCount) ? scannedCount : 0,
          criticalCount: Number.isFinite(criticalCount) ? criticalCount : 0,
          warningCount: Number.isFinite(warningCount) ? warningCount : 0,
          avgReadability,
        },
      );
      res.json({ runs });
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Не удалось сохранить запись о запуске сканирования.';
      res.status(500).json({ error: message });
    }
  });

  app.get('/api/user/storage', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user?.uid;
      if (!uid) {
        res.status(401).json({ error: 'Пользователь не идентифицирован.' });
        return;
      }
      const inventory = await getUserStorageInventory(
        uid,
        req.user?.email ?? '',
        typeof req.user?.name === 'string' ? req.user.name : undefined,
      );
      res.json(inventory);
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Не удалось загрузить список сохраненных данных.';
      res.status(500).json({ error: message });
    }
  });

  app.delete('/api/user/audit-runs', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user?.uid;
      if (!uid) {
        res.status(401).json({ error: 'Пользователь не идентифицирован.' });
        return;
      }
      const runIds = Array.isArray(req.body?.runIds)
        ? req.body.runIds.map((id: unknown) => Number(id))
        : undefined;
      const keepLatest =
        typeof req.body?.keepLatest === 'number' ? req.body.keepLatest : undefined;
      const deleteAll = Boolean(req.body?.deleteAll);

      const result = await deleteUserAuditRuns(
        uid,
        req.user?.email ?? '',
        typeof req.user?.name === 'string' ? req.user.name : undefined,
        { runIds, keepLatest, deleteAll },
      );
      res.json(result);
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Не удалось удалить записи истории запусков.';
      res.status(500).json({ error: message });
    }
  });

  app.delete('/api/user/audit-snapshots', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user?.uid;
      if (!uid) {
        res.status(401).json({ error: 'Пользователь не идентифицирован.' });
        return;
      }
      const snapshotIds = Array.isArray(req.body?.snapshotIds)
        ? req.body.snapshotIds.map((id: unknown) => Number(id))
        : undefined;
      const keepLatest =
        typeof req.body?.keepLatest === 'number' ? req.body.keepLatest : undefined;
      const deleteAll = Boolean(req.body?.deleteAll);

      const result = await deleteUserPageSnapshots(
        uid,
        req.user?.email ?? '',
        typeof req.user?.name === 'string' ? req.user.name : undefined,
        { snapshotIds, keepLatest, deleteAll },
      );
      res.json(result);
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Не удалось удалить снимки страниц.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/user/audit-snapshots/:id/prune', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user?.uid;
      if (!uid) {
        res.status(401).json({ error: 'Пользователь не идентифицирован.' });
        return;
      }
      const snapshotId = Number(req.params.id);
      if (!Number.isInteger(snapshotId) || snapshotId <= 0) {
        res.status(400).json({ error: 'Некорректный идентификатор снимка.' });
        return;
      }
      const stripExtractedText = Boolean(req.body?.stripExtractedText);
      const removeErroredAndIdle = Boolean(req.body?.removeErroredAndIdle);
      const olderThanDays =
        typeof req.body?.olderThanDays === 'number'
          ? req.body.olderThanDays
          : undefined;

      const result = await pruneUserSnapshotPages(
        uid,
        req.user?.email ?? '',
        typeof req.user?.name === 'string' ? req.user.name : undefined,
        {
          snapshotId,
          stripExtractedText,
          removeErroredAndIdle,
          olderThanDays,
        },
      );
      res.json(result);
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Не удалось оптимизировать снимок страниц.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/audit/scan-batch', async (req, res) => {
    try {
      const urlsInput = req.body?.urls;
      if (!Array.isArray(urlsInput) || urlsInput.length === 0) {
        res.status(400).json({ error: 'Передайте массив urls для сканирования.' });
        return;
      }
      const urls = urlsInput
        .filter((u): u is string => typeof u === 'string' && u.trim().length > 0)
        .slice(0, 10);

      const results = await Promise.all(urls.map((u) => crawlSingleUrl(u)));
      res.json({ results });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Ошибка пакетного сканирования';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/audit/competitor-benchmark', async (req, res) => {
    try {
      const urlsInput = req.body?.urls;
      if (!Array.isArray(urlsInput) || urlsInput.length === 0) {
        res.status(400).json({
          error: 'Передайте от 1 до 3 URL конкурентов для сравнения.',
        });
        return;
      }
      const urls = Array.from(
        new Set(
          urlsInput
            .filter(
              (u): u is string => typeof u === 'string' && u.trim().length > 0,
            )
            .map((u) => u.trim()),
        ),
      ).slice(0, 3);

      if (urls.length === 0) {
        res.status(400).json({
          error: 'Список URL конкурентов пуст.',
        });
        return;
      }

      const results = await Promise.all(urls.map((u) => crawlCompetitorUrl(u)));
      res.json({ results });
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Ошибка при анализе страниц конкурентов';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/audit/ai-page', async (req, res) => {
    try {
      const page = req.body?.page as PageAuditResult | undefined;
      if (!page || !page.url) {
        res.status(400).json({ error: 'Данные страницы не переданы.' });
        return;
      }

      const ai = getGeminiClient();

      const prompt = `Проведи профессиональный SEO-, UX- и контент-аудит следующей страницы инженерного/CAD/R&D сайта pavelsamuta.com на русском языке.

URL: ${page.url}
Раздел: ${page.section}
HTTP: ${page.httpStatus}
Title (${page.titleLength ?? 0} симв.): ${page.title || 'ОТСУТСТВУЕТ'}
Meta Description (${page.descriptionLength ?? 0} симв.): ${page.description || 'ОТСУТСТВУЕТ'}
H1: ${(page.h1List ?? []).join(' | ') || 'ОТСУТСТВУЕТ'}
Структура H1-H3: ${(page.headings ?? []).map((h) => `H${h.level}: ${h.text}`).join(' ; ')}
Объем текста: ${page.wordCount ?? 0} слов, абзацев: ${page.paragraphCount ?? 0}, списков: ${page.listCount ?? 0}, таблиц: ${page.tableCount ?? 0}
Конверсия: форм ${page.formsCount ?? 0}, CTA-элементов ${page.ctaCount ?? 0}, упоминание цены: ${page.hasPriceMention ? 'да' : 'нет'}
Изображения: всего ${page.imagesTotal ?? 0}, без alt ${page.imagesMissingAlt ?? 0}
Schema.org: ${(page.schemaTypes ?? []).join(', ') || 'отсутствует'}
Технические проблемы: ${(page.issues ?? []).map((i) => i.title).join('; ') || 'нет'}

Извлеченный текст страницы (фрагмент):
"""
${(page.extractedText || page.excerpt || '').slice(0, 5500)}
"""

Дай конкретный, предметный аудит без воды. Учитывай B2B-специфику машиностроительного конструирования, ЕСКД/ГОСТ, CAD, реверс-инжиниринга и НИОКР.`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction:
            `Ты ведущий SEO-стратег, B2B-маркетолог и технический редактор промышленного консалтинга. Отвечай строго на русском языке, конкретно, опираясь только на переданные данные страницы.\n\n${NETHOUSE_PLATFORM_GUIDE}`,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              contentVerdict: {
                type: Type.STRING,
                description:
                  'Развернутая оценка качества контента, полноты раскрытия темы и соответствия интенту пользователя (3-4 предложения).',
              },
              eeatAssessment: {
                type: Type.STRING,
                description:
                  'Оценка экспертности и доверия (E-E-A-T): наличие стандартов, кейсов, цифр, доказательств, авторства.',
              },
              conversionDiagnosis: {
                type: Type.STRING,
                description:
                  'Анализ воронки и конверсии: насколько понятно коммерческое предложение, следующий шаг и работа с возражениями B2B-заказчика.',
              },
              semanticGaps: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description:
                  'Список из 4-6 недостающих подтем, технических терминов (LSI) или вопросов клиентов, которые стоит добавить.',
              },
              suggestedTitle: {
                type: Type.STRING,
                description:
                  'Готовый оптимизированный вариант Title длиной 50-65 символов.',
              },
              suggestedDescription: {
                type: Type.STRING,
                description:
                  'Готовый продающий вариант Meta Description длиной 135-160 символов.',
              },
              suggestedH1: {
                type: Type.STRING,
                description: 'Рекомендуемый четкий заголовок H1.',
              },
              prioritizedActions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    priority: {
                      type: Type.STRING,
                      description: 'Одно из: high, medium, low',
                    },
                    action: {
                      type: Type.STRING,
                      description: 'Конкретное действие по доработке страницы.',
                    },
                    expectedImpact: {
                      type: Type.STRING,
                      description: 'Ожидаемый эффект для SEO или конверсии.',
                    },
                  },
                },
                description: '3-5 приоритетных шагов улучшения страницы.',
              },
            },
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      const audit: AiPageAudit = {
        generatedAt: new Date().toISOString(),
        contentVerdict: parsed.contentVerdict ?? '',
        eeatAssessment: parsed.eeatAssessment ?? '',
        conversionDiagnosis: parsed.conversionDiagnosis ?? '',
        semanticGaps: Array.isArray(parsed.semanticGaps) ? parsed.semanticGaps : [],
        suggestedTitle: parsed.suggestedTitle ?? '',
        suggestedDescription: parsed.suggestedDescription ?? '',
        suggestedH1: parsed.suggestedH1 ?? '',
        prioritizedActions: Array.isArray(parsed.prioritizedActions)
          ? parsed.prioritizedActions
          : [],
      };

      res.json({ audit });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Ошибка AI-аудита страницы';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/audit/ai-site', async (req, res) => {
    try {
      const summaryPayload = req.body?.summary;
      if (!summaryPayload) {
        res.status(400).json({ error: 'Сводка по сайту не передана.' });
        return;
      }

      const ai = getGeminiClient();

      const prompt = `Проведи комплексный стратегический аудит сайта pavelsamuta.com и его контент-архитектуры на основе собранных краулером данных.

Данные краулинга:
${JSON.stringify(summaryPayload, null, 2)}

Сформируй практический, структурированный стратегический план для владельца инженерного бизнеса (конструкторская документация, 3D-моделирование, реверс-инжиниринг, НИОКР, сопровождение тендеров):
1. Общее резюме текущего состояния сайта и контента.
2. Анализ воронки «Статьи -> Услуги -> Заявка/Контакты» и позиционирования.
3. План устранения каннибализации и дублей (какие статьи/услуги объединить, где настроить перелинковку или 301).
4. Техническая дорожная карта (Schema.org, Nethouse-ограничения, мета-теги, фотоальбомы).
5. Быстрые победы (Quick Wins) и план нового/обновляемого контента.`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction:
            `Ты директор по SEO и B2B-контент-маркетингу. Отвечай на русском языке четко, системно, ссылаясь на конкретные разделы и URL из переданной сводки.\n\n${NETHOUSE_PLATFORM_GUIDE}`,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              executiveSummary: {
                type: Type.STRING,
                description: 'Итоговый диагноз состояния сайта и контента (4-6 предложений).',
              },
              positioningAndFunnel: {
                type: Type.STRING,
                description:
                  'Разбор коммерческой воронки: как информационные статьи и фотоальбомы конвертируются в лиды на услуги.',
              },
              cannibalizationStrategy: {
                type: Type.STRING,
                description:
                  'Рекомендации по выявленным пересечениям тем и дублям URL/заголовков.',
              },
              technicalAndSchemaRoadmap: {
                type: Type.STRING,
                description:
                  'План технической оптимизации (мета-шаблоны, JSON-LD, alt-атрибуты, скорость, ЧПУ).',
              },
              quickWins: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    area: { type: Type.STRING },
                    task: { type: Type.STRING },
                    affectedScope: { type: Type.STRING },
                    impact: { type: Type.STRING },
                  },
                },
                description: '6-8 задач с максимальной отдачей при минимальных трудозатратах.',
              },
              contentPlanRecommendations: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    topic: { type: Type.STRING },
                    targetSection: { type: Type.STRING },
                    rationale: { type: Type.STRING },
                  },
                },
                description: '4-6 идей по доработке или созданию ключевых материалов для B2B-лидов.',
              },
            },
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      const siteAudit: AiSiteAudit = {
        generatedAt: new Date().toISOString(),
        executiveSummary: parsed.executiveSummary ?? '',
        positioningAndFunnel: parsed.positioningAndFunnel ?? '',
        cannibalizationStrategy: parsed.cannibalizationStrategy ?? '',
        technicalAndSchemaRoadmap: parsed.technicalAndSchemaRoadmap ?? '',
        quickWins: Array.isArray(parsed.quickWins) ? parsed.quickWins : [],
        contentPlanRecommendations: Array.isArray(parsed.contentPlanRecommendations)
          ? parsed.contentPlanRecommendations
          : [],
      };

      res.json({ siteAudit });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Ошибка стратегического AI-аудита';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/audit/chat', async (req, res) => {
    try {
      const messagesInput = req.body?.messages;
      const requestedModel = String(req.body?.model || 'gemini-4-hydrogen');
      const roleKey = String(req.body?.role || 'seo');
      const useSearchGrounding = Boolean(req.body?.useSearchGrounding);
      const siteContext = req.body?.siteContext;

      if (!Array.isArray(messagesInput) || messagesInput.length === 0) {
        res.status(400).json({ error: 'Передайте историю сообщений диалога.' });
        return;
      }

      const ai = getGeminiClient();

      const allowedModels = new Set([
        'gemini-4-hydrogen',
        'gemini-4-carbon',
        'gemini-3.1-flash-lite',
      ]);
      // Google Search Grounding uses gemini-4-hydrogen
      const modelToUse = useSearchGrounding
        ? 'gemini-4-hydrogen'
        : allowedModels.has(requestedModel)
          ? requestedModel
          : 'gemini-4-hydrogen';

      const roleInstructions: Record<string, string> = {
        seo: 'Ты ведущий технический SEO-архитектор. Специализируешься на распределении PageRank, перелинковке, устранении каннибализации, Schema.org и структуре ЧПУ.',
        eeat: 'Ты главный технический редактор промышленного B2B-портала. Оцениваешь глубину раскрытия тем, точность применения ГОСТ/ЕСКД, фактор доверия E-E-A-T и полноту семантики.',
        conversion:
          'Ты B2B-маркетолог и специалист по CRO (оптимизации конверсии) для инженерных и CAD/R&D услуг. Помогаешь превращать информационный трафик статей в заявки.',
      };

      const contextSnippet = siteContext
        ? `\n\nАктуальные данные краулинга сайта pavelsamuta.com:\n${JSON.stringify(siteContext).slice(0, 7500)}`
        : '';

      const systemInstruction = `${
        roleInstructions[roleKey] ?? roleInstructions.seo
      } Отвечай строго на русском языке, структурно, с опорой на фактические URL и метрики сайта pavelsamuta.com.\n\n${NETHOUSE_PLATFORM_GUIDE}${contextSnippet}`;

      const contents = messagesInput
        .filter(
          (m: unknown): m is { role: 'user' | 'model'; text: string } =>
            Boolean(m) &&
            typeof m === 'object' &&
            ((m as { role?: string }).role === 'user' ||
              (m as { role?: string }).role === 'model') &&
            typeof (m as { text?: string }).text === 'string',
        )
        .slice(-16)
        .map((m) => ({
          role: m.role,
          parts: [{ text: m.text }],
        }));

      const response = await ai.models.generateContent({
        model: modelToUse,
        contents,
        config: {
          systemInstruction,
          ...(useSearchGrounding ? { tools: [{ googleSearch: {} }] } : {}),
        },
      });

      const rawChunks =
        response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
      const sources: Array<{ uri: string; title: string }> = [];
      const seenUris = new Set<string>();

      for (const chunk of rawChunks) {
        const web = (chunk as { web?: { uri?: string; title?: string } }).web;
        if (web?.uri && !seenUris.has(web.uri)) {
          seenUris.add(web.uri);
          sources.push({
            uri: web.uri,
            title: web.title || web.uri,
          });
        }
      }

      res.json({
        reply:
          response.text ??
          'Модель не вернула текстовый ответ. Попробуйте переформулировать запрос.',
        modelUsed: modelToUse,
        sources,
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Ошибка AI-ассистента';
      res.status(500).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
