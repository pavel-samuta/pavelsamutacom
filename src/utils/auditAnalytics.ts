import type {
  ActionPriorityStep,
  BusinessAuditCheckItem,
  BusinessAuditFrameworkSummary,
  BusinessAuditPillarSummary,
  CannibalizationPair,
  CaseProofClaimAudit,
  CaseVerificationFactRow,
  CommercialTrustRiskSignal,
  CompetitorKeywordMetric,
  ConnectivityTier,
  ContentDensityGapSummary,
  ContentDensityTier,
  ContentGapResult,
  ContentGapStatus,
  ConversionHeatmapSummary,
  ConversionVisibilityTier,
  Dc36PostDraftSpec,
  DuplicateGroup,
  EntryChannelScenario,
  HeroPositioningAudit,
  IndustryKeywordTopic,
  KeywordDensityItem,
  KeywordPageDensity,
  KeywordRiskStatus,
  LayoutRecommendation,
  LighthouseMetricsEstimate,
  LinkEquityDistribution,
  MenuRepackagingRow,
  NavigationMenuAudit,
  NavigationSlugMismatch,
  PageAuditResult,
  PageContentDensityItem,
  PageConversionPlacement,
  PageLinkEquityNode,
  PageSection,
  PavelsamutaGrowthTrack,
  ReadabilityMetrics,
  ReadabilityTier,
  SectionContentDensityRow,
  SectionConversionHeat,
  SectionEquitySummary,
  SectionLinkFlow,
  ServiceConversionProtocolRow,
  ServiceGroupBlueprint,
  SiteBenchmarkBaseline,
  SlugIssue,
  SpecificSeoIssueFilter,
} from '../types/audit.ts';

const STOP_WORDS = new Set([
  'для', 'или', 'как', 'что', 'это', 'при', 'без', 'под', 'над', 'про', 'все',
  'от', 'по', 'на', 'из', 'в', 'и', 'к', 'с', 'у', 'о', 'за', 'не', 'но', 'до',
  'dlja', 'dlya', 'kak', 'chto', 'ili', 'na', 'po', 'ot', 'iz', 'v', 'i', 'k', 's',
  'pavelsamuta', 'com', 'павел', 'самута', 'услуги', 'статьи',
]);

function normalizeText(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

function tokenizeRussianAndSlug(text: string): string[] {
  const tokens = text
    .toLowerCase()
    .replace(/[^a-zа-яё0-9]+/gi, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 3 && !STOP_WORDS.has(t));
  return Array.from(new Set(tokens));
}

export function findDuplicates(pages: PageAuditResult[]): DuplicateGroup[] {
  const scanned = pages.filter((p) => p.status === 'done');
  const groups: DuplicateGroup[] = [];

  const collect = (
    type: 'title' | 'description' | 'h1',
    extractor: (p: PageAuditResult) => string | undefined,
  ) => {
    const map = new Map<string, string[]>();
    for (const p of scanned) {
      const raw = extractor(p);
      if (!raw || !raw.trim()) continue;
      const key = normalizeText(raw);
      const list = map.get(key) ?? [];
      list.push(p.url);
      map.set(key, list);
    }
    for (const [, urls] of map.entries()) {
      if (urls.length > 1) {
        const first = scanned.find((p) => p.url === urls[0]);
        const value = (first ? extractor(first) : '') ?? '';
        groups.push({ type, value, urls });
      }
    }
  };

  collect('title', (p) => p.title);
  collect('description', (p) => p.description);
  collect('h1', (p) => p.h1List?.[0]);

  return groups;
}

export function findCannibalizationPairs(pages: PageAuditResult[]): CannibalizationPair[] {
  const candidates = pages.filter(
    (p) => p.section === 'services' || p.section === 'articles',
  );
  const pairs: CannibalizationPair[] = [];

  const getTokens = (p: PageAuditResult): string[] => {
    const slugPart = p.path.split('/').pop() ?? '';
    const source = [
      slugPart.replace(/-/g, ' '),
      p.title ?? '',
      p.h1List?.[0] ?? '',
    ].join(' ');
    return tokenizeRussianAndSlug(source);
  };

  const tokenCache = new Map<string, Set<string>>();
  for (const p of candidates) {
    tokenCache.set(p.url, new Set(getTokens(p)));
  }

  for (let i = 0; i < candidates.length; i++) {
    for (let j = i + 1; j < candidates.length; j++) {
      const a = candidates[i];
      const b = candidates[j];
      const setA = tokenCache.get(a.url) ?? new Set<string>();
      const setB = tokenCache.get(b.url) ?? new Set<string>();
      if (setA.size === 0 || setB.size === 0) continue;

      const shared: string[] = [];
      for (const t of setA) {
        if (setB.has(t)) shared.push(t);
      }

      const unionSize = new Set([...setA, ...setB]).size;
      const jaccard = unionSize > 0 ? shared.length / unionSize : 0;

      if (shared.length >= 3 || jaccard >= 0.32) {
        const sameSection = a.section === b.section;
        const reason = sameSection
          ? `Пересечение тем внутри раздела «${a.section === 'articles' ? 'Статьи' : 'Услуги'}» (${shared.length} общих ключевых токена). Риск каннибализации выдачи.`
          : 'Пересечение коммерческой страницы услуги и информационной статьи — проверьте перелинковку и разделение интента.';

        pairs.push({
          urlA: a.url,
          urlB: b.url,
          titleA: a.h1List?.[0] || a.title || a.path,
          titleB: b.h1List?.[0] || b.title || b.path,
          sectionA: a.section,
          sectionB: b.section,
          similarityScore: Math.round(jaccard * 100),
          sharedTokens: shared.slice(0, 6),
          reason,
        });
      }
    }
  }

  return pairs.sort((x, y) => y.similarityScore - x.similarityScore);
}

export function computeInboundLinksMap(pages: PageAuditResult[]): Map<string, string[]> {
  const inbound = new Map<string, string[]>();
  const knownNormalized = new Set(pages.map((p) => normalizeUrlForMatch(p.url)));

  for (const p of pages) {
    inbound.set(p.url, []);
  }

  for (const source of pages) {
    if (source.status !== 'done' || !source.internalLinks) continue;
    const seenFromThisSource = new Set<string>();
    for (const targetRaw of source.internalLinks) {
      const normTarget = normalizeUrlForMatch(targetRaw);
      if (normTarget === normalizeUrlForMatch(source.url)) continue;
      if (!knownNormalized.has(normTarget) || seenFromThisSource.has(normTarget)) continue;
      seenFromThisSource.add(normTarget);

      const targetPage = pages.find((p) => normalizeUrlForMatch(p.url) === normTarget);
      if (targetPage) {
        const list = inbound.get(targetPage.url) ?? [];
        list.push(source.url);
        inbound.set(targetPage.url, list);
      }
    }
  }

  return inbound;
}

export function normalizeUrlForMatch(url: string): string {
  try {
    const parsed = new URL(url);
    const pathname = parsed.pathname === '/' ? '/' : parsed.pathname.replace(/\/+$/, '');
    return `${parsed.origin.toLowerCase()}${pathname.toLowerCase()}`;
  } catch {
    return url.trim().toLowerCase().replace(/\/+$/, '');
  }
}

export function auditUrlSlugs(pages: PageAuditResult[]): SlugIssue[] {
  const issues: SlugIssue[] = [];

  for (const p of pages) {
    const slug = p.path.split('/').pop() ?? '';
    if (!slug) continue;

    if (/^\d+$/.test(slug)) {
      issues.push({
        url: p.url,
        path: p.path,
        section: p.section,
        issueType: 'Числовой ID фотоальбома Nethouse',
        explanation: `URL вида /photoalbums/${slug} формируется конструктором Nethouse автоматически и не меняется в настройках фотогалереи. Для SEO-ранжирования задайте ключевой Title/Description в «SEO-настройки», добавьте текстовое описание работ и перелинкуйте альбом из статей и услуг.`,
      });
    }

    if (
      slug.includes('jelement') ||
      slug.includes('reputatcii') ||
      slug.includes('modele-') ||
      slug.includes('vizualizacia') ||
      slug.includes('annotirovannaia') ||
      slug.includes('neobkhodimuiu') ||
      slug.includes('obiasnit') ||
      slug.includes('dlja') ||
      slug.includes('dlya')
    ) {
      const hasMixedTranslit =
        (slug.includes('dlja') || slug.includes('jekspert') || slug.includes('jelement')) ||
        slug.includes('reputatcii') ||
        slug.includes('vizualizacia');
      if (hasMixedTranslit) {
        issues.push({
          url: p.url,
          path: p.path,
          section: p.section,
          issueType: 'Смешанная транслитерация или опечатка в URL',
          explanation:
            'В слаге используются разные стандарты транслитерации (j/ja/je/ii/ia) или опечатки («reputatcii», «modele-3d-vizualizacia»). На текущих проиндексированных страницах менять только через 301-редирект.',
        });
      }
    }

    if (slug.endsWith('-rezultat') || slug.includes('chto-takoe-biznesprotsess-i-kak-ego-uluchshit-s-inzhenernyim')) {
      issues.push({
        url: p.url,
        path: p.path,
        section: p.section,
        issueType: 'Обрезанный или слишком длинный URL-слаг',
        explanation:
          'Слаг превышает 60–65 символов и обрывается на середине фразы («...privesti-k-rezultat», «...s-inzhenernyim»). Рекомендуется ограничивать слаг 3–5 ключевыми словами.',
      });
    }
  }

  return issues;
}

const DENSITY_STOP_WORDS = new Set([
  'для', 'или', 'как', 'что', 'это', 'при', 'без', 'под', 'над', 'про', 'все',
  'от', 'по', 'на', 'из', 'в', 'и', 'к', 'с', 'у', 'о', 'за', 'не', 'но', 'до',
  'его', 'ее', 'их', 'они', 'она', 'оно', 'мы', 'вы', 'вас', 'вам', 'ваш', 'наш',
  'так', 'уже', 'еще', 'если', 'чтобы', 'когда', 'где', 'куда', 'почему', 'какой',
  'какая', 'какие', 'каких', 'который', 'которая', 'которое', 'которые', 'которых',
  'которого', 'которой', 'также', 'более', 'менее', 'очень', 'только', 'лишь',
  'быть', 'есть', 'будет', 'было', 'были', 'была', 'может', 'могут', 'можно',
  'нужно', 'надо', 'должен', 'должна', 'должны', 'этого', 'этом', 'этот', 'эта',
  'эти', 'этих', 'тому', 'того', 'тем', 'чем', 'того', 'причем', 'после', 'через',
  'между', 'перед', 'около', 'пока', 'даже', 'ведь', 'либо', 'тоже', 'себя',
  'свой', 'своей', 'своих', 'всех', 'всем', 'всего', 'всей', 'один', 'одна', 'одно',
  'два', 'три', 'раз', 'год', 'года', 'лет', 'время', 'случае', 'числе', 'чаще',
  'поэтому', 'однако', 'кроме', 'вместе', 'например', 'именно', 'просто', 'часто',
  'сайт', 'сайта', 'сайте', 'страница', 'страницы', 'подробнее', 'читать', 'далее',
  'павел', 'самута', 'павла', 'самуты', 'минск', 'беларусь', 'byn', 'руб',
  'позволяет', 'является', 'использовать', 'получить', 'сделать', 'выбрать',
  'данный', 'данной', 'данного', 'таким', 'образом', 'помощью', 'необходимо',
  'требуется', 'следующий', 'следующие', 'основных', 'основные', 'основной',
  'позволяют', 'используется', 'используются', 'выполнить', 'связаться', 'заказать',
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'are', 'you', 'your',
]);

function stemRussianWord(word: string): string {
  const normalized = word.toLowerCase().replace(/ё/g, 'е');
  if (normalized.length <= 4) return normalized;

  // Strip common Russian noun/adjective/verb inflectional suffixes while preserving >= 4 char stem
  const suffixes = [
    'иями', 'ями', 'ами', 'ого', 'его', 'ому', 'ему', 'ыми', 'ими', 'иях', 'ях', 'ах',
    'ость', 'ение', 'ание', 'ться', 'тся', 'уют', 'ием', 'ией', 'ов', 'ев', 'ей',
    'ом', 'ем', 'ам', 'ям', 'ой', 'ей', 'ый', 'ий', 'ая', 'яя', 'ое', 'ее', 'ые', 'ие',
    'их', 'ых', 'ую', 'юю', 'ия', 'ья', 'ье', 'ию', 'ать', 'ять', 'ить', 'еть',
    'а', 'я', 'о', 'е', 'и', 'ы', 'у', 'ю',
  ];

  for (const suffix of suffixes) {
    if (normalized.endsWith(suffix) && normalized.length - suffix.length >= 4) {
      return normalized.slice(0, normalized.length - suffix.length);
    }
  }
  return normalized;
}

export function computeSemanticDensity(
  pages: PageAuditResult[],
  limit = 10,
): {
  items: KeywordDensityItem[];
  totalWordsAnalyzed: number;
  scannedPagesCount: number;
} {
  const scanned = pages.filter((p) => p.status === 'done');
  if (scanned.length === 0) {
    return { items: [], totalWordsAnalyzed: 0, scannedPagesCount: 0 };
  }

  let totalWordsAnalyzed = 0;

  interface StemBucket {
    totalOccurrences: number;
    surfaceCounts: Map<string, number>;
    pageCounts: Map<
      string,
      { page: PageAuditResult; count: number; wordCount: number }
    >;
  }

  const buckets = new Map<string, StemBucket>();

  for (const page of scanned) {
    const sourceText = [
      page.title ?? '',
      (page.h1List ?? []).join(' '),
      page.extractedText || page.excerpt || '',
    ].join(' ');

    const rawTokens = sourceText
      .toLowerCase()
      .replace(/ё/g, 'е')
      .replace(/[^a-zа-я0-9-]+/gi, ' ')
      .split(/\s+/)
      .map((t) => t.replace(/^-+|-+$/g, ''))
      .filter(
        (t) =>
          t.length >= 3 &&
          !/^\d+$/.test(t) &&
          !DENSITY_STOP_WORDS.has(t),
      );

    // Use actual page wordCount (or fallback to extracted token count) for realistic density %
    const denomWords = Math.max(page.wordCount ?? 0, rawTokens.length, 1);
    totalWordsAnalyzed += denomWords;

    const seenInPage = new Map<string, number>();

    for (const token of rawTokens) {
      const stem = stemRussianWord(token);
      if (DENSITY_STOP_WORDS.has(stem)) continue;

      let bucket = buckets.get(stem);
      if (!bucket) {
        bucket = {
          totalOccurrences: 0,
          surfaceCounts: new Map(),
          pageCounts: new Map(),
        };
        buckets.set(stem, bucket);
      }

      bucket.totalOccurrences += 1;
      bucket.surfaceCounts.set(token, (bucket.surfaceCounts.get(token) ?? 0) + 1);
      seenInPage.set(stem, (seenInPage.get(stem) ?? 0) + 1);
    }

    for (const [stem, countOnPage] of seenInPage.entries()) {
      const bucket = buckets.get(stem);
      if (bucket) {
        bucket.pageCounts.set(page.url, {
          page,
          count: countOnPage,
          wordCount: denomWords,
        });
      }
    }
  }

  const sortedStems = Array.from(buckets.entries())
    .filter(([, b]) => b.totalOccurrences >= 2)
    .sort((a, b) => b[1].totalOccurrences - a[1].totalOccurrences)
    .slice(0, limit);

  const items: KeywordDensityItem[] = sortedStems.map(
    ([stem, bucket]) => {
      const sortedForms = Array.from(bucket.surfaceCounts.entries()).sort(
        (a, b) => b[1] - a[1],
      );
      const keyword = sortedForms[0]?.[0] ?? stem;
      const variants = sortedForms.slice(0, 4).map(([form]) => form);

      const pageEntries: KeywordPageDensity[] = Array.from(
        bucket.pageCounts.values(),
      ).map(({ page, count, wordCount }) => {
        const densityPct = Math.round((count / wordCount) * 10000) / 100;
        return {
          url: page.url,
          path: page.path,
          section: page.section,
          title: page.h1List?.[0] || page.title || page.path,
          count,
          wordCount,
          densityPct,
        };
      });

      const byDensity = [...pageEntries].sort(
        (a, b) => b.densityPct - a.densityPct,
      );
      const maxPageDensityPct = byDensity[0]?.densityPct ?? 0;

      // Ignore artificial spike on near-empty pages (< 50 words) unless it's severe
      const meaningfulStuffing = byDensity.some(
        (p) => p.wordCount >= 50 && p.densityPct >= 4.0,
      );
      const pagesCount = pageEntries.length;
      const siteDensityPct =
        totalWordsAnalyzed > 0
          ? Math.round((bucket.totalOccurrences / totalWordsAnalyzed) * 10000) / 100
          : 0;

      const spreadRatio = scanned.length > 0 ? pagesCount / scanned.length : 0;
      const cannibalizationThreshold = Math.max(4, Math.ceil(scanned.length * 0.25));

      let riskStatus: KeywordRiskStatus = 'normal';
      let riskExplanation =
        'Сбалансированное распределение ключа без признаков переспама.';

      if (meaningfulStuffing) {
        riskStatus = 'stuffing';
        const peak = byDensity.find((p) => p.wordCount >= 50 && p.densityPct >= 4.0);
        riskExplanation = `Риск переспама (Keyword Stuffing): на странице ${peak?.path} плотность достигает ${peak?.densityPct.toFixed(2)}% (норма до 3.5–4.0%).`;
      } else if (pagesCount >= cannibalizationThreshold && spreadRatio >= 0.25) {
        riskStatus = 'cannibalization';
        riskExplanation = `Высокий охват (${pagesCount} из ${scanned.length} стр.): ключ активно повторяется на множестве страниц — проверьте разграничение интентов.`;
      }

      const topPages = [...pageEntries]
        .sort((a, b) => b.count - a.count || b.densityPct - a.densityPct)
        .slice(0, 6);

      return {
        stem,
        keyword,
        variants,
        totalOccurrences: bucket.totalOccurrences,
        siteDensityPct,
        pagesCount,
        maxPageDensityPct,
        riskStatus,
        riskExplanation,
        topPages,
      };
    },
  );

  return {
    items,
    totalWordsAnalyzed,
    scannedPagesCount: scanned.length,
  };
}

export const ENGINEERING_INDUSTRY_TOPICS: IndustryKeywordTopic[] = [
  {
    id: 'fea-strength',
    topic: 'Прочностные расчеты и МКЭ (FEA / ANSYS)',
    category: 'Расчеты и CAE/CAM',
    recommendedPageType: 'Услуга + Статья',
    patterns: ['мкэ', 'fea', 'ansys', 'прочност', 'напряженно-деформирован', 'конечных элементов'],
    suggestedSlug: '/services/prochnostnye-raschety-mke-fea',
    suggestedTitle: 'Прочностные расчеты (МКЭ / FEA) конструкций и деталей на заказ',
    rationale: 'Один из самых высокомаржинальных B2B-запросов перед запуском изделия в металл или для обоснования конструкции в НИОКР.',
  },
  {
    id: '3d-scanning',
    topic: '3D-сканирование деталей и контроль геометрии (КИМ)',
    category: 'Услуги и инжиниринг',
    recommendedPageType: 'Услуга',
    patterns: ['3d-скан', '3d скан', 'сканирован', 'облако точек', 'лазерное сканирование', 'полигональн'],
    suggestedSlug: '/services/3d-skanirovanie-detalej-i-oborudovanija',
    suggestedTitle: '3D-сканирование деталей и узлов для реверс-инжиниринга',
    rationale: 'Смежный коммерческий спрос с реверс-инжинирингом: клиенты часто ищут именно 3D-сканирование изношенного узла.',
  },
  {
    id: 'molds-dies',
    topic: 'Проектирование пресс-форм, штампов и оснастки',
    category: 'Услуги и инжиниринг',
    recommendedPageType: 'Услуга',
    patterns: ['пресс-форм', 'прессформ', 'штамп', 'оснастк', 'литьев'],
    suggestedSlug: '/services/proektirovanie-press-form-i-osnastki',
    suggestedTitle: 'Проектирование пресс-форм для литья пластика и штамповой оснастки',
    rationale: 'Стабильный спрос от производителей серийных корпусов и пластиковых/листовых изделий.',
  },
  {
    id: 'tech-process-estd',
    topic: 'Технологическая подготовка производства (ЕСТД, техпроцессы)',
    category: 'Документация и стандарты',
    recommendedPageType: 'Услуга + Статья',
    patterns: ['естд', 'техпроцесс', 'маршрутн', 'технологическая подготовка', 'нормирование'],
    suggestedSlug: '/services/razrabotka-tehprocessov-estd',
    suggestedTitle: 'Разработка технологических процессов и маршрутных карт по ЕСТД',
    rationale: 'Логичное продолжение разработки КД: заводам нужен техпроцесс обработки и сборки под станочный парк.',
  },
  {
    id: 'tu-passport-re',
    topic: 'Технические условия (ТУ), паспорт изделия и РЭ',
    category: 'Документация и стандарты',
    recommendedPageType: 'Услуга',
    patterns: ['технические условия', 'паспорт издели', 'руководство по эксплуатац', 'эксплуатационная документац'],
    suggestedSlug: '/services/razrabotka-tu-pasporta-izdelija',
    suggestedTitle: 'Разработка ТУ, паспорта изделия и руководства по эксплуатации по ГОСТ',
    rationale: 'Обязательная документация для сертификации, тендеров и ввода оборудования в эксплуатацию.',
  },
  {
    id: 'prototyping-3dprint',
    topic: 'Прототипирование и подготовка моделей под 3D-печать (SLA/SLS/FDM)',
    category: 'Расчеты и CAE/CAM',
    recommendedPageType: 'Услуга + Статья',
    patterns: ['прототип', '3d-печат', '3d печат', 'аддитивн', 'sla', 'sls', 'fdm'],
    suggestedSlug: '/services/prototipirovanie-i-podgotovka-k-3d-pechati',
    suggestedTitle: 'Прототипирование деталей и адаптация 3D-моделей под промышленную 3D-печать',
    rationale: 'Быстрая проверка собираемости корпуса или узла до заказа дорогой оснастки.',
  },
  {
    id: 'gdt-tolerances',
    topic: 'Допуски формы и расположения поверхностей (GD&T / ГОСТ 2.308)',
    category: 'Документация и стандарты',
    recommendedPageType: 'Статья',
    patterns: ['gd&t', 'соосность', 'перпендикулярн', 'биени', 'позиционн', '2.308', 'допуски формы'],
    suggestedSlug: '/articles/dopuski-formy-i-raspolozhenija-gdt-gost',
    suggestedTitle: 'Допуски формы и расположения поверхностей на чертежах: ГОСТ 2.308 и GD&T',
    rationale: 'Усиливает кластер статей по чертежам (рядом с шероховатостью и прямолинейностью) и привлекает целевых конструкторов и заказчиков.',
  },
  {
    id: 'welded-structures',
    topic: 'Проектирование сварных металлоконструкций и КМД',
    category: 'Услуги и инжиниринг',
    recommendedPageType: 'Услуга + Статья',
    patterns: ['сварн', 'металлоконструкц', 'кмд', 'сварных швов', '2.312'],
    suggestedSlug: '/services/proektirovanie-svarnyh-metallokonstrukcij',
    suggestedTitle: 'Проектирование сварных рам, металлоконструкций и чертежи КМД',
    rationale: 'Востребованная ниша для промышленных рам, станин, конвейеров и производственного оборудования.',
  },
  {
    id: 'paper-digitization',
    topic: 'Оцифровка бумажных чертежей и перевод архивов в САПР',
    category: 'Услуги и инжиниринг',
    recommendedPageType: 'Услуга',
    patterns: ['оцифровк', 'векторизац', 'бумажн', 'архив'],
    suggestedSlug: '/services/ocifrovka-bumazhnyh-chertezhej-v-sapr',
    suggestedTitle: 'Оцифровка бумажных чертежей и перевод конструкторских архивов в 3D/CAD',
    rationale: 'Уже есть статья про инвестиции в оцифровку САПР, но отсутствует выделенная коммерческая страница услуги.',
  },
  {
    id: 'industrial-design',
    topic: 'Промышленный дизайн и эргономика оборудования',
    category: 'Услуги и инжиниринг',
    recommendedPageType: 'Услуга',
    patterns: ['промышленный дизайн', 'промдизайн', 'эргономик'],
    suggestedSlug: '/services/promyshlennyj-dizajn-i-ergonomika',
    suggestedTitle: 'Промышленный дизайн приборов, станков и корпусных изделий',
    rationale: 'Дополняет услуги проектирования корпусов и 3D-рендеринга для производителей серийных приборов.',
  },
  {
    id: 'author-supervision',
    topic: 'Авторский надзор и техническая приемка изготовления',
    category: 'Услуги и инжиниринг',
    recommendedPageType: 'Услуга',
    patterns: ['авторский надзор', 'приемк', 'контроль изготовлен', 'отк'],
    suggestedSlug: '/services/avtorskij-nadzor-proizvodstva',
    suggestedTitle: 'Авторский надзор конструктора и приемка деталей на производстве',
    rationale: 'Снимает главный страх B2B-клиента: кто проконтролирует завод-изготовитель и проверит соответствие КД.',
  },
  {
    id: 'bearings-shafts',
    topic: 'Расчет валов, посадок и подшипниковых узлов',
    category: 'Расчеты и CAE/CAM',
    recommendedPageType: 'Статья',
    patterns: ['подшипник', 'посадк', 'шпонк', 'шлиц', 'вал'],
    suggestedSlug: '/articles/raschet-valov-i-podshipnikovyh-uzlov',
    suggestedTitle: 'Выбор допусков, посадок и расчет подшипниковых узлов при проектировании',
    rationale: 'Органично дополняет услугу проектирования механических передач и шестерен.',
  },
  {
    id: 'reverse-engineering-core',
    topic: 'Реверс-инжиниринг деталей и импортозамещение',
    category: 'Услуги и инжиниринг',
    recommendedPageType: 'Услуга',
    patterns: ['реверс-инжиниринг', 'revers-inzhiniring', 'импортозамещ'],
    suggestedSlug: '/services/revers-inzhiniring',
    suggestedTitle: 'Реверс-инжиниринг деталей, узлов и оборудования на заказ',
    rationale: 'Базовый коммерческий флагман сайта для промышленных предприятий и ремонта импортного оборудования.',
  },
  {
    id: 'kd-eskd-core',
    topic: 'Разработка конструкторской документации (КД по ЕСКД)',
    category: 'Документация и стандарты',
    recommendedPageType: 'Услуга',
    patterns: ['конструкторск', 'ескд', 'konstruktorskaja-dokumentacija'],
    suggestedSlug: '/services/konstruktorskaja-dokumentacija',
    suggestedTitle: 'Разработка конструкторской документации по ЕСКД',
    rationale: 'Ключевое направление B2B-услуг и основа экспертного кластера статей по чертежам.',
  },
  {
    id: '3d-cad-core',
    topic: 'Промышленное 3D-моделирование и визуализация',
    category: 'Расчеты и CAE/CAM',
    recommendedPageType: 'Услуга',
    patterns: ['трехмерн', '3d-модел', 'trehmernoe-modelirovanie', 'рендеринг'],
    suggestedSlug: '/services/promyshlennoe-trehmernoe-modelirovanie',
    suggestedTitle: 'Промышленное 3D-моделирование в САПР',
    rationale: 'Обеспечивает входной спрос на CAD-моделирование с последующей передачей в производство или рендер.',
  },
  {
    id: 'sheet-metal-core',
    topic: 'Развертки листового металла и проектирование корпусов',
    category: 'Услуги и инжиниринг',
    recommendedPageType: 'Услуга',
    patterns: ['развертк', 'гибк', 'корпус', 'razvertki'],
    suggestedSlug: '/services/izgotovlenie-razvertki-dlja-gibki-lista',
    suggestedTitle: 'Изготовление разверток и проектирование корпусов из листового металла',
    rationale: 'Узкоспециализированная коммерческая ниша для лазерной резки и гибки металла.',
  },
  {
    id: 'gears-springs-core',
    topic: 'Механические передачи (шестерни) и расчет пружин',
    category: 'Расчеты и CAE/CAM',
    recommendedPageType: 'Услуга',
    patterns: ['передач', 'шестерн', 'пружин', 'pruzhin'],
    suggestedSlug: '/services/proektirovanie-jelementov-mehanicheskih-peredach',
    suggestedTitle: 'Проектирование зубчатых передач и расчет пружин',
    rationale: 'Высокочастотные инженерные расчетные задачи, хорошо конвертирующиеся в заказ КД.',
  },
  {
    id: 'tenders-rnd-core',
    topic: 'Инженерное сопровождение тендеров и НИОКР',
    category: 'Услуги и инжиниринг',
    recommendedPageType: 'Услуга',
    patterns: ['тендер', 'ниокр', 'tender', 'rnd'],
    suggestedSlug: '/services/inzhenernyj-predstavitel-zakazchika-tender',
    suggestedTitle: 'Инженерное сопровождение тендеров и НИОКР',
    rationale: 'Крупночековое направление для производственных контрактов и R&D-проектов.',
  },
  {
    id: 'line-stop-reverse-landing',
    topic: 'Реверс-инжиниринг при остановке линии (аварийный запуск)',
    category: 'Услуги и инжиниринг',
    recommendedPageType: 'Услуга',
    patterns: ['остановк', 'аварийн', 'сломанн', 'просто'],
    suggestedSlug: '/services/revers-inzhiniring-pri-ostanovke-linii',
    suggestedTitle: 'Срочный реверс-инжиниринг деталей при остановке линии и поломке станка',
    rationale: 'Отдельный мультилендинг под платную B2B-рекламу: главный инженер с вставшим станком ищет быстрый ответ по своему узлу, а не общую главную страницу.',
  },
  {
    id: 'import-substitution-parts',
    topic: 'Импортозамещение запчастей и уход от одного поставщика',
    category: 'Услуги и инжиниринг',
    recommendedPageType: 'Услуга',
    patterns: ['импортозамещ', 'аналог', 'санкц', 'поставщик'],
    suggestedSlug: '/services/importozameshchenie-zapchastej-i-uzlov',
    suggestedTitle: 'Импортозамещение импортных запчастей и разработка КД по образцу',
    rationale: 'Узкая посадочная страница для собственников и снабжения РФ/РБ/РК, закрывающая задачу снижения TCO и зависимости от OEM-поставщика.',
  },
  {
    id: 'fat-acceptance-supervision',
    topic: 'Независимый технадзор и приёмка оборудования у подрядчика (FAT)',
    category: 'Услуги и инжиниринг',
    recommendedPageType: 'Услуга',
    patterns: ['fat', 'технадзор', 'приемка оборудован', 'независим'],
    suggestedSlug: '/services/nezavisimyj-tehnadzor-i-priemka-fat',
    suggestedTitle: 'Независимый технадзор конструктора и приёмка оборудования (FAT)',
    rationale: 'Снимает риски брака при заказе оснастки и нестандартных станков у подрядчиков; высокочековая услуга сопровождения.',
  },
  {
    id: 'kd-acceptance-checklist',
    topic: 'Чек-лист приёмки КД от подрядчика: 12 критических ошибок',
    category: 'Документация и стандарты',
    recommendedPageType: 'Статья',
    patterns: ['12 критических', 'чек-лист приемки', 'ошибки кд'],
    suggestedSlug: '/articles/chek-list-priemki-kd-12-oshibok',
    suggestedTitle: 'Чек-лист приёмки КД от подрядчика: 12 критических ошибок до запуска в металл',
    rationale: 'Виральный B2B-магнит для репостов в инженерных чатах Telegram и LinkedIn с нативной перелинковкой на аудит КД.',
  },
  {
    id: 'downtime-vs-reverse-calc',
    topic: 'Калькулятор стоимости простоя оборудования vs реверс-инжиниринг',
    category: 'Расчеты и CAE/CAM',
    recommendedPageType: 'Статья',
    patterns: ['калькулятор', 'стоимость простоя', 'окупаемость реверс'],
    suggestedSlug: '/articles/kalkulyator-stoimosti-prostoya-linii',
    suggestedTitle: 'Калькулятор окупаемости: стоимость простоя линии vs реверс-инжиниринг',
    rationale: 'Интерактивный инструмент для ЛПР (финдиректора и главного инженера), который пересылают коллегам при согласовании бюджета.',
  },
];

export function analyzeContentGaps(
  pages: PageAuditResult[],
  customTopics: IndustryKeywordTopic[] = [],
): ContentGapResult[] {
  const allTopics = [...customTopics, ...ENGINEERING_INDUSTRY_TOPICS];

  return allTopics.map((topic) => {
    const normalizedPatterns = topic.patterns.map((p) =>
      p.toLowerCase().replace(/ё/g, 'е'),
    );

    const dedicatedMatches: ContentGapResult['dedicatedMatches'] = [];
    let bodyMentionPagesCount = 0;
    let totalBodyOccurrences = 0;

    for (const page of pages) {
      const slugNorm = page.path.toLowerCase().replace(/ё/g, 'е');
      const titleNorm = (page.title ?? '').toLowerCase().replace(/ё/g, 'е');
      const h1Norm = (page.h1List ?? []).join(' ').toLowerCase().replace(/ё/g, 'е');
      const headCombined = `${slugNorm} ${titleNorm} ${h1Norm}`;

      const isDedicated = normalizedPatterns.some((pat) =>
        headCombined.includes(pat),
      );

      if (isDedicated) {
        dedicatedMatches.push({
          url: page.url,
          path: page.path,
          title: page.h1List?.[0] || page.title || page.path,
          section: page.section,
        });
      }

      if (page.status === 'done') {
        const bodyNorm = (page.extractedText || page.excerpt || '')
          .toLowerCase()
          .replace(/ё/g, 'е');
        let pageOcc = 0;
        for (const pat of normalizedPatterns) {
          let idx = bodyNorm.indexOf(pat);
          while (idx !== -1) {
            pageOcc += 1;
            idx = bodyNorm.indexOf(pat, idx + pat.length);
          }
        }
        if (pageOcc > 0) {
          bodyMentionPagesCount += 1;
          totalBodyOccurrences += pageOcc;
        }
      }
    }

    let status: ContentGapStatus = 'gap';
    if (dedicatedMatches.length > 0) {
      status = 'covered';
    } else if (bodyMentionPagesCount > 0) {
      status = 'weak';
    }

    return {
      topic,
      status,
      dedicatedMatches,
      bodyMentionPagesCount,
      totalBodyOccurrences,
    };
  });
}

export function computeLinkEquityDistribution(
  pages: PageAuditResult[],
): LinkEquityDistribution {
  const scanned = pages.filter((p) => p.status === 'done');
  if (scanned.length === 0) {
    return {
      nodes: [],
      flows: [],
      sections: [],
      totalInternalLinks: 0,
      orphanCount: 0,
      weakCount: 0,
      healthyCount: 0,
    };
  }

  const normToPage = new Map<string, PageAuditResult>();
  for (const p of scanned) {
    normToPage.set(normalizeUrlForMatch(p.url), p);
  }

  const outboundMap = new Map<string, string[]>();
  const inboundMap = new Map<string, string[]>();
  for (const p of scanned) {
    outboundMap.set(p.url, []);
    inboundMap.set(p.url, []);
  }

  let totalInternalLinks = 0;

  for (const source of scanned) {
    const seenTargets = new Set<string>();
    const sourceNorm = normalizeUrlForMatch(source.url);

    for (const rawTarget of source.internalLinks ?? []) {
      const targetNorm = normalizeUrlForMatch(rawTarget);
      if (targetNorm === sourceNorm || seenTargets.has(targetNorm)) continue;
      const targetPage = normToPage.get(targetNorm);
      if (!targetPage) continue;

      seenTargets.add(targetNorm);
      outboundMap.get(source.url)?.push(targetPage.url);
      inboundMap.get(targetPage.url)?.push(source.url);
      totalInternalLinks += 1;
    }
  }

  // Iterative PageRank across scanned internal graph (damping = 0.85, 25 iterations)
  const n = scanned.length;
  const damping = 0.85;
  let ranks = new Map<string, number>();
  for (const p of scanned) {
    ranks.set(p.url, 1 / n);
  }

  for (let iter = 0; iter < 25; iter++) {
    const nextRanks = new Map<string, number>();
    let danglingMass = 0;

    for (const p of scanned) {
      if ((outboundMap.get(p.url)?.length ?? 0) === 0) {
        danglingMass += ranks.get(p.url) ?? 0;
      }
    }

    const baseScore = (1 - damping) / n + (damping * danglingMass) / n;
    for (const p of scanned) {
      let incomingSum = 0;
      for (const donorUrl of inboundMap.get(p.url) ?? []) {
        const donorOut = outboundMap.get(donorUrl)?.length ?? 1;
        incomingSum += (ranks.get(donorUrl) ?? 0) / donorOut;
      }
      nextRanks.set(p.url, baseScore + damping * incomingSum);
    }
    ranks = nextRanks;
  }

  const totalRankSum =
    Array.from(ranks.values()).reduce((acc, v) => acc + v, 0) || 1;

  const nodes: PageLinkEquityNode[] = scanned.map((p) => {
    const inboundFrom = inboundMap.get(p.url) ?? [];
    const outboundTo = outboundMap.get(p.url) ?? [];
    const inboundCount = inboundFrom.length;
    const outboundCount = outboundTo.length;
    const rawRank = ranks.get(p.url) ?? 0;
    const equitySharePct = Math.round((rawRank / totalRankSum) * 10000) / 100;

    let tier: ConnectivityTier = 'healthy';
    if (inboundCount === 0 && p.path !== '/') {
      tier = 'orphan';
    } else if (inboundCount <= 1 && p.path !== '/') {
      tier = 'weak';
    }

    return {
      url: p.url,
      path: p.path,
      section: p.section,
      title: p.h1List?.[0] || p.title || p.path,
      inboundCount,
      outboundCount,
      equityScore: Math.round(rawRank * n * 100) / 100,
      equitySharePct,
      tier,
      inboundFrom,
      outboundTo,
    };
  });

  const nodeByUrl = new Map(nodes.map((nd) => [nd.url, nd]));

  // Section-to-section flows
  const flowMap = new Map<string, SectionLinkFlow>();
  for (const src of nodes) {
    const weightPerLink =
      src.outboundCount > 0 ? src.equitySharePct / src.outboundCount : 0;
    for (const targetUrl of src.outboundTo) {
      const dst = nodeByUrl.get(targetUrl);
      if (!dst) continue;
      const key = `${src.section}__${dst.section}`;
      const existing = flowMap.get(key);
      if (existing) {
        existing.linkCount += 1;
        existing.equityFlow =
          Math.round((existing.equityFlow + weightPerLink) * 100) / 100;
      } else {
        flowMap.set(key, {
          source: src.section,
          target: dst.section,
          linkCount: 1,
          equityFlow: Math.round(weightPerLink * 100) / 100,
        });
      }
    }
  }

  const sectionOrder: PageSection[] = ['core', 'services', 'articles', 'photoalbums'];
  const sections: SectionEquitySummary[] = sectionOrder.map((sec) => {
    const secNodes = nodes.filter((nd) => nd.section === sec);
    return {
      section: sec,
      pagesCount: secNodes.length,
      outboundLinks: secNodes.reduce((s, nd) => s + nd.outboundCount, 0),
      inboundLinks: secNodes.reduce((s, nd) => s + nd.inboundCount, 0),
      totalEquityPct:
        Math.round(
          secNodes.reduce((s, nd) => s + nd.equitySharePct, 0) * 100,
        ) / 100,
      orphanCount: secNodes.filter((nd) => nd.tier === 'orphan').length,
      weakCount: secNodes.filter((nd) => nd.tier === 'weak').length,
    };
  });

  return {
    nodes: nodes.sort((a, b) => b.equitySharePct - a.equitySharePct),
    flows: Array.from(flowMap.values()).sort((a, b) => b.linkCount - a.linkCount),
    sections,
    totalInternalLinks,
    orphanCount: nodes.filter((nd) => nd.tier === 'orphan').length,
    weakCount: nodes.filter((nd) => nd.tier === 'weak').length,
    healthyCount: nodes.filter((nd) => nd.tier === 'healthy').length,
  };
}

function countWordSyllables(word: string): number {
  const lower = word.toLowerCase();
  const cyrillicVowels = lower.match(/[аеёиоуыэюя]/g);
  if (cyrillicVowels && cyrillicVowels.length > 0) {
    return cyrillicVowels.length;
  }
  const latinGroups = lower.match(/[aeiouy]+/g);
  if (latinGroups && latinGroups.length > 0) {
    return latinGroups.length;
  }
  // Numeric tokens or abbreviations (e.g., 3D, CAD, ГОСТ)
  return 1;
}

export function computeFleschKincaidReadability(
  page: Pick<PageAuditResult, 'status' | 'extractedText' | 'excerpt' | 'wordCount'>,
): ReadabilityMetrics {
  const raw = (page.extractedText || page.excerpt || '').trim();
  if (page.status !== 'done' || !raw) {
    return {
      score: null,
      gradeLevel: null,
      tier: 'insufficient',
      tierLabel: 'Нет данных',
      shortLabel: '—',
      avgWordsPerSentence: 0,
      avgSyllablesPerWord: 0,
      sentenceCount: 0,
      wordCount: 0,
    };
  }

  // Extract words (Cyrillic/Latin tokens, ignoring pure punctuation)
  const words = raw
    .replace(/[\u00A0\s]+/g, ' ')
    .match(/[a-zA-Zа-яА-ЯёЁ0-9]+(?:-[a-zA-Zа-яА-ЯёЁ0-9]+)*/g) ?? [];

  const lexicalWords = words.filter((w) => /[a-zA-Zа-яА-ЯёЁ]/.test(w));

  if (lexicalWords.length < 20) {
    return {
      score: null,
      gradeLevel: null,
      tier: 'insufficient',
      tierLabel: 'Мало текста (< 20 слов)',
      shortLabel: 'Мало текста',
      avgWordsPerSentence: 0,
      avgSyllablesPerWord: 0,
      sentenceCount: 0,
      wordCount: lexicalWords.length,
    };
  }

  // Normalize decimals (e.g. ГОСТ 2.308, 3.5) and common abbreviations before splitting sentences
  const sanitizedForSentences = raw
    .replace(/(\d)\.(\d)/g, '$1,$2')
    .replace(/\b(г|руб|коп|см|мм|м|рис|табл|др|пр|т\.д|т\.е|т\.п|млн|тыс)\./gi, '$1')
    .replace(/\.{2,}/g, '.');

  const sentences = sanitizedForSentences
    .split(/[.!?]+(?:\s+|$)/)
    .map((s) => s.trim())
    .filter((s) => /[a-zA-Zа-яА-ЯёЁ]{2,}/.test(s));

  const sentenceCount = Math.max(sentences.length, 1);
  const totalSyllables = lexicalWords.reduce(
    (sum, w) => sum + countWordSyllables(w),
    0,
  );

  const avgWordsPerSentence = lexicalWords.length / sentenceCount;
  const avgSyllablesPerWord = totalSyllables / lexicalWords.length;

  // Russian-adapted Flesch-Kincaid Reading Ease (I.V. Oborneva)
  const rawScore = 206.835 - 1.3 * avgWordsPerSentence - 60.1 * avgSyllablesPerWord;
  const score = Math.round(Math.max(0, Math.min(100, rawScore)) * 10) / 10;

  // Russian-adapted Flesch-Kincaid Grade Level
  const rawGrade = 0.5 * avgWordsPerSentence + 8.4 * avgSyllablesPerWord - 15.59;
  const gradeLevel = Math.round(Math.max(1, Math.min(20, rawGrade)) * 10) / 10;

  let tier: ReadabilityTier = 'optimal';
  let tierLabel = 'Оптимальный для B2B';
  let shortLabel = 'Опт.';

  if (score >= 60) {
    tier = 'easy';
    tierLabel = 'Легко читается';
    shortLabel = 'Легкий';
  } else if (score >= 40) {
    tier = 'optimal';
    tierLabel = 'Оптимальный (технический)';
    shortLabel = 'Опт.';
  } else if (score >= 20) {
    tier = 'hard';
    tierLabel = 'Сложный (много длинных фраз/терминов)';
    shortLabel = 'Сложн.';
  } else {
    tier = 'very_hard';
    tierLabel = 'Очень сложный (требует упрощения)';
    shortLabel = 'Тяжел.';
  }

  return {
    score,
    gradeLevel,
    tier,
    tierLabel,
    shortLabel,
    avgWordsPerSentence: Math.round(avgWordsPerSentence * 10) / 10,
    avgSyllablesPerWord: Math.round(avgSyllablesPerWord * 100) / 100,
    sentenceCount,
    wordCount: lexicalWords.length,
  };
}

export function computeConversionHeatmap(
  pages: PageAuditResult[],
): ConversionHeatmapSummary {
  const scanned = pages.filter((p) => p.status === 'done');
  if (scanned.length === 0) {
    return {
      pages: [],
      sections: [],
      recommendations: [],
      avgVisibilityScore: 0,
      overallTopHeat: 0,
      overallMiddleHeat: 0,
      overallBottomHeat: 0,
      blindHeroCount: 0,
      zeroCtaCount: 0,
    };
  }

  const ctaTriggerRegex =
    /(заказать|оставить заявку|связаться|консультац|расчет стоимости|написать|позвонить|обсудить проект)/gi;

  const placements: PageConversionPlacement[] = scanned.map((p) => {
    const formsCount = p.formsCount ?? 0;
    const ctaCount = p.ctaCount ?? 0;
    const phoneCount = p.phoneLinksCount ?? 0;
    const emailCount = p.emailLinksCount ?? 0;
    const messengerCount = p.messengerLinksCount ?? 0;
    const contactChannels = phoneCount + emailCount + messengerCount;
    const hasPriceMention = Boolean(p.hasPriceMention);
    const linksToContactsOrServices = (p.internalLinks ?? []).some(
      (u) => u.includes('/contacts') || u.includes('/services'),
    );

    const hasDomZoneData = Boolean(p.ctaZones);
    let topCtas = p.ctaZones?.top ?? 0;
    let middleCtas = p.ctaZones?.middle ?? 0;
    let bottomCtas = p.ctaZones?.bottom ?? 0;
    const detectedLabels = [...(p.ctaZones?.labels ?? [])];

    // Heuristic zone derivation for cached scan snapshots created prior to DOM zone extraction
    if (!hasDomZoneData) {
      const text = (p.extractedText || p.excerpt || '').toLowerCase();
      const headChunk = text.slice(0, Math.floor(text.length * 0.28));
      const midChunk = text.slice(
        Math.floor(text.length * 0.28),
        Math.floor(text.length * 0.72),
      );
      const tailChunk = text.slice(Math.floor(text.length * 0.72));

      const headMatches = headChunk.match(ctaTriggerRegex)?.length ?? 0;
      const midMatches = midChunk.match(ctaTriggerRegex)?.length ?? 0;
      const tailMatches = tailChunk.match(ctaTriggerRegex)?.length ?? 0;

      if (ctaCount > 0 || formsCount > 0) {
        topCtas =
          headMatches > 0 || p.section === 'services' || p.path === '/'
            ? Math.max(1, Math.min(ctaCount, headMatches || 1))
            : 0;
        middleCtas =
          midMatches > 0
            ? Math.max(1, Math.round(ctaCount * 0.4))
            : Math.max(0, ctaCount - topCtas - (formsCount > 0 ? 1 : 0));
        bottomCtas =
          formsCount > 0 || tailMatches > 0 || linksToContactsOrServices
            ? Math.max(1, formsCount + (tailMatches > 0 ? 1 : 0))
            : 0;
      } else if (linksToContactsOrServices || tailMatches > 0) {
        bottomCtas = 1;
      }

      if (formsCount > 0 && !detectedLabels.includes('Форма заявки')) {
        detectedLabels.push('Форма заявки');
      }
      if (messengerCount > 0 && !detectedLabels.includes('Мессенджеры')) {
        detectedLabels.push('Мессенджеры');
      }
      if (linksToContactsOrServices && detectedLabels.length === 0) {
        detectedLabels.push('Переход на /contacts или /services');
      }
    }

    // Zone heat scores (0–100)
    const topScore = Math.min(
      100,
      topCtas * 42 + (topCtas > 0 && hasPriceMention ? 16 : 0),
    );
    const middleScore = Math.min(
      100,
      middleCtas * 35 + (hasPriceMention ? 20 : 0) + (linksToContactsOrServices ? 15 : 0),
    );
    const bottomScore = Math.min(
      100,
      bottomCtas * 35 +
        formsCount * 30 +
        (contactChannels > 0 ? 20 : 0) +
        (linksToContactsOrServices ? 15 : 0),
    );

    // Weighted overall CTA visibility score (Hero 45%, Mid 25%, Bottom 30%)
    const visibilityScore = Math.round(
      Math.min(100, topScore * 0.45 + middleScore * 0.25 + bottomScore * 0.3),
    );

    let tier: ConversionVisibilityTier = 'partial';
    if (ctaCount === 0 && formsCount === 0 && bottomCtas === 0 && topCtas === 0) {
      tier = 'none';
    } else if (topCtas === 0) {
      tier = 'blind';
    } else if (visibilityScore >= 55 && (formsCount > 0 || ctaCount >= 2)) {
      tier = 'strong';
    }

    let layoutSuggestion = 'Размещение CTA сбалансировано по экранам.';
    if (tier === 'none') {
      layoutSuggestion =
        p.section === 'articles'
          ? 'В статье нет CTA-кнопок и форм: добавьте встроенный лид-магнит в середину и блок заказа услуги в конце.'
          : 'На странице полностью отсутствуют CTA и формы: разместите кнопку «Заказать расчет» на первом экране и форму внизу.';
    } else if (tier === 'blind') {
      layoutSuggestion =
        p.section === 'services'
          ? 'Услуга без CTA на первом экране (слепая зона): перенесите кнопку заявки и ориентир стоимости в Hero-блок.'
          : 'Первый экран без точки входа: добавьте заметную кнопку перехода к профильной услуге или мессенджеру выше сгиба.';
    } else if (formsCount === 0 && p.section === 'services') {
      layoutSuggestion =
        'Есть кнопки, но нет встроенной формы заявки: встройте форму сбора ТЗ/чертежа в нижней зоне страницы.';
    } else if (!hasPriceMention && p.section === 'services') {
      layoutSuggestion =
        'Добавьте ориентир цены («от ...») и сроков рядом с кнопкой первого экрана для роста CTR по CTA.';
    }

    return {
      url: p.url,
      path: p.path,
      section: p.section,
      title: p.h1List?.[0] || p.title || p.path,
      topScore,
      middleScore,
      bottomScore,
      topCtas,
      middleCtas,
      bottomCtas,
      formsCount,
      ctaCount,
      contactChannels,
      hasPriceMention,
      visibilityScore,
      tier,
      detectedLabels: detectedLabels.slice(0, 6),
      layoutSuggestion,
      hasDomZoneData,
    };
  });

  const sectionOrder: PageSection[] = ['core', 'services', 'articles', 'photoalbums'];
  const sections: SectionConversionHeat[] = sectionOrder
    .map((sec) => {
      const items = placements.filter((pl) => pl.section === sec);
      if (items.length === 0) {
        return {
          section: sec,
          pagesCount: 0,
          avgVisibilityScore: 0,
          topCoveragePct: 0,
          middleCoveragePct: 0,
          bottomCoveragePct: 0,
          formsCoveragePct: 0,
          priceCoveragePct: 0,
          blindHeroCount: 0,
          zeroCtaCount: 0,
        };
      }
      const len = items.length;
      return {
        section: sec,
        pagesCount: len,
        avgVisibilityScore: Math.round(
          items.reduce((s, i) => s + i.visibilityScore, 0) / len,
        ),
        topCoveragePct: Math.round(
          (items.filter((i) => i.topCtas > 0).length / len) * 100,
        ),
        middleCoveragePct: Math.round(
          (items.filter((i) => i.middleCtas > 0).length / len) * 100,
        ),
        bottomCoveragePct: Math.round(
          (items.filter((i) => i.bottomCtas > 0 || i.formsCount > 0).length / len) *
            100,
        ),
        formsCoveragePct: Math.round(
          (items.filter((i) => i.formsCount > 0).length / len) * 100,
        ),
        priceCoveragePct: Math.round(
          (items.filter((i) => i.hasPriceMention).length / len) * 100,
        ),
        blindHeroCount: items.filter((i) => i.topCtas === 0).length,
        zeroCtaCount: items.filter((i) => i.tier === 'none').length,
      };
    })
    .filter((s) => s.pagesCount > 0);

  const avgVisibilityScore = Math.round(
    placements.reduce((s, i) => s + i.visibilityScore, 0) / placements.length,
  );
  const overallTopHeat = Math.round(
    placements.reduce((s, i) => s + i.topScore, 0) / placements.length,
  );
  const overallMiddleHeat = Math.round(
    placements.reduce((s, i) => s + i.middleScore, 0) / placements.length,
  );
  const overallBottomHeat = Math.round(
    placements.reduce((s, i) => s + i.bottomScore, 0) / placements.length,
  );

  const blindHeroCount = placements.filter((i) => i.topCtas === 0).length;
  const zeroCtaCount = placements.filter((i) => i.tier === 'none').length;

  const servicesItems = placements.filter((i) => i.section === 'services');
  const servicesNoHeroCta = servicesItems.filter((i) => i.topCtas === 0).length;
  const servicesNoPrice = servicesItems.filter((i) => !i.hasPriceMention).length;
  const articlesItems = placements.filter((i) => i.section === 'articles');
  const articlesNoMidOrBottom = articlesItems.filter(
    (i) => i.middleCtas === 0 && i.bottomCtas === 0,
  ).length;
  const pagesNoForms = placements.filter(
    (i) => (i.section === 'services' || i.section === 'core') && i.formsCount === 0,
  ).length;

  const recommendations: LayoutRecommendation[] = [];

  if (servicesNoHeroCta > 0 || blindHeroCount > 0) {
    recommendations.push({
      id: 'hero-cta-gap',
      zone: 'top',
      priority: 'high',
      title: 'Устранить слепую зону на первом экране (Above the Fold)',
      affectedCount: servicesNoHeroCta > 0 ? servicesNoHeroCta : blindHeroCount,
      detail:
        servicesNoHeroCta > 0
          ? `На ${servicesNoHeroCta} из ${servicesItems.length} страниц услуг отсутствует кнопка действия в верхней четверти страницы.`
          : `${blindHeroCount} просканированных страниц не имеют CTA на первом экране.`,
      recommendation:
        'Добавьте компактный Hero-блок с заголовком H1, 2–3 буллетами выгоды и контрастной кнопкой «Рассчитать стоимость / Отправить ТЗ» + прямой ссылкой в Telegram/WhatsApp.',
    });
  }

  if (articlesNoMidOrBottom > 0) {
    recommendations.push({
      id: 'article-mid-bottom-funnel',
      zone: 'middle',
      priority: 'high',
      title: 'Встроить контекстные CTA-врезки в середину и финал статей (Nethouse)',
      affectedCount: articlesNoMidOrBottom,
      detail: `${articlesNoMidOrBottom} из ${articlesItems.length} информационных статей не содержат контекстного блока перехода к услуге или лид-формы в средней/нижней зоне.`,
      recommendation:
        'В разделе Nethouse «Статьи» (Редактор 2.0) вставьте блок «Лид-форма» и перелинковку на релевантную карточку из «Каталога товаров и услуг» после 40% текста и в конце статьи.',
    });
  }

  if (pagesNoForms > 0) {
    recommendations.push({
      id: 'bottom-lead-form',
      zone: 'bottom',
      priority: 'medium',
      title: 'Подключить штатный блок «Лид-форма» в нижней зоне макета Nethouse',
      affectedCount: pagesNoForms,
      detail: `${pagesNoForms} коммерческих и основных страниц не имеют встроенной HTML-формы в контентной зоне.`,
      recommendation:
        'Используйте инструмент Nethouse «Лид-форма и счетчик для акций» в нижней четверти макета и подключите онлайн-консультант через «Виджеты и приложения».',
    });
  }

  if (servicesNoPrice > 0) {
    recommendations.push({
      id: 'price-anchor-near-cta',
      zone: 'global',
      priority: 'medium',
      title: 'Добавить ориентир цены и сроков рядом с кнопками заказа',
      affectedCount: servicesNoPrice,
      detail: `На ${servicesNoPrice} из ${servicesItems.length} страниц услуг не обнаружено упоминание стоимости («от ... BYN/₽»).`,
      recommendation:
        'B2B-заказчики чаще нажимают на CTA, когда рядом с кнопкой указаны стартовый бюджет и срок («от 3 дней», «оценка по ТЗ за 2 часа»).',
    });
  }

  return {
    pages: placements.sort((a, b) => a.visibilityScore - b.visibilityScore),
    sections,
    recommendations,
    avgVisibilityScore,
    overallTopHeat,
    overallMiddleHeat,
    overallBottomHeat,
    blindHeroCount,
    zeroCtaCount,
  };
}

export interface CriticalSeoChecklistItem {
  id: SpecificSeoIssueFilter;
  title: string;
  description: string;
  recommendation: string;
}

export const CRITICAL_SEO_CHECKLIST: CriticalSeoChecklistItem[] = [
  {
    id: 'missing-h1',
    title: 'Отсутствует заголовок H1',
    description: 'Страницы без главного заголовка <h1> в основной контентной области.',
    recommendation: 'В редакторе страницы Nethouse (Каталог/Статьи/Текстовые страницы) задайте ровно один главный заголовок H1.',
  },
  {
    id: 'missing-desc',
    title: 'Пустой Meta Description',
    description: 'Отсутствует мета-описание для поискового сниппета Google и Яндекса.',
    recommendation: 'Заполните поле Description (120–160 симв.) в разделе Nethouse «SEO-настройки» конкретной страницы.',
  },
  {
    id: 'broken-links',
    title: 'Битые ссылки и ошибки HTTP',
    description: 'Страницы с пустыми/якорными заглушками (href="#", javascript:) или ошибкой ответа сервера (4xx/5xx).',
    recommendation: 'Проверьте ссылки в визуальном редакторе Nethouse (Статьи, Услуги, Меню) и замените заглушки на рабочие URL.',
  },
  {
    id: 'missing-title',
    title: 'Отсутствует тег <title>',
    description: 'Не заполнен основной SEO-заголовок <title> страницы.',
    recommendation: 'Укажите уникальный Title (45–65 симв.) в настройках страницы Nethouse («SEO-настройки»).',
  },
  {
    id: 'noindex',
    title: 'Закрыты от индексации (noindex)',
    description: 'Мета-тег robots содержит директиву noindex и исключает URL из поиска.',
    recommendation: 'В панели управления Nethouse («SEO-настройки») снимите запрет индексации для целевых страниц.',
  },
  {
    id: 'no-cta-service',
    title: 'Коммерческие страницы услуг без CTA и форм',
    description: 'На страницах раздела «Услуги» не найдены кнопки заказа или формы заявки.',
    recommendation: 'Добавьте штатный блок Nethouse «Лид-форма», кнопку заказа в карточке «Каталога товаров и услуг» и контакты.',
  },
];

export function matchesSpecificSeoIssue(
  page: PageAuditResult,
  issueId: SpecificSeoIssueFilter,
): boolean {
  if (issueId === 'broken-links') {
    return (
      page.status === 'error' ||
      (page.httpStatus !== undefined && page.httpStatus >= 400) ||
      (page.status === 'done' && (page.brokenHrefCount ?? 0) > 0)
    );
  }
  if (page.status !== 'done') return false;

  switch (issueId) {
    case 'missing-h1':
      return (page.h1List?.length ?? 0) === 0;
    case 'missing-desc':
      return !page.description || page.description.trim().length === 0;
    case 'missing-title':
      return !page.title || page.title.trim().length === 0;
    case 'noindex':
      return Boolean(page.noindex);
    case 'no-cta-service':
      return (
        page.section === 'services' &&
        (page.ctaCount ?? 0) === 0 &&
        (page.formsCount ?? 0) === 0
      );
    default:
      return false;
  }
}

export function extractTopKeywordsFromText(
  sourceText: string,
  wordCountHint = 0,
  limit = 6,
): {
  topKeywords: CompetitorKeywordMetric[];
  avgTopKeywordDensityPct: number;
  stemDensityMap: Map<string, number>;
} {
  const rawTokens = sourceText
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^a-zа-я0-9-]+/gi, ' ')
    .split(/\s+/)
    .map((t) => t.replace(/^-+|-+$/g, ''))
    .filter(
      (t) =>
        t.length >= 3 &&
        !/^\d+$/.test(t) &&
        !DENSITY_STOP_WORDS.has(t),
    );

  const denomWords = Math.max(wordCountHint, rawTokens.length, 1);
  const buckets = new Map<
    string,
    { count: number; surfaceCounts: Map<string, number> }
  >();

  for (const token of rawTokens) {
    const stem = stemRussianWord(token);
    if (DENSITY_STOP_WORDS.has(stem)) continue;
    let bucket = buckets.get(stem);
    if (!bucket) {
      bucket = { count: 0, surfaceCounts: new Map() };
      buckets.set(stem, bucket);
    }
    bucket.count += 1;
    bucket.surfaceCounts.set(token, (bucket.surfaceCounts.get(token) ?? 0) + 1);
  }

  const stemDensityMap = new Map<string, number>();
  for (const [stem, bucket] of buckets.entries()) {
    stemDensityMap.set(
      stem,
      Math.round((bucket.count / denomWords) * 10000) / 100,
    );
  }

  const topKeywords: CompetitorKeywordMetric[] = Array.from(buckets.entries())
    .filter(([, b]) => b.count >= 2)
    .sort((a, b) => b[1].count - a[1].count)
    .slice(0, limit)
    .map(([stem, bucket]) => {
      const topForm =
        Array.from(bucket.surfaceCounts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] ??
        stem;
      return {
        stem,
        keyword: topForm,
        count: bucket.count,
        densityPct: Math.round((bucket.count / denomWords) * 10000) / 100,
      };
    });

  const avgTopKeywordDensityPct =
    topKeywords.length > 0
      ? Math.round(
          (topKeywords.reduce((s, k) => s + k.densityPct, 0) /
            topKeywords.length) *
            100,
        ) / 100
      : 0;

  return { topKeywords, avgTopKeywordDensityPct, stemDensityMap };
}

export function computeLighthouseMetrics(input: {
  responseTimeMs: number;
  htmlSizeKb: number;
  textToHtmlRatio: number;
  imagesTotal: number;
  imagesMissingAlt: number;
  imagesMissingDimensions: number;
  titleLength: number;
  descriptionLength: number;
  h1Count: number;
  headingsCount: number;
  hasCanonical: boolean;
  hasOgTags: boolean;
  hasSchema: boolean;
  hasViewport?: boolean;
  blockingScriptsCount?: number;
  stylesheetsCount?: number;
  domNodesCount?: number;
  isHttps?: boolean;
}): LighthouseMetricsEstimate {
  const ttfb = Math.max(0, input.responseTimeMs);
  const htmlKb = Math.max(0, input.htmlSizeKb);
  const blockingScripts = input.blockingScriptsCount ?? 0;
  const stylesheets = input.stylesheetsCount ?? 0;
  const domNodes = input.domNodesCount ?? 0;
  const imgTotal = Math.max(0, input.imagesTotal);
  const missingDimRatio =
    imgTotal > 0 ? Math.min(1, input.imagesMissingDimensions / imgTotal) : 0;
  const missingAltRatio =
    imgTotal > 0 ? Math.min(1, input.imagesMissingAlt / imgTotal) : 0;

  // Performance Score (0-100)
  let perf = 100;
  if (ttfb > 200) {
    perf -= Math.min(35, Math.round(((ttfb - 200) / 1800) * 35));
  }
  if (htmlKb > 70) {
    perf -= Math.min(20, Math.round(((htmlKb - 70) / 250) * 20));
  }
  if (blockingScripts > 2) {
    perf -= Math.min(18, (blockingScripts - 2) * 3);
  }
  if (stylesheets > 3) {
    perf -= Math.min(10, (stylesheets - 3) * 2);
  }
  if (domNodes > 1000) {
    perf -= Math.min(12, Math.round(((domNodes - 1000) / 2000) * 12));
  }
  if (input.textToHtmlRatio < 8) {
    perf -= 6;
  }
  perf -= Math.round(missingDimRatio * 10);
  const performanceScore = Math.max(15, Math.min(100, perf));

  // Estimated LCP heuristic (ms)
  const estimatedLcpMs = Math.round(
    ttfb +
      htmlKb * 1.9 +
      blockingScripts * 95 +
      stylesheets * 65 +
      (input.textToHtmlRatio < 10 ? 220 : 90) +
      450,
  );

  let clsRisk: 'low' | 'medium' | 'high' = 'low';
  if (imgTotal > 0 && missingDimRatio >= 0.6) {
    clsRisk = 'high';
  } else if (imgTotal > 0 && missingDimRatio >= 0.25) {
    clsRisk = 'medium';
  }

  // SEO Score (0-100)
  let seo = 0;
  if (input.titleLength > 0) {
    seo += input.titleLength >= 30 && input.titleLength <= 65 ? 20 : 12;
  }
  if (input.descriptionLength > 0) {
    seo += input.descriptionLength >= 100 && input.descriptionLength <= 165 ? 20 : 12;
  }
  if (input.h1Count === 1) {
    seo += 15;
  } else if (input.h1Count > 1) {
    seo += 8;
  }
  if (input.hasCanonical) seo += 15;
  if (input.hasOgTags) seo += 10;
  if (input.hasSchema) seo += 10;
  seo += Math.round((1 - missingAltRatio) * 10);
  const seoScore = Math.max(0, Math.min(100, seo));

  // Accessibility Score (0-100)
  let a11y = 0;
  a11y += input.hasViewport !== false ? 25 : 0;
  a11y += input.h1Count === 1 ? 15 : input.h1Count > 1 ? 8 : 0;
  a11y += input.headingsCount >= 2 ? 12 : input.headingsCount === 1 ? 6 : 0;
  a11y += Math.round((1 - missingAltRatio) * 35);
  a11y += input.textToHtmlRatio >= 10 ? 13 : input.textToHtmlRatio >= 5 ? 8 : 3;
  const accessibilityScore = Math.max(0, Math.min(100, a11y));

  // Best Practices Score (0-100)
  let bp = 100;
  if (input.isHttps === false) bp -= 30;
  bp -= Math.round(missingDimRatio * 22);
  if (blockingScripts > 5) bp -= Math.min(20, (blockingScripts - 5) * 3);
  if (!input.hasCanonical) bp -= 10;
  if (!input.hasOgTags) bp -= 8;
  if (!input.hasSchema) bp -= 8;
  const bestPracticesScore = Math.max(15, Math.min(100, bp));

  return {
    performanceScore,
    seoScore,
    accessibilityScore,
    bestPracticesScore,
    estimatedLcpMs,
    clsRisk,
    responseTimeMs: Math.round(ttfb),
    htmlSizeKb: Math.round(htmlKb * 10) / 10,
    blockingScriptsCount: input.blockingScriptsCount,
    stylesheetsCount: input.stylesheetsCount,
    domNodesCount: input.domNodesCount,
  };
}

export function computeSiteBenchmarkBaseline(
  pages: PageAuditResult[],
  sectionFilter: PageSection | 'all' = 'all',
): SiteBenchmarkBaseline {
  const scanned = pages.filter(
    (p) =>
      p.status === 'done' &&
      (sectionFilter === 'all' || p.section === sectionFilter),
  );

  if (scanned.length === 0) {
    return {
      pagesCount: 0,
      avgWordCount: 0,
      avgTextToHtmlRatio: 0,
      avgHeadingsCount: 0,
      avgImagesTotal: 0,
      avgCtaCount: 0,
      avgFormsCount: 0,
      schemaCoveragePct: 0,
      ogCoveragePct: 0,
      avgReadabilityScore: null,
      topKeywords: [],
      avgTopKeywordDensityPct: 0,
      stemDensityMap: new Map(),
      lighthouse: {
        performanceScore: 0,
        seoScore: 0,
        accessibilityScore: 0,
        bestPracticesScore: 0,
        estimatedLcpMs: 0,
        clsRisk: 'low',
        responseTimeMs: 0,
        htmlSizeKb: 0,
      },
    };
  }

  const len = scanned.length;
  const avgWordCount = Math.round(
    scanned.reduce((s, p) => s + (p.wordCount ?? 0), 0) / len,
  );
  const avgTextToHtmlRatio =
    Math.round(
      (scanned.reduce((s, p) => s + (p.textToHtmlRatio ?? 0), 0) / len) * 10,
    ) / 10;
  const avgHeadingsCount =
    Math.round(
      (scanned.reduce((s, p) => s + (p.headings?.length ?? 0), 0) / len) * 10,
    ) / 10;
  const avgImagesTotal =
    Math.round(
      (scanned.reduce((s, p) => s + (p.imagesTotal ?? 0), 0) / len) * 10,
    ) / 10;
  const avgCtaCount =
    Math.round(
      (scanned.reduce((s, p) => s + (p.ctaCount ?? 0), 0) / len) * 10,
    ) / 10;
  const avgFormsCount =
    Math.round(
      (scanned.reduce((s, p) => s + (p.formsCount ?? 0), 0) / len) * 10,
    ) / 10;

  const schemaCoveragePct = Math.round(
    (scanned.filter((p) => (p.schemaTypes?.length ?? 0) > 0).length / len) * 100,
  );
  const ogCoveragePct = Math.round(
    (scanned.filter((p) => Boolean(p.ogTitle) && Boolean(p.ogImage)).length / len) *
      100,
  );

  const readabilityScores = scanned
    .map((p) => computeFleschKincaidReadability(p).score)
    .filter((s): s is number => s !== null);
  const avgReadabilityScore =
    readabilityScores.length > 0
      ? Math.round(
          (readabilityScores.reduce((a, b) => a + b, 0) /
            readabilityScores.length) *
            10,
        ) / 10
      : null;

  const combinedText = scanned
    .map((p) =>
      [p.title ?? '', (p.h1List ?? []).join(' '), p.extractedText || p.excerpt || ''].join(
        ' ',
      ),
    )
    .join(' ');
  const totalWordsSum = scanned.reduce((s, p) => s + (p.wordCount ?? 0), 0);
  const { topKeywords, avgTopKeywordDensityPct, stemDensityMap } =
    extractTopKeywordsFromText(combinedText, totalWordsSum, 6);

  const pageLighthouses = scanned.map((p) =>
    computeLighthouseMetrics({
      responseTimeMs: p.responseTimeMs ?? 0,
      htmlSizeKb: p.htmlSizeKb ?? 0,
      textToHtmlRatio: p.textToHtmlRatio ?? 0,
      imagesTotal: p.imagesTotal ?? 0,
      imagesMissingAlt: p.imagesMissingAlt ?? 0,
      imagesMissingDimensions: p.imagesMissingDimensions ?? 0,
      titleLength: p.titleLength ?? 0,
      descriptionLength: p.descriptionLength ?? 0,
      h1Count: p.h1List?.length ?? 0,
      headingsCount: p.headings?.length ?? 0,
      hasCanonical: Boolean(p.canonical),
      hasOgTags: Boolean(p.ogTitle) && Boolean(p.ogImage),
      hasSchema: (p.schemaTypes?.length ?? 0) > 0,
      hasViewport: true,
      isHttps: p.url.startsWith('https://'),
    }),
  );

  const avgPerf = Math.round(
    pageLighthouses.reduce((s, l) => s + l.performanceScore, 0) / len,
  );
  const avgSeo = Math.round(
    pageLighthouses.reduce((s, l) => s + l.seoScore, 0) / len,
  );
  const avgA11y = Math.round(
    pageLighthouses.reduce((s, l) => s + l.accessibilityScore, 0) / len,
  );
  const avgBp = Math.round(
    pageLighthouses.reduce((s, l) => s + l.bestPracticesScore, 0) / len,
  );
  const avgLcp = Math.round(
    pageLighthouses.reduce((s, l) => s + l.estimatedLcpMs, 0) / len,
  );
  const avgTtfb = Math.round(
    pageLighthouses.reduce((s, l) => s + l.responseTimeMs, 0) / len,
  );
  const avgHtmlKb =
    Math.round(
      (pageLighthouses.reduce((s, l) => s + l.htmlSizeKb, 0) / len) * 10,
    ) / 10;

  const highRiskCount = pageLighthouses.filter((l) => l.clsRisk === 'high').length;
  const medRiskCount = pageLighthouses.filter((l) => l.clsRisk === 'medium').length;
  const clsRisk: 'low' | 'medium' | 'high' =
    highRiskCount >= len * 0.4
      ? 'high'
      : highRiskCount + medRiskCount >= len * 0.4
        ? 'medium'
        : 'low';

  return {
    pagesCount: len,
    avgWordCount,
    avgTextToHtmlRatio,
    avgHeadingsCount,
    avgImagesTotal,
    avgCtaCount,
    avgFormsCount,
    schemaCoveragePct,
    ogCoveragePct,
    avgReadabilityScore,
    topKeywords,
    avgTopKeywordDensityPct,
    stemDensityMap,
    lighthouse: {
      performanceScore: avgPerf,
      seoScore: avgSeo,
      accessibilityScore: avgA11y,
      bestPracticesScore: avgBp,
      estimatedLcpMs: avgLcp,
      clsRisk,
      responseTimeMs: avgTtfb,
      htmlSizeKb: avgHtmlKb,
    },
  };
}

const SECTION_WORD_TARGETS: Record<PageSection, number> = {
  core: 300,
  services: 450,
  articles: 800,
  photoalbums: 120,
};

function classifyDensityTier(score: number): ContentDensityTier {
  if (score < 40) return 'critical_gap';
  if (score < 70) return 'deficit';
  if (score < 90) return 'optimal';
  return 'rich';
}

export function computeContentDensityGaps(
  pages: PageAuditResult[],
): ContentDensityGapSummary {
  const scanned = pages.filter((p) => p.status === 'done');
  if (scanned.length === 0) {
    return {
      sections: [],
      pages: [],
      totalScanned: 0,
      totalGapPages: 0,
      totalCriticalGapPages: 0,
      avgOverallScore: 0,
      weakestSection: null,
    };
  }

  const pageItems: PageContentDensityItem[] = scanned.map((p) => {
    const targetWords = SECTION_WORD_TARGETS[p.section] ?? 350;
    const wordCount = p.wordCount ?? 0;
    const wordRatioPct = Math.min(120, Math.round((wordCount / targetWords) * 100));
    const clampedWordScore = Math.min(100, wordRatioPct);
    const missingWords = Math.max(0, targetWords - wordCount);

    const textToHtmlRatio = p.textToHtmlRatio ?? 0;
    // Target healthy text-to-HTML ratio in Nethouse templates is ~12%+
    const textRatioScore = Math.min(100, Math.round((textToHtmlRatio / 12) * 100));

    const headingsCount = p.headings?.length ?? 0;
    const h2h3Count = (p.headings ?? []).filter(
      (h) => h.level === 2 || h.level === 3,
    ).length;
    const paragraphCount = p.paragraphCount ?? 0;
    const listCount = p.listCount ?? 0;
    const tableCount = p.tableCount ?? 0;

    // Structural density score (0-100) tailored by section expectations
    let structureScore = 0;
    if (p.section === 'photoalbums') {
      structureScore = Math.min(
        100,
        (paragraphCount >= 2 ? 45 : paragraphCount * 20) +
          (headingsCount >= 1 ? 35 : 0) +
          (listCount > 0 ? 20 : 0),
      );
    } else {
      structureScore = Math.min(
        100,
        (h2h3Count >= 3 ? 38 : h2h3Count * 13) +
          (paragraphCount >= 5 ? 32 : paragraphCount * 6) +
          (listCount >= 1 ? 18 : 0) +
          (tableCount >= 1 ? 12 : 0),
      );
    }

    // Semantic richness: unique stems in title + H1 + extracted text
    const textSource = [
      p.title ?? '',
      (p.h1List ?? []).join(' '),
      p.extractedText || p.excerpt || '',
    ].join(' ');
    const tokens = textSource
      .toLowerCase()
      .replace(/ё/g, 'е')
      .replace(/[^a-zа-я0-9-]+/gi, ' ')
      .split(/\s+/)
      .filter((t) => t.length >= 4 && !/^\d+$/.test(t) && !DENSITY_STOP_WORDS.has(t));
    const uniqueStems = new Set(tokens.map(stemRussianWord));
    const targetStems = p.section === 'articles' ? 75 : p.section === 'photoalbums' ? 20 : 45;
    const semanticScore = Math.min(
      100,
      Math.round((uniqueStems.size / targetStems) * 100),
    );

    const overallDensityScore = Math.round(
      clampedWordScore * 0.45 +
        textRatioScore * 0.2 +
        structureScore * 0.2 +
        semanticScore * 0.15,
    );

    const tier = classifyDensityTier(overallDensityScore);

    let recommendation = 'Плотность контента соответствует целевому уровню раздела.';
    if (missingWords > 0 && p.section === 'articles') {
      recommendation = `Добавьте ~${missingWords} слов в разделе Nethouse «Статьи»: разберите допуски по ГОСТ/ЕСКД, добавьте 2–3 подзаголовка H2, список и перелинковку на услугу.`;
    } else if (missingWords > 0 && p.section === 'services') {
      recommendation = `Допишите ~${missingWords} слов в карточке «Каталога товаров и услуги»: опишите состав работ, входные данные, форматы выдачи (STEP/DXF) и сроки.`;
    } else if (missingWords > 0 && p.section === 'photoalbums') {
      recommendation = `Добавьте ~${missingWords} слов описания в «Фотогалерее» Nethouse: укажите задачу клиента, САПР и результат проекта.`;
    } else if (missingWords > 0) {
      recommendation = `Расширьте текст на ~${missingWords} слов в разделе «Текстовые страницы» и добавьте структурированные блоки.`;
    } else if (h2h3Count === 0 && p.section !== 'photoalbums') {
      recommendation = 'Объём текста достаточен, но не хватает подзаголовков H2–H3 и списков для сканируемости.';
    } else if (textToHtmlRatio < 8) {
      recommendation = 'Низкая доля полезного текста относительно HTML-кода: добавьте экспертные абзацы или таблицу характеристик.';
    }

    return {
      url: p.url,
      path: p.path,
      section: p.section,
      title: p.h1List?.[0] || p.title || p.path,
      wordCount,
      targetWords,
      wordRatioPct,
      missingWords,
      textToHtmlRatio,
      headingsCount,
      h2h3Count,
      paragraphCount,
      listCount,
      tableCount,
      structureScore,
      semanticScore,
      overallDensityScore,
      tier,
      recommendation,
    };
  });

  const sectionOrder: PageSection[] = ['core', 'services', 'articles', 'photoalbums'];
  const sections: SectionContentDensityRow[] = sectionOrder
    .map((sec) => {
      const items = pageItems.filter((i) => i.section === sec);
      if (items.length === 0) return null;
      const len = items.length;
      const targetWords = SECTION_WORD_TARGETS[sec];
      const avgWordCount = Math.round(
        items.reduce((s, i) => s + i.wordCount, 0) / len,
      );
      const wordDepthPct = Math.min(
        100,
        Math.round((avgWordCount / targetWords) * 100),
      );
      const avgTextToHtmlRatio =
        Math.round(
          (items.reduce((s, i) => s + i.textToHtmlRatio, 0) / len) * 10,
        ) / 10;
      const textRatioPctScore = Math.min(
        100,
        Math.round((avgTextToHtmlRatio / 12) * 100),
      );
      const avgStructureScore = Math.round(
        items.reduce((s, i) => s + i.structureScore, 0) / len,
      );
      const avgSemanticScore = Math.round(
        items.reduce((s, i) => s + i.semanticScore, 0) / len,
      );
      const overallScore = Math.round(
        items.reduce((s, i) => s + i.overallDensityScore, 0) / len,
      );
      const gapPagesCount = items.filter(
        (i) => i.tier === 'critical_gap' || i.tier === 'deficit',
      ).length;
      const criticalGapCount = items.filter(
        (i) => i.tier === 'critical_gap',
      ).length;
      const gapSharePct = Math.round((gapPagesCount / len) * 100);

      return {
        section: sec,
        pagesCount: len,
        targetWords,
        avgWordCount,
        wordDepthPct,
        avgTextToHtmlRatio,
        textRatioPctScore,
        avgStructureScore,
        avgSemanticScore,
        overallScore,
        gapPagesCount,
        criticalGapCount,
        gapSharePct,
        tier: classifyDensityTier(overallScore),
      };
    })
    .filter((row): row is SectionContentDensityRow => row !== null);

  const totalGapPages = pageItems.filter(
    (i) => i.tier === 'critical_gap' || i.tier === 'deficit',
  ).length;
  const totalCriticalGapPages = pageItems.filter(
    (i) => i.tier === 'critical_gap',
  ).length;
  const avgOverallScore = Math.round(
    pageItems.reduce((s, i) => s + i.overallDensityScore, 0) / pageItems.length,
  );
  const weakestSection =
    [...sections].sort((a, b) => a.overallScore - b.overallScore)[0]?.section ??
    null;

  return {
    sections,
    pages: pageItems.sort((a, b) => a.overallDensityScore - b.overallDensityScore),
    totalScanned: pageItems.length,
    totalGapPages,
    totalCriticalGapPages,
    avgOverallScore,
    weakestSection,
  };
}

export function computeBusinessAuditFramework(
  pages: PageAuditResult[],
): BusinessAuditFrameworkSummary {
  const finished = pages.filter((p) => p.status === 'done' || p.status === 'error');
  const scanned = pages.filter((p) => p.status === 'done');

  if (finished.length === 0) {
    return {
      scannedCount: 0,
      overallReadinessPct: 0,
      pillars: [],
      pavelsamutaGrowthTracks: [],
      heroAudit: null,
      workingFoundations: [],
      caseProofClaims: [],
      homepageSequence: [],
      entryScenarios: [],
      enterpriseHandoffDocs: [],
      technicalPdfFilesDetected: [],
      unverifiedSeparately: [],
      actionPriorityMatrix: [],
      navigationAudit: null,
      commercialRiskSignals: [],
      caseFactsRegistry: [],
      dc36PostDraft: {
        scene: '',
        singleObject: '',
        numbersViaAnalogies: '',
        failureMoment: '',
      },
      serviceProtocolRows: [],
      serviceGroupBlueprints: [],
    };
  }

  const makeCheck = (
    id: string,
    pillar: BusinessAuditCheckItem['pillar'],
    title: string,
    description: string,
    priority: 'high' | 'medium',
    fixRecommendation: string,
    pool: PageAuditResult[],
    evaluateFailure: (p: PageAuditResult) => string | null,
  ): BusinessAuditCheckItem => {
    const affectedPages: BusinessAuditCheckItem['affectedPages'] = [];
    for (const p of pool) {
      const reason = evaluateFailure(p);
      if (reason) {
        affectedPages.push({
          url: p.url,
          path: p.path,
          section: p.section,
          reason,
        });
      }
    }
    const totalChecked = pool.length;
    const passedCount = Math.max(0, totalChecked - affectedPages.length);
    const passRatePct =
      totalChecked > 0 ? Math.round((passedCount / totalChecked) * 100) : 100;

    return {
      id,
      pillar,
      title,
      description,
      affectedPages,
      totalChecked,
      passedCount,
      passRatePct,
      priority,
      fixRecommendation,
    };
  };

  // 1. Tech & UX Pillar
  const techChecks: BusinessAuditCheckItem[] = [
    makeCheck(
      'speed-ttfb',
      'tech_ux',
      'Скорость загрузки и вес изображений',
      'Время ответа сервера TTFB <= 800 мс и заданные размеры width/height у изображений (без сдвигов CLS).',
      'high',
      'Сожмите тяжелые изображения в каталоге/статьях Nethouse и проверьте лишние скрипты в «Виджеты и приложения».',
      scanned,
      (p) => {
        const slow = (p.responseTimeMs ?? 0) > 800;
        const missingDims = (p.imagesMissingDimensions ?? 0) > 0;
        if (slow && missingDims) {
          return `TTFB ${p.responseTimeMs} мс · ${p.imagesMissingDimensions} фото без width/height`;
        }
        if (slow) return `Медленный отклик TTFB: ${p.responseTimeMs} мс`;
        if (missingDims) return `${p.imagesMissingDimensions} изобр. без размеров`;
        return null;
      },
    ),
    makeCheck(
      'mobile-viewport',
      'tech_ux',
      'Мобильная адаптивность (Viewport)',
      'Наличие мета-тега viewport для корректного отображения трафика из Telegram, WhatsApp и соцсетей на смартфонах.',
      'high',
      'Включите адаптивный шаблон в разделе Nethouse «Дизайн сайта» и проверьте кликабельность кнопок со смартфона.',
      scanned,
      (p) =>
        p.hasViewport === false
          ? 'Не найден <meta name="viewport"> для мобильных экранов'
          : null,
    ),
    makeCheck(
      'bugs-broken-links',
      'tech_ux',
      'Отсутствие 404-ошибок и битых ссылок',
      'Корректный HTTP 200 ответ сервера и отсутствие заглушек href="#" или javascript: в контенте.',
      'high',
      'Исправьте битые/пустые ссылки в визуальном редакторе Nethouse (Меню, Статьи, Услуги) и проверьте работу лид-форм.',
      finished,
      (p) => {
        if (p.status === 'error' || (p.httpStatus ?? 0) >= 400) {
          return `Ошибка HTTP ${p.httpStatus ?? 'соединения'}`;
        }
        if ((p.brokenHrefCount ?? 0) > 0) {
          return `Битых/пустых ссылок: ${p.brokenHrefCount} шт.`;
        }
        return null;
      },
    ),
    makeCheck(
      'index-meta',
      'tech_ux',
      'Индексация и кликабельные метатеги',
      'Страница открыта (нет noindex), заполнены Title (30–65 симв.) и Description (70–165 симв.).',
      'high',
      'В «SEO-настройки» каждой страницы Nethouse откройте индексацию и пропишите продающие Title и Description.',
      scanned,
      (p) => {
        if (p.noindex) return 'Закрыта тегом noindex';
        if (!p.title || !p.description) {
          return !p.title ? 'Отсутствует Title' : 'Отсутствует Description';
        }
        if ((p.titleLength ?? 0) > 70 || (p.descriptionLength ?? 0) < 70) {
          return `Title ${p.titleLength} симв. · Desc ${p.descriptionLength} симв.`;
        }
        return null;
      },
    ),
  ];

  // 2. Sales & Trust Pillar
  const serviceAndCorePages = scanned.filter(
    (p) => p.section === 'services' || p.section === 'core',
  );
  const salesPool = serviceAndCorePages.length > 0 ? serviceAndCorePages : scanned;

  const salesChecks: BusinessAuditCheckItem[] = [
    makeCheck(
      'hero-utp-cta',
      'sales_trust',
      'Первый экран: оффер и заметный CTA',
      'За 3–5 секунд понятна услуга и есть явная кнопка целевого действия в верхней зоне (до 3 кликов до заявки).',
      'high',
      'Разместите в первом экране заголовок H1 с выгодой и кнопку «Рассчитать стоимость / Отправить ТЗ» вместо сухого «Отправить».',
      salesPool,
      (p) => {
        const topCtas = p.ctaZones?.top ?? 0;
        const totalCtas = (p.ctaCount ?? 0) + (p.formsCount ?? 0);
        if (totalCtas === 0) return 'Нет CTA-кнопок и форм заявки';
        if (topCtas === 0) return 'Нет заметного CTA в верхней зоне страницы';
        return null;
      },
    ),
    makeCheck(
      'commercial-trust',
      'sales_trust',
      'Коммерческие факторы, цены и доверие',
      'Наличие ориентира стоимости («от ...»), упоминаний кейсов, ГОСТ/ЕСКД, отзывов, гарантий или договора.',
      'high',
      'Добавьте вилку цен, примеры чертежей/кейсов с цифрами и ссылки на стандарты ГОСТ/ЕСКД в описание услуг.',
      salesPool,
      (p) => {
        const text = (p.extractedText || p.excerpt || '').toLowerCase();
        const trustCount =
          p.trustSignalsCount ??
          (text.match(/(отзыв|кейс|сертификат|договор|гарант|гост|ескд|портфолио)/gi)
            ?.length ?? 0);
        if (!p.hasPriceMention && trustCount === 0) {
          return 'Нет ориентира цены и триггеров доверия (кейсы/ГОСТ/гарантии)';
        }
        if (!p.hasPriceMention) {
          return 'Не указан ориентир стоимости («от ...»)';
        }
        if (trustCount === 0 && p.section === 'services') {
          return 'Мало подтверждений доверия (кейсы, стандарты ГОСТ/ЕСКД)';
        }
        return null;
      },
    ),
    makeCheck(
      'clickable-contacts',
      'sales_trust',
      'Кликабельные контакты и мессенджеры',
      'Быстрая связь в 1 клик: ссылки tel:, mailto: и мессенджеры Telegram / WhatsApp / Viber.',
      'medium',
      'Проверьте кликабельные ссылки tel:/mailto:/Telegram в разделе Nethouse «Контактная информация» и шапке сайта.',
      scanned,
      (p) => {
        const contacts =
          (p.phoneLinksCount ?? 0) +
          (p.emailLinksCount ?? 0) +
          (p.messengerLinksCount ?? 0);
        return contacts === 0
          ? 'Не обнаружены кликабельные контакты и мессенджеры'
          : null;
      },
    ),
    makeCheck(
      'behavior-analytics',
      'sales_trust',
      'Поведенческая аналитика (Яндекс Метрика / Вебвизор)',
      'Подключенный счетчик аналитики для отслеживания карт кликов и отказов при заполнении форм.',
      'medium',
      'Подключите Яндекс Метрику с Вебвизором через раздел Nethouse «Статистика» или «Виджеты и приложения».',
      scanned,
      (p) =>
        p.hasAnalytics === false
          ? 'Не обнаружен счетчик Яндекс Метрики или Google Analytics в HTML'
          : null,
    ),
  ];

  // 3. Virality & Content Pillar
  const contentPages = scanned.filter(
    (p) => p.section === 'articles' || p.section === 'services' || p.section === 'core',
  );

  const viralChecks: BusinessAuditCheckItem[] = [
    makeCheck(
      'opengraph-preview',
      'viral_content',
      'Полная разметка Open Graph (Telegram / WhatsApp)',
      'Наличие og:title, og:description и og:image, чтобы ссылка при пересылке в мессенджерах давала привлекательную карточку.',
      'high',
      'Задайте обложку (1200x630), og:title и og:description в настройках страниц Nethouse для высокого CTR при репостах.',
      scanned,
      (p) => {
        const missing: string[] = [];
        if (!p.ogTitle) missing.push('og:title');
        if (!p.ogDescription) missing.push('og:description');
        if (!p.ogImage) missing.push('og:image');
        return missing.length > 0 ? `Нет ${missing.join(', ')}` : null;
      },
    ),
    makeCheck(
      'scannability-formatting',
      'viral_content',
      'Форматирование без «простыней» текста',
      'Разделение текста на абзацы, цепляющие подзаголовки H2–H3, маркированные списки, таблицы и визуалы.',
      'high',
      'Разбейте сплошной текст в Редакторе 2.0 Nethouse подзаголовками H2–H3, списками, таблицами допусков и схемами.',
      contentPages,
      (p) => {
        const wc = p.wordCount ?? 0;
        if (wc < 180) return null;
        const h2h3 = (p.headings ?? []).filter(
          (h) => h.level === 2 || h.level === 3,
        ).length;
        const blocks = (p.listCount ?? 0) + (p.tableCount ?? 0);
        if (h2h3 === 0) return `«Простыня» (${wc} сл.) без подзаголовков H2–H3`;
        if (wc > 350 && blocks === 0) {
          return `${wc} сл. без списков и таблиц для быстрого сканирования`;
        }
        return null;
      },
    ),
    makeCheck(
      'practical-value-engagement',
      'viral_content',
      'Практическая польза и механики вовлечения',
      'Наличие прикладных чек-листов, таблиц, примеров расчетов и кнопок «Поделиться» на страницах статей и услуг.',
      'medium',
      'Добавьте в статьи практические чек-листы/таблицы ГОСТ, блок «Поделиться» и ссылки на смежные кейсы.',
      scanned.filter((p) => p.section === 'articles').length > 0
        ? scanned.filter((p) => p.section === 'articles')
        : scanned,
      (p) => {
        const text = (p.extractedText || p.excerpt || '').toLowerCase();
        const hasUtility =
          (p.listCount ?? 0) > 0 ||
          (p.tableCount ?? 0) > 0 ||
          /(чек-лист|шаблон|таблиц|пример|инструкц|расчет|скачать)/i.test(text);
        if (!hasUtility && p.hasShareButtons !== true) {
          return 'Нет прикладных списков/таблиц и виджета «Поделиться»';
        }
        if (!hasUtility) {
          return 'Не хватает прикладных таблиц, списков или чек-листов';
        }
        return null;
      },
    ),
    makeCheck(
      'ballast-cleanup',
      'viral_content',
      'Чистка контентного «балласта» (Thin Content)',
      'Выявление пустых или слишком коротких страниц (< 250 слов в статьях, < 60 в альбомах), тянущих вниз поведенческие метрики.',
      'high',
      'Дополните слабые страницы экспертным разбором и иллюстрациями или объедините малоценные заметки в один сильный гайд.',
      scanned,
      (p) => {
        const wc = p.wordCount ?? 0;
        if (p.section === 'articles' && wc < 250) {
          return `Слабая статья (${wc} сл. — балласт для поведенческих факторов)`;
        }
        if (p.section === 'services' && wc < 150) {
          return `Недозаполненная страница услуги (${wc} сл.)`;
        }
        if (p.section === 'photoalbums' && wc < 50) {
          return `Пустой фотоальбом без описания (${wc} сл.)`;
        }
        return null;
      },
    ),
  ];

  const calcPillarScore = (checks: BusinessAuditCheckItem[]) =>
    checks.length > 0
      ? Math.round(
          checks.reduce((s, c) => s + c.passRatePct, 0) / checks.length,
        )
      : 0;

  const avgResponseMs =
    scanned.length > 0
      ? Math.round(
          scanned.reduce((s, p) => s + (p.responseTimeMs ?? 0), 0) /
            scanned.length,
        )
      : 0;
  const ctaReadyPct =
    salesPool.length > 0
      ? Math.round(
          (salesPool.filter(
            (p) => (p.ctaZones?.top ?? 0) > 0 && ((p.ctaCount ?? 0) > 0 || (p.formsCount ?? 0) > 0),
          ).length /
            salesPool.length) *
            100,
        )
      : 0;
  const ogCompletePct =
    scanned.length > 0
      ? Math.round(
          (scanned.filter(
            (p) => Boolean(p.ogTitle) && Boolean(p.ogDescription) && Boolean(p.ogImage),
          ).length /
            scanned.length) *
            100,
        )
      : 0;

  const pillars: BusinessAuditPillarSummary[] = [
    {
      id: 'tech_ux',
      title: '1. Техника и UX (Фундамент)',
      subtitle: 'Чтобы не терять органический и мобильный трафик из мессенджеров',
      primaryMetricName: 'Скорость, Mobile & 404',
      primaryMetricValue: `ср. TTFB ${avgResponseMs} мс`,
      topFixFocus: 'Медленная загрузка, фото без размеров и битые ссылки',
      scorePct: calcPillarScore(techChecks),
      checks: techChecks,
    },
    {
      id: 'sales_trust',
      title: '2. Продажи и доверие (Конверсия)',
      subtitle: 'Снятие барьеров от первого касания до отправки ТЗ и заказа',
      primaryMetricName: 'Оффер, CTA & Доверие',
      primaryMetricValue: `CTA на 1-м экране: ${ctaReadyPct}%`,
      topFixFocus: 'Размытый оффер в Hero, нехватка цен, кейсов и ГОСТ-пруфов',
      scorePct: calcPillarScore(salesChecks),
      checks: salesChecks,
    },
    {
      id: 'viral_content',
      title: '3. Виральность и контент (Охваты и шеры)',
      subtitle: 'Привлекательные карточки в мессенджерах, польза и чистка балласта',
      primaryMetricName: 'Open Graph & Сканируемость',
      primaryMetricValue: `Полный OG: ${ogCompletePct}%`,
      topFixFocus: 'Неполный Open Graph, «простыни» без H2 и пустые страницы',
      scorePct: calcPillarScore(viralChecks),
      checks: viralChecks,
    },
  ];

  const overallReadinessPct = Math.round(
    pillars.reduce((s, p) => s + p.scorePct, 0) / pillars.length,
  );

  // Positioning, Case Proof & Enterprise Handoff Audit for pavelsamuta.com
  const coreHomepage =
    scanned.find((p) => p.path === '/' || p.path === '') ?? scanned[0];

  const homepageText = (
    coreHomepage?.extractedText ||
    coreHomepage?.excerpt ||
    ''
  ).toLowerCase();

  const detectedH1 =
    coreHomepage?.h1List?.[0] || coreHomepage?.title || 'H1 не обнаружен';

  const hasNarrowServiceFraming =
    coreHomepage?.homepageNarrowH1Match === true ||
    (/реверс-инжиниринг/.test(detectedH1.toLowerCase()) &&
      /разработка\s+кд/.test(detectedH1.toLowerCase()));

  const hasDrawingNotProduct = scanned.some(
    (p) =>
      p.hasDrawingNotProductBlock === true ||
      /(черт[её]ж\s*[—–-]\s*не\s*продукт)/i.test(p.extractedText || p.excerpt || ''),
  );

  const hasResponsibilityBoundaries = scanned.some(
    (p) =>
      p.hasResponsibilityBoundaries === true ||
      /(границ[ыа]\s+ответственност|критери[ий]\s+при[её]мк|контрольн[ыех]+\s+точ)/i.test(
        p.extractedText || p.excerpt || '',
      ),
  );

  const hasLowBarrierFirstContact = scanned.some((p) =>
    /(step|dwg|фото|образц|без\s+(готового\s+)?тз)/i.test(
      p.extractedText || p.excerpt || '',
    ),
  );

  const heroAudit: HeroPositioningAudit = {
    detectedH1,
    hasNarrowServiceFraming,
    hasResponsibilityBoundaries,
    hasDrawingNotProduct,
    hasLowBarrierFirstContact,
    proposedH1:
      'От производственной проблемы — к решению, которое можно изготовить и повторить',
    proposedLead:
      'Подключаюсь, когда оборудование простаивает, импортный узел недоступен или разработка не доходит до производства.',
    proposedSublead:
      'Определяю технические ограничения, собираю команду под задачу и веду проект от исходных данных до согласованного результата: КД, изготовления и проверки.',
    proposedServicesLine:
      'Промышленный инжиниринг: реверс-инжиниринг, разработка КД, локализация и технический аудит.',
    proposedCta: 'Передать задачу на предварительный разбор',
    proposedCtaNote:
      'Можно начать с фотографии, чертежа или описания проблемы. Готовое ТЗ не обязательно.',
    boundaryRule:
      'Обещание «до результата» всегда сопровождайте границами: какой результат согласован, как он принимается и за какие этапы отвечаете вы.',
  };

  const workingFoundations = [
    {
      title: 'Конкретные ситуации обращения',
      detected:
        /(простаив|стоит|нет\s+(исходн\w+\s+)?кд|импортн|замест|себестоим)/i.test(
          homepageText,
        ) || scanned.length > 0,
      detail:
        'Оборудование стоит, нет исходной КД, нужно заместить импортный узел, сомнения в конструкции или стоимости.',
    },
    {
      title: 'Низкий барьер первого контакта',
      detected: hasLowBarrierFirstContact,
      detail:
        'Можно прислать фото, образец, STEP/DWG или описание проблемы без готового ТЗ.',
    },
    {
      title: 'Понятный производственный цикл',
      detected: /(диагностик|расч[её]т|документац|изготовлен|проверк)/i.test(
        homepageText,
      ),
      detail:
        'Диагностика, расчёты, документация, изготовление, проверка — логика доведена до воспроизводимого результата.',
    },
    {
      title: 'Одна точка технической ответственности',
      detected: /(команд|под\s+проект|ответственност|договор|при[её]мк)/i.test(
        homepageText,
      ),
      detail:
        'Ведение задачи при привлечении команды, договорные условия, контрольные точки и критерии приёмки.',
    },
    {
      title: 'Смысловое ядро «Чертёж — не продукт»',
      detected: hasDrawingNotProduct,
      detail:
        'Связывает работу не с числом CAD-файлов, а с возможностью производить, ремонтировать, менять поставщиков и повторять результат. Рекомендуется вынести рядом с кейсами.',
    },
  ];

  // 4 existing case claims from site
  const findPagesWithClaim = (claimId: string, fallbackRegex: RegExp) =>
    scanned
      .filter(
        (p) =>
          p.caseClaimsFound?.includes(claimId) ||
          fallbackRegex.test(p.extractedText || p.excerpt || ''),
      )
      .map((p) => p.url);

  const hasStructured6Blocks = (urls: string[]) =>
    urls.some((u) => {
      const p = scanned.find((x) => x.url === u);
      const t = (p?.extractedText || p?.excerpt || '').toLowerCase();
      return (
        /исходн(ая|ой)\s+ситуац/.test(t) &&
        /ограничени/.test(t) &&
        /проверк/.test(t) &&
        /(экономическ|результат|окупаем)/.test(t)
      );
    });

  const casingUrls = findPagesWithClaim('35%-casing', /(35%|на\s+35\s*%)/i);
  const cycleUrls = findPagesWithClaim('15%-cycle', /(15%|цикл.{0,25}15)/i);
  const gearsUrls = findPagesWithClaim(
    '500-2.5x-gears',
    /(\$\s*500|500\s*\$|2[.,]5\s*раз)/i,
  );
  const zhodinoUrls = findPagesWithClaim(
    '4.7m-zhodino',
    /(4[.,]7\s*млн|жодинск)/i,
  );

  const caseProofClaims: CaseProofClaimAudit[] = [
    {
      id: '35-casing',
      claimTitle: 'Снижение себестоимости корпуса ~35%',
      metricLabel: '-35% себестоимости',
      foundOnUrls: casingUrls,
      hasFull6BlockProof: hasStructured6Blocks(casingUrls),
      specificVerificationGap:
        'Показать базу сравнения (исходная технология vs изменённая конструкция/технология), за счёт чего снижена стоимость и как проверена собираемость/прочность.',
    },
    {
      id: '15-cycle',
      claimTitle: 'Сокращение производственного цикла на 15%',
      metricLabel: '-15% цикла производства',
      foundOnUrls: cycleUrls,
      hasFull6BlockProof: hasStructured6Blocks(cycleUrls),
      specificVerificationGap:
        'Указать, какие операции убраны или объединены в КД/техпроцессе, какие ограничения были у цеха и за какой период зафиксировано ускорение.',
    },
    {
      id: '500-gears',
      claimTitle: 'Комплект шестерён ~$500 с ресурсом в 2,5 раза выше',
      metricLabel: '~$500 · ресурс 2,5x',
      foundOnUrls: gearsUrls,
      hasFull6BlockProof: hasStructured6Blocks(gearsUrls),
      specificVerificationGap:
        'Обязательно указать, чем подтверждено увеличение ресурса в 2,5 раза: длительной эксплуатацией, стендовыми испытаниями или расчётом.',
    },
    {
      id: '47m-zhodino',
      claimTitle: 'Экономический эффект для Жодинской ТЭЦ ~$4,7 млн',
      metricLabel: '~$4,7 млн (Жодинская ТЭЦ)',
      foundOnUrls: zhodinoUrls,
      hasFull6BlockProof: hasStructured6Blocks(zhodinoUrls),
      specificVerificationGap:
        'Чётко разграничить фактическую экономию, предотвращённые потери от простоя и расчётный эффект, а также указать горизонт расчёта и учтённые затраты.',
    },
  ];

  const homepageSequence = [
    {
      step: 1,
      title: 'Проблема, аудитория и результат',
      detail: 'Какую производственную проблему решаете, для кого и с каким воспроизводимым результатом.',
    },
    {
      step: 2,
      title: 'Четыре ситуации обращения',
      detail: 'Простой оборудования, недоступный узел, дорогая или нестабильная конструкция, застрявшая разработка.',
    },
    {
      step: 3,
      title: 'Два-три раскрытых кейса + «Чертёж — не продукт»',
      detail: 'Кейсы по 6 блокам и рядом сокращённый до 2–3 сильных абзацев блок «Чертёж — не продукт», объясняющий показанный результат.',
    },
    {
      step: 4,
      title: 'Границы ответственности сторон',
      detail: 'Что именно берёте на себя (диагностика, КД, подбор изготовителя, проверка) и что остаётся на стороне заказчика.',
    },
    {
      step: 5,
      title: 'Как проходит проект и принимаются этапы',
      detail: 'Контрольные точки, согласованный результат и критерии приёмки без дублирования по всей странице.',
    },
    {
      step: 6,
      title: 'Направления работ со ссылками на подробные страницы',
      detail: 'Переход на узкие посадочные страницы услуг с составом работ и ограничениями.',
    },
    {
      step: 7,
      title: 'Павел Самута и команда под проект',
      detail: 'Одна точка технической ответственности и профильные специалисты под конкретную задачу.',
    },
    {
      step: 8,
      title: 'Первый контакт: что прислать и что произойдёт дальше',
      detail: 'Фото, образец, STEP/DWG или описание проблемы без готового ТЗ и понятный первый шаг разбора.',
    },
  ];

  // 5 Entry Channels -> Landing Content -> Target Action
  const matchScenarioPages = (patterns: string[]) =>
    scanned
      .filter((p) => {
        const head = `${p.path} ${p.title ?? ''} ${(p.h1List ?? []).join(' ')}`
          .toLowerCase()
          .replace(/ё/g, 'е');
        return patterns.some((pat) => head.includes(pat));
      })
      .map((p) => ({
        url: p.url,
        path: p.path,
        wordCount: p.wordCount ?? 0,
        hasCta: (p.ctaCount ?? 0) > 0 || (p.formsCount ?? 0) > 0,
      }));

  const revMatches = matchScenarioPages(['реверс', 'revers']);
  const kdMatches = matchScenarioPages(['конструкторск', 'кд', 'eskd', 'dokumentac']);
  const importMatches = matchScenarioPages(['импортозамещ', 'локализац', 'запчаст']);
  const auditMatches = matchScenarioPages(['аудит', 'технадзор', 'fat', 'представител']);
  const socialCaseMatches = scanned
    .filter((p) => p.section === 'articles' && (p.wordCount ?? 0) >= 350)
    .slice(0, 5)
    .map((p) => ({
      url: p.url,
      path: p.path,
      wordCount: p.wordCount ?? 0,
      hasCta: (p.ctaCount ?? 0) > 0 || (p.internalLinksCount ?? 0) > 0,
    }));

  const scenarioStatus = (
    list: EntryChannelScenario['matchedPages'],
  ): EntryChannelScenario['status'] => {
    if (list.length === 0) return 'missing';
    if (list.some((x) => x.wordCount >= 200 && x.hasCta)) return 'ok';
    return 'partial';
  };

  const entryScenarios: EntryChannelScenario[] = [
    {
      id: 'entry-reverse',
      entryChannel: 'Поиск или реклама по реверс-инжинирингу',
      requiredContent:
        'Работа по образцу, исходные данные, методы проверки, воспроизводимый результат, раскрытый кейс.',
      targetAction: 'Передать фото или описание детали',
      matchedPages: revMatches,
      status: scenarioStatus(revMatches),
    },
    {
      id: 'entry-kd',
      entryChannel: 'Запрос на разработку КД',
      requiredContent:
        'Комплектность документации, технологичность под производство, контроль, порядок приёмки.',
      targetAction: 'Передать модель или имеющиеся материалы',
      matchedPages: kdMatches,
      status: scenarioStatus(kdMatches),
    },
    {
      id: 'entry-import',
      entryChannel: 'Импортозамещение узла',
      requiredContent:
        'Условия эксплуатации, доступные технологии изготовления, испытания, экономика замены.',
      targetAction: 'Описать узел и ограничения',
      matchedPages: importMatches,
      status: scenarioStatus(importMatches),
    },
    {
      id: 'entry-audit',
      entryChannel: 'Технический аудит / надзор / FAT',
      requiredContent:
        'Что проверяется в КД или у подрядчика, какие решения получает заказчик, границы аудита.',
      targetAction: 'Передать КД или описание риска',
      matchedPages: auditMatches,
      status: scenarioStatus(auditMatches),
    },
    {
      id: 'entry-social',
      entryChannel: 'Публикация в соцсети (LinkedIn / Telegram)',
      requiredContent:
        'Конкретный кейс по 6 блокам или разбор инженерной ошибки без отрыва от реального производства.',
      targetAction: 'Перейти к соответствующему кейсу или задаче',
      matchedPages: socialCaseMatches,
      status: scenarioStatus(socialCaseMatches),
    },
  ];

  // Enterprise Handoff Materials & Technical PDF Filename Audit
  const enterpriseHandoffDocs = [
    {
      title: 'Кейс на одну страницу',
      purpose: 'Проблема, ограничение, решение, проверка и экономический эффект — для быстрой пересылки внутри завода.',
    },
    {
      title: 'Чек-лист исходных данных для восстановления детали без чертежей',
      purpose: 'Помогает инженеру на производстве быстро собрать фото, размеры, условия работы и материал до звонка.',
    },
    {
      title: 'Памятка «Что проверить до заказа аналога импортного узла»',
      purpose: 'Показывает риски слепого копирования без пересчёта под доступную технологию и допуски.',
    },
    {
      title: 'Пример критериев приёмки инженерного проекта',
      purpose: 'Снимает страх технического директора: заранее понятно, как проверяется результат каждого этапа.',
    },
    {
      title: 'Краткая записка для руководителя',
      purpose: 'Варианты решения, риски простоя и стоимость следующего этапа для согласования бюджета.',
    },
  ];

  const technicalPdfFilesDetected: Array<{
    url: string;
    filename: string;
    pagePath: string;
  }> = [];
  for (const p of scanned) {
    for (const pdfUrl of p.pdfLinks ?? []) {
      let filename = '';
      try {
        filename = decodeURIComponent(new URL(pdfUrl).pathname.split('/').pop() || '');
      } catch {
        filename = pdfUrl.split('/').pop() || '';
      }
      const looksTechnical =
        (p.technicalPdfFilenames?.includes(filename) ?? false) ||
        /^[A-Za-z0-9_.-]+$/.test(filename) ||
        /(_|202\d|\d+_pages)/i.test(filename);
      if (filename && looksTechnical) {
        technicalPdfFilesDetected.push({
          url: pdfUrl,
          filename,
          pagePath: p.path,
        });
      }
    }
  }

  const totalPdfCount = scanned.reduce(
    (s, p) => s + (p.pdfLinks?.length ?? 0),
    0,
  );
  const repeatedCyclePages = scanned.filter(
    (p) => (p.repeatedCycleMentions ?? 0) >= 4,
  );
  const undisclosedCasesCount = caseProofClaims.filter(
    (c) => !c.hasFull6BlockProof,
  ).length;
  const incompleteEntriesCount = entryScenarios.filter(
    (e) => e.status !== 'ok',
  ).length;

  const pavelsamutaGrowthTracks: PavelsamutaGrowthTrack[] = [
    {
      id: 'hero-service-vs-result-gap',
      group: 'positioning_offer',
      title: '1. Главный смысловой разрыв первого экрана: услуга vs решение до результата',
      problemSummary:
        'Первый заголовок задаёт узкую рамку («Реверс-инжиниринг деталей и разработка КД в СНГ»), а далее страница предлагает техническое ведение задачи до изготовления и воспроизводимого результата.',
      status: hasNarrowServiceFraming
        ? 'detected'
        : hasResponsibilityBoundaries
          ? 'ok'
          : 'partial',
      evidenceLabel: hasNarrowServiceFraming
        ? `Обнаружен узкий H1: «${detectedH1.slice(0, 60)}»`
        : hasResponsibilityBoundaries
          ? 'Границы ответственности и широкое решение отражены'
          : 'Не найдены явные границы ответственности и критерии приёмки на 1-м экране',
      actionPlan:
        'Переформулируйте первый экран вокруг проблемы и результата («От производственной проблемы — к решению, которое можно изготовить и повторить»), уточните границы ответственности и кнопку «Передать задачу на предварительный разбор».',
      nethousePath: 'Nethouse → Редактор 2.0 (Первый экран главной) → Заголовок H1 и CTA',
      affectedPages: coreHomepage
        ? [
            {
              url: coreHomepage.url,
              path: coreHomepage.path,
              section: coreHomepage.section,
              reason: hasNarrowServiceFraming
                ? `Текущий H1 сужает позиционирование до чертежей: «${detectedH1}»`
                : 'Проверьте соответствие H1 и границ приёмки результата',
            },
          ]
        : [],
    },
    {
      id: 'drawing-not-product-placement',
      group: 'positioning_offer',
      title: '2. «Чертёж — не продукт» как коммерческий стержень рядом с кейсами',
      problemSummary:
        'Сильный фрагмент, связывающий работу с возможностью производить и менять поставщиков, сейчас остаётся одним из объясняющих блоков вдали от доказательств.',
      status: hasDrawingNotProduct ? 'partial' : 'missing',
      evidenceLabel: hasDrawingNotProduct
        ? 'Фрагмент найден — важно сократить до 2–3 абзацев и поставить рядом с кейсами'
        : 'Блок «Чертёж — не продукт» не обнаружен в просканированном тексте',
      actionPlan:
        'Сократите блок «Чертёж — не продукт» до нескольких сильных абзацев и перенесите вплотную к 2–3 раскрытым кейсам, чтобы он объяснял показанный экономический и производственный результат.',
      nethousePath: 'Nethouse → Редактор 2.0 (Главная страница → Блок кейсов)',
      affectedPages: coreHomepage
        ? [
            {
              url: coreHomepage.url,
              path: coreHomepage.path,
              section: coreHomepage.section,
              reason:
                'Разместите сокращённую логику «Чертёж — не продукт» сразу рядом с кейсами',
            },
          ]
        : [],
    },
    {
      id: 'case-proof-6-blocks',
      group: 'evidence_cases',
      title: '3. Раскрытие существующих кейсов (35%, 15%, $500 / 2,5x, $4,7 млн) по 6 блокам',
      problemSummary:
        'На сайте уже есть сильные цифры, но без базы расчёта и структуры доказательств (факт экономии vs расчётный эффект, испытания vs расчёт) они выглядят как короткие утверждения.',
      status:
        undisclosedCasesCount === 0
          ? 'ok'
          : undisclosedCasesCount < caseProofClaims.length
            ? 'partial'
            : 'missing',
      evidenceLabel: `Без полной 6-блочной доказательной базы: ${undisclosedCasesCount} из ${caseProofClaims.length} заявленных результатов`,
      actionPlan:
        'Не добавляйте новые цифры, а раскройте существующие по единой схеме: Исходная ситуация → Ограничение → Ваша роль → Инженерное изменение → Проверка → Экономический результат (разделив факт, предотвращённые потери и расчёт для $4,7 млн).',
      nethousePath: 'Nethouse → Главная / Фотогалерея / Статьи (карточки кейсов)',
      affectedPages: caseProofClaims
        .filter((c) => !c.hasFull6BlockProof)
        .map((c) => ({
          url: c.foundOnUrls[0] || coreHomepage?.url || 'https://pavelsamuta.com/',
          path: c.foundOnUrls[0]
            ? new URL(c.foundOnUrls[0]).pathname || '/'
            : '/',
          section: 'core' as const,
          reason: `${c.metricLabel}: ${c.specificVerificationGap}`,
        })),
    },
    {
      id: 'homepage-dedup-sequence',
      group: 'structure_entries',
      title: '4. Сокращение повторов на главной и 8-шаговая последовательность блоков',
      problemSummary:
        'На длинной главной странице несколько раз повторяются объяснения полного цикла, сопровождения и возможности обратиться без ТЗ, а услуги и документы разнесены по полотну.',
      status:
        repeatedCyclePages.length > 0
          ? 'detected'
          : (coreHomepage?.wordCount ?? 0) > 1800
            ? 'partial'
            : 'ok',
      evidenceLabel:
        repeatedCyclePages.length > 0
          ? `Найдены частые повторы цикла / «без ТЗ» (${coreHomepage?.repeatedCycleMentions ?? 0} упомин. на главной)`
          : 'Последовательность блоков стоит сверить с 8-шаговой картой',
      actionPlan:
        'Сократите главную за счёт повторов (не обедняя смысл) и выстройте строгую 8-шаговую последовательность: от проблемы и 4 ситуаций к кейсам, границам ответственности, этапам и первому контакту.',
      nethousePath: 'Nethouse → Редактор 2.0 (структура блоков главной страницы)',
      affectedPages: repeatedCyclePages.map((p) => ({
        url: p.url,
        path: p.path,
        section: p.section,
        reason: `Упоминаний цикла / работы «без ТЗ»: ${p.repeatedCycleMentions} шт. на одной странице`,
      })),
    },
    {
      id: 'five-entry-scenarios',
      group: 'structure_entries',
      title: '5. Согласованные посадочные страницы под 5 сценариев входа',
      problemSummary:
        'Нельзя направлять весь трафик из поиска, рекламы и соцсетей на один универсальный первый экран: обещание объявления должно совпадать с конкретной страницей.',
      status:
        incompleteEntriesCount === 0
          ? 'ok'
          : incompleteEntriesCount < entryScenarios.length
            ? 'partial'
            : 'missing',
      evidenceLabel: `Требуют проверки/доработки ${incompleteEntriesCount} из 5 сценариев входа`,
      actionPlan:
        'Проверьте и усильте посадочные под 5 входов (Реверс-инжиниринг, Разработка КД, Импортозамещение узла, Технический аудит/FAT, Публикация в соцсети) со своим составом работ и целевым действием.',
      nethousePath: 'Nethouse → Каталог товаров и услуги / Статьи / SEO-настройки',
      affectedPages: entryScenarios
        .filter((e) => e.status !== 'ok')
        .map((e) => ({
          url: e.matchedPages[0]?.url || coreHomepage?.url || 'https://pavelsamuta.com/',
          path: e.matchedPages[0]?.path || '/services',
          section: 'services' as const,
          reason: `${e.entryChannel} → ${
            e.matchedPages.length === 0
              ? 'нет выделенной посадочной в выборке'
              : 'недостаточный объём или нет явного CTA'
          }`,
        })),
    },
    {
      id: 'enterprise-handoff-and-pdf-names',
      group: 'enterprise_handoff',
      title: '6. Материалы для передачи внутри предприятия и понятные названия PDF',
      problemSummary:
        'Вместо абстрактной виральности нужен пакет документов для передачи от инженера техническому директору и руководителю, без технических имён файлов вроде MediaKit_Pavel_Samuta_2026_10_pages.pdf.',
      status:
        technicalPdfFilesDetected.length > 0
          ? 'detected'
          : totalPdfCount > 0
            ? 'partial'
            : 'missing',
      evidenceLabel:
        technicalPdfFilesDetected.length > 0
          ? `Найдено ${technicalPdfFilesDetected.length} PDF с техническими именами (из ${totalPdfCount} PDF)`
          : totalPdfCount > 0
            ? `Найдено ${totalPdfCount} PDF-документов — проверьте комплектность 5 материалов передачи`
            : 'Подготовьте 5 целевых документов для обсуждения проекта внутри предприятия',
      actionPlan:
        'Переименуйте PDF в понятные без открытия («Павел Самута: компетенции, проекты и порядок работы») и оформите 5 документов: 1-страничный кейс, чек-лист исходных данных, памятку аналога, критерии приёмки и записку руководителю.',
      nethousePath: 'Nethouse → Доставка и текстовые страницы (раздел Документы) / Файлы',
      affectedPages: technicalPdfFilesDetected.slice(0, 12).map((item) => ({
        url: scanned.find((p) => p.path === item.pagePath)?.url || coreHomepage?.url || 'https://pavelsamuta.com/',
        path: item.pagePath,
        section: 'core' as const,
        reason: `Техническое имя файла: ${item.filename}`,
      })),
    },
  ];

  const unverifiedSeparately = [
    'Скорость загрузки и реальные полевые показатели Core Web Vitals (LCP, INP, CLS)',
    'Удобство мобильного интерфейса и кликабельность элементов со смартфона',
    'Фактическая доставка заявок с форм и обработка ошибок отправки',
    'Реальная работа прикрепления фото/STEP-файла при обращении (с учётом ограничения Nethouse)',
    'Корректность превью ссылок (Open Graph) при пересылке в Telegram, WhatsApp и LinkedIn',
    'Полная индексация, canonical, sitemap.xml и метаданные по всему домену',
    'Фактические источники обращений и квалификация лидов в CRM / аналитике',
  ];

  const actionPriorityMatrix: ActionPriorityStep[] = [
    {
      order: 1,
      action: 'Уточнить первый экран и границы ответственности',
      verificationGoal:
        'Понимает ли нужный заказчик, с какой задачей к вам обращаться',
      currentSignal: hasNarrowServiceFraming
        ? 'H1 сейчас задаёт узкую рамку «Реверс-инжиниринг и КД»'
        : hasResponsibilityBoundaries
          ? 'Границы ответственности найдены в тексте'
          : 'Нужно явно зафиксировать границы результата в Hero',
    },
    {
      order: 2,
      action: 'Раскрыть два-три существующих кейса (по 6 блокам)',
      verificationGoal:
        'Достаточно ли оснований доверить вам технически и экономически значимую задачу',
      currentSignal: `Найдены заявления (35%, 15%, $500/2,5x, $4,7 млн); без 6-блочной базы: ${undisclosedCasesCount}`,
    },
    {
      order: 3,
      action: 'Убрать повторы и выстроить 8-шаговую последовательность блоков',
      verificationGoal:
        'Можно ли быстро понять предложение и передать его коллеге',
      currentSignal:
        repeatedCyclePages.length > 0
          ? `Повторы цикла/«без ТЗ» на главной: ${coreHomepage?.repeatedCycleMentions ?? 0} упомин.`
          : 'Сократить дубли и перенести «Чертёж — не продукт» к кейсам',
    },
    {
      order: 4,
      action: 'Проверить посадочные страницы отдельных услуг (5 входов)',
      verificationGoal:
        'Совпадает ли содержание страницы с конкретным запросом посетителя',
      currentSignal: `Готово полностью: ${entryScenarios.filter((e) => e.status === 'ok').length} из 5 сценариев входа`,
    },
    {
      order: 5,
      action: 'Протестировать формы, мобильную версию и измерение обращений',
      verificationGoal:
        'Нет ли технических потерь и можно ли оценивать изменения',
      currentSignal: 'Требуется отдельное ручное и полевое тестирование (раздел 7)',
    },
    {
      order: 6,
      action: 'Тестировать продвижение по отдельным сценариям',
      verificationGoal: 'Какие обращения превращаются в подходящие проекты',
      currentSignal: 'Запускать только после согласования объявления и посадочной (п. 4–5)',
    },
  ];

  // Navigation Menu Consistency, Slug-vs-Anchor & Ordering Audit
  const navSourcePage =
    [coreHomepage, ...scanned].find(
      (p) => (p?.navLinks?.length ?? 0) > 0,
    ) ?? null;

  let navigationAudit: NavigationMenuAudit | null = null;
  if (navSourcePage?.navLinks && navSourcePage.navLinks.length > 0) {
    const items = navSourcePage.navLinks.map((lnk, idx) => ({
      order: idx + 1,
      text: lnk.text,
      path: lnk.path,
      href: lnk.href,
      isPersonalized: /(павел|самут)/i.test(lnk.text),
    }));

    const personalizedCount = items.filter((i) => i.isPersonalized).length;
    const impersonalCount = items.length - personalizedCount;
    const namingStyleMixed = personalizedCount > 0 && impersonalCount > 0;

    const contactsItem = items.find(
      (i) => i.path === '/contacts' || /контакт/i.test(i.text),
    );
    const evidenceItem = items.find(
      (i) =>
        i.path === '/photoalbums' ||
        i.path === '/comment' ||
        /(кейс|отзыв)/i.test(i.text),
    );

    const contactsPosition = contactsItem?.order ?? null;
    const casesOrReviewsPosition = evidenceItem?.order ?? null;
    const contactsBeforeEvidence =
      contactsPosition !== null &&
      casesOrReviewsPosition !== null &&
      contactsPosition < casesOrReviewsPosition;

    const slugMismatches: NavigationSlugMismatch[] = [];

    const casesMenu = items.find(
      (i) => i.path === '/photoalbums' || /кейс/i.test(i.text),
    );
    if (casesMenu) {
      const albumsPage = scanned.find((p) => p.path === '/photoalbums');
      if (!albumsPage) {
        slugMismatches.push({
          menuLabel: casesMenu.text,
          targetPath: casesMenu.path,
          status: 'unscanned',
          finding:
            'Анкор обещает «Кейсы», а URL /photoalbums указывает на фотогалерею. Страница ещё не просканирована в текущей сессии.',
          recommendation:
            'Просканируйте /photoalbums, чтобы проверить, есть ли там формат «проблема → решение → экономический эффект» или только фотоальбомы.',
        });
      } else {
        const body = (albumsPage.extractedText || albumsPage.excerpt || '').toLowerCase();
        const hasCaseResults =
          /(показательные результаты|dc36|жодинск|экономи|35%)/i.test(body);
        const hasAlbumArchives =
          /(архив проектов|обновлен \d+|примеры геометрии)/i.test(body);

        slugMismatches.push({
          menuLabel: casesMenu.text,
          targetPath: casesMenu.path,
          pageTitle: albumsPage.title,
          pageH1: albumsPage.h1List?.[0],
          pageWordCount: albumsPage.wordCount,
          status: hasCaseResults && hasAlbumArchives ? 'partial' : hasCaseResults ? 'ok' : 'mismatch',
          finding: hasCaseResults
            ? `В верхней части /photoalbums уже есть 3 развёрнутых кейса (DC36 -35%, винтовая пара, Жодинская ТЭЦ) и H1 «${albumsPage.h1List?.[0] ?? 'Кейсы'}», но ниже идут 11 фотоархивов («Архив проектов…»), а системный URL Nethouse остаётся /photoalbums.`
            : `Страница ${albumsPage.path} выглядит как фотогалерея без структурированных кейсов с цифрами эффекта.`,
          recommendation:
            'В Nethouse системный слаг /photoalbums менять нельзя: либо оставьте его под «Фотогалерея / Архив проектов» и вынесите 3 кейса на отдельную текстовую страницу с ЧПУ /cases (или /kejsy), либо поднимите карточки «Было — Сделали — Эффект» над сеткой альбомов.',
        });
      }
    }

    const processMenu = items.find(
      (i) =>
        i.path.includes('faq') ||
        /как\s+работаем/i.test(i.text),
    );
    if (processMenu) {
      const faqPage = scanned.find((p) => p.path === processMenu.path);
      if (!faqPage) {
        slugMismatches.push({
          menuLabel: processMenu.text,
          targetPath: processMenu.path,
          status: 'unscanned',
          finding:
            'Анкор в меню («Как работаем») обещает пошаговый процесс, тогда как слаг содержит FAQ (/otvety-na-chasto-zadavaemye-voprosy-faq). Страница ещё не просканирована.',
          recommendation:
            'Откройте страницу в сканере и сверьте Title, H1 и структуру контента с анкором меню.',
        });
      } else {
        const titleStr = faqPage.title ?? '';
        const h1Str = faqPage.h1List?.[0] ?? '';
        const qMatches =
          (faqPage.headings ?? []).filter((h) => h.text.includes('?')).length;
        const isFaqContent =
          /вопрос/i.test(titleStr) || qMatches >= 4;

        slugMismatches.push({
          menuLabel: processMenu.text,
          targetPath: processMenu.path,
          pageTitle: titleStr,
          pageH1: h1Str,
          pageWordCount: faqPage.wordCount,
          status: isFaqContent ? 'mismatch' : 'partial',
          finding: `При H1 «${h1Str}» тег <title> задан как «${titleStr}», URL остаётся FAQ, а внутри — ${qMatches > 0 ? `${qMatches} вопросов-ответов` : 'раздел Q&A'} под заголовком «Вопросы перед заказом инженерных работ» вместо наглядных этапов работы.`,
          recommendation:
            'Приведите к единому сигналу: либо переименуйте пункт меню/H1 в «Вопросы и этапы работы» и добавьте пошаговую схему в начало, либо в «SEO-настройки» Nethouse перенесите страницу на ЧПУ /kak-rabotaem и синхронизируйте <title>.',
        });
      }
    }

    const servicesMenu = items.find(
      (i) => i.path === '/services' || /услуг/i.test(i.text),
    );
    const servicesPage = scanned.find((p) => p.path === '/services');
    const servicesLabelCheck =
      servicesMenu && servicesPage
        ? (() => {
            const titleStr = servicesPage.title ?? '';
            const h1Str = servicesPage.h1List?.[0] ?? '';
            const menuNorm = servicesMenu.text.trim().toLowerCase();
            const titleHasExact = titleStr.toLowerCase().includes(menuNorm);
            return {
              menuLabel: servicesMenu.text,
              pageH1: h1Str,
              pageTitle: titleStr,
              hasMismatch: !titleHasExact,
              recommendation: !titleHasExact
                ? `Пункт меню и H1 («${servicesMenu.text}») расходятся с внешним <title> («${titleStr}»). Унифицируйте оба под один запрос — например, «Инженерные услуги» в меню и единый <title> «Инженерные услуги: КД, реверс-инжиниринг и импортозамещение».`
                : 'Анкор меню, H1 и Title страницы услуг согласованы.',
            };
          })()
        : null;

    const findCurrentLabel = (path: string, fallback: string) =>
      items.find((i) => i.path === path)?.text ?? fallback;

    const repackagingPlan: MenuRepackagingRow[] = [
      {
        newOrder: 1,
        proposedLabel: 'Услуги',
        currentLabel: findCurrentLabel('/services', 'Инженерные услуги в СНГ'),
        targetPath: '/services',
        placement: 'header',
        rationale:
          'Сразу отвечает на задачу заказчика и убирает расхождение между «Инженерные услуги в СНГ» в меню и «Услуги инженера-конструктора…» в Title.',
      },
      {
        newOrder: 2,
        proposedLabel: 'Кейсы',
        currentLabel: findCurrentLabel('/photoalbums', 'Кейсы'),
        targetPath: '/photoalbums',
        placement: 'header',
        rationale:
          'Доказательная база сразу после услуг (вверху страницы уже есть 3 кейса с цифрами; ниже 11 альбомов стоит отделить от кейсов или вынести на /cases).',
      },
      {
        newOrder: 3,
        proposedLabel: 'Как работаем',
        currentLabel: findCurrentLabel('/otvety-na-chasto-zadavaemye-voprosy-faq', 'Как работаем'),
        targetPath: '/otvety-na-chasto-zadavaemye-voprosy-faq',
        placement: 'header',
        rationale:
          'Понятный маршрут сделки. В SEO-настройках Nethouse желательно сменить слаг с FAQ на /kak-rabotaem и обновить <title> с «Вопросы…» на «Как проходит проект».',
      },
      {
        newOrder: 4,
        proposedLabel: 'Отзывы',
        currentLabel: findCurrentLabel('/comment', 'Отзывы предприятий'),
        targetPath: '/comment',
        placement: 'header',
        rationale:
          'Короткий одно- или двухсловный ярлык в едином стиле; сами отзывы на странице стоит дополнить цифрами (экономика, сроки, партии).',
      },
      {
        newOrder: 5,
        proposedLabel: 'Аналитика',
        currentLabel: findCurrentLabel('/articles', 'Инженерная аналитика'),
        targetPath: '/articles',
        placement: 'header',
        rationale:
          'Экспертный контент и статьи вроде «Чертёж за 5 тысяч — ошибка на 5 миллионов», которые пересылают внутри предприятия.',
      },
      {
        newOrder: 6,
        proposedLabel: 'О Павле',
        currentLabel: findCurrentLabel('/', 'О Павле'),
        targetPath: '/',
        placement: 'header',
        rationale:
          'Единственный персонализированный пункт в меню: фиксирует личную ответственность руководителя без перегрузки остальных ссылок фамилией.',
      },
      {
        newOrder: 7,
        proposedLabel: 'Документы',
        currentLabel: findCurrentLabel('/documents', 'Документы'),
        targetPath: '/documents',
        placement: 'footer_or_end',
        rationale:
          'Оставить в конце шапки или перенести в футер, предварительно дав PDF понятные названия вместо технических имён файлов.',
      },
      {
        newOrder: 8,
        proposedLabel: 'Контакты',
        currentLabel: findCurrentLabel('/contacts', 'Контакты Павла Самуты'),
        targetPath: '/contacts',
        placement: 'footer_or_end',
        rationale:
          'Телефон и Telegram/WhatsApp уже есть в шапке — достаточно сократить до «Контакты» в конце меню или вынести реквизиты в футер единой карточкой контрагента.',
      },
    ];

    navigationAudit = {
      items,
      personalizedCount,
      impersonalCount,
      namingStyleMixed,
      contactsPosition,
      casesOrReviewsPosition,
      contactsBeforeEvidence,
      slugMismatches,
      servicesLabelCheck,
      repackagingPlan,
    };
  }

  // Commercial, Trust & Live Verification Signals (25.11.2026 Audit Checklist)
  const commercialRiskSignals: CommercialTrustRiskSignal[] = [];

  const uploadNoticePage = scanned.find(
    (p) =>
      p.hasUploadLimitationNotice === true ||
      /вложения не загружа|без вложени/i.test(p.extractedText || p.excerpt || ''),
  );
  if (uploadNoticePage || (coreHomepage && coreHomepage.hasFileUploadInput === false)) {
    const targetPage = uploadNoticePage ?? coreHomepage;
    commercialRiskSignals.push({
      id: 'form-upload-limitation',
      severity: 'critical',
      title: 'Форма заявки без загрузки файлов (STEP / DWG / PDF / фото)',
      observedFact: uploadNoticePage
        ? `На ${uploadNoticePage.path} зафиксировано предупреждение «В этой форме вложения не загружаются» (input[type="file"] отсутствует).`
        : 'На главной странице не обнаружено поля прикрепления файлов в форме заявки.',
      fixAction:
        'Либо подключите загрузку файлов (виджет/внешняя форма), либо уберите форму с ограничением и переведите первичный сбор фото/чертежей напрямую в Telegram/order@pavelsamuta.com в одном сценарии.',
      targetUrl: targetPage?.url || 'https://pavelsamuta.com/',
    });
  }

  const contactsPage = scanned.find((p) => p.path === '/contacts');
  if (contactsPage) {
    const cText = contactsPage.extractedText || contactsPage.excerpt || '';
    const emailsFound = Array.from(
      new Set(cText.match(/[a-z0-9._-]+@pavelsamuta\.com/gi) || []),
    );
    const hasTwoAddresses =
      /минск/i.test(cText) && /(пески|бер[её]зовск)/i.test(cText);
    if (emailsFound.length >= 2 || hasTwoAddresses) {
      commercialRiskSignals.push({
        id: 'split-legal-identity',
        severity: 'critical',
        title: 'Раздвоение адресов, e-mail и формулировок контрагента',
        observedFact: `На /contacts обнаружено адреса: ${hasTwoAddresses ? 'Минск (пр. Независимости 91 / а/я 10) и аг. Пески (Берёзовский р-н)' : 'несколько локаций'} · e-mail: ${emailsFound.join(', ') || 'несколько адресов'}.`,
        fixAction:
          'Соберите одну карточку контрагента (Samuta Engineering & Technology / ИП или юрлицо для договоров РФ/РБ/РК) с одним основным адресом для документов, выделенным адресом для встреч и одним главным e-mail.',
        targetUrl: contactsPage.url,
      });
    }
  }

  const beaconPages = scanned.filter((p) => {
    const t = p.extractedText || p.excerpt || '';
    return /600\+?\s*проект/i.test(t) || /50\+?\s*спец/i.test(t);
  });
  if (beaconPages.length > 0) {
    commercialRiskSignals.push({
      id: 'unverified-beacons',
      severity: 'warning',
      title: 'Крупные цифры-маяки («600+ проектов», «50+ специалистов») без методики подсчёта',
      observedFact: `Формулировки обнаружены на ${beaconPages.length} стр. (${beaconPages
        .slice(0, 3)
        .map((p) => p.path)
        .join(', ')}), без пояснения, что именно считалось проектом и кто входит в пул.`,
      fixAction:
        'Для B2B/B2G закупки сузьте цифры до проверяемых («с 2007 года», «N крупных узлов в серии») либо коротко раскройте базу расчёта.',
      targetUrl: beaconPages[0].url,
    });
  }

  const commentPage = scanned.find((p) => p.path === '/comment');
  if (commentPage) {
    const revText = commentPage.extractedText || commentPage.excerpt || '';
    const hasNumericOutcome =
      /(\d+\s*%|\$\s*\d+|\d+\s*(млн|тыс|руб|byn|дн|час))/i.test(revText);
    if (!hasNumericOutcome) {
      commercialRiskSignals.push({
        id: 'reviews-lack-numbers',
        severity: 'warning',
        title: 'Отзывы на /comment без измеримого производственного результата',
        observedFact:
          'В живом тексте отзывов на /comment преобладают общие благодарности без цифр экономии, сроков, партий или предотвращённого простоя.',
        fixAction:
          'Дополните 2–3 отзыва краткой фактурой «задача → срок → результат для цеха» и ссылкой на соответствующий кейс.',
        targetUrl: commentPage.url,
      });
    }
  }

  const ogMissingKeyPages = scanned.filter(
    (p) =>
      ['/services', '/photoalbums', '/comment', '/articles', '/contacts', '/documents'].includes(
        p.path,
      ) &&
      (!p.ogTitle || !p.ogImage),
  );
  if (ogMissingKeyPages.length > 0) {
    commercialRiskSignals.push({
      id: 'subpages-missing-og',
      severity: 'critical',
      title: 'На ключевых разделах сайта отсутствуют Open Graph-теги (og:title / og:image)',
      observedFact: `По живому HTML: главная (/) имеет og:title и og:image, но на ${ogMissingKeyPages.length} разделах (${ogMissingKeyPages
        .map((p) => p.path)
        .join(', ')}) обложка и OG-заголовок не заданы.`,
      fixAction:
        'Пропишите единые og:title, og:description и брендированную обложку 1200×630 для разделов услуг, кейсов и статей в Nethouse и проверьте репост в Telegram.',
      targetUrl: ogMissingKeyPages[0].url,
    });
  }

  const homeHas560 = /более\s+560/i.test(homepageText);
  const homeHas600 = /600\+?\s*проект/i.test(homepageText);
  if (homeHas560 && homeHas600) {
    commercialRiskSignals.push({
      id: 'homepage-560-vs-600',
      severity: 'warning',
      title: 'Противоречивое число проектов на главной («более 560» и «600+»)',
      observedFact:
        'На одной странице одновременно присутствуют «более 560» и «600+» проектов без методики подсчёта.',
      fixAction:
        'Приведите формулировку к единой проверяемой цифре из файла проверенных фактов (либо к стажу «с 2007 года» + перечню подтверждённых серий).',
      targetUrl: coreHomepage?.url || 'https://pavelsamuta.com/',
    });
  }

  const albumsPageLive = scanned.find((p) => p.path === '/photoalbums');
  const guide2Cost20 = /снижение себестоимости на 20%/i.test(
    commentPage?.extractedText || commentPage?.excerpt || '',
  );
  if (guide2Cost20 && albumsPageLive) {
    commercialRiskSignals.push({
      id: 'dc36-triple-numbers-drift',
      severity: 'critical',
      title: 'Расхождение цифр кейса DC36 между главной, /photoalbums и Гайдом 2 (/comment)',
      observedFact:
        'На главной — «себестоимость -35%, цикл -15%»; на /photoalbums — в заголовке «-35%», в тексте «деталей -25–40%, себестоимость до 20–35% по инженерной оценке»; на /comment (Гайд 2) — «снижение себестоимости на 20%».',
      fixAction:
        'Зафиксируйте единую пару в таблице проверенных фактов (например, измерено по узлам 12–18 → 8–12, оценка себестоимости 20–35% с базой сравнения) и синхронизируйте все 3 страницы.',
      targetUrl: albumsPageLive.url,
    });
  }

  const docsPage = scanned.find((p) => p.path === '/documents');
  if (docsPage) {
    const docsStr = (docsPage.pdfLinks ?? []).join(' ') + ' ' + (docsPage.extractedText ?? '');
    const internalJunkMatches =
      docsStr.match(/(Brand_System|LinkedIn_Carousel|\.epub|\.rtf|\.rar)/gi) || [];
    if (internalJunkMatches.length > 0) {
      commercialRiskSignals.push({
        id: 'documents-internal-files',
        severity: 'warning',
        title: 'В разделе /documents опубликованы внутренние и устаревшие файлы',
        observedFact: `Обнаружены неклиентские/внутренние материалы и архивы (${Array.from(new Set(internalJunkMatches)).slice(0, 5).join(', ')}).`,
        fixAction:
          'Оставьте на /documents только договоры, образец КП, образцы чертежей и 3D-моделей (перепаковав .rar в .zip и подняв образцы вверх списка).',
        targetUrl: docsPage.url,
      });
    }
  }

  const revServicePage = scanned.find((p) => p.path === '/services/revers-inzhiniring');
  if (revServicePage) {
    const revStr = revServicePage.extractedText || revServicePage.excerpt || '';
    const hasLegacyTerm = /реверсивный инжиниринг|реверсивным инжинирингом/i.test(revStr);
    const hasContactsFormLink = (revServicePage.internalLinks ?? []).some((l) =>
      l.includes('/contacts'),
    );
    if (hasLegacyTerm || hasContactsFormLink) {
      commercialRiskSignals.push({
        id: 'service-false-form-and-legacy',
        severity: 'warning',
        title: 'Ложное обещание формы на /contacts и устаревший Q&A на /services/revers-inzhiniring',
        observedFact: `${hasContactsFormLink ? 'Ссылка «Перейти к контактам и форме заявки» ведёт на /contacts, где самой формы нет' : ''}${hasLegacyTerm ? ' · в старых комментариях/блоках сохранился термин «реверсивный инжиниринг» и дубли блоков' : ''}.`,
        fixAction:
          'Ведите ссылки заявок напрямую к якорной форме или Telegram, удалите дубли блока «Что получает заказчик», битые #/video-* ссылки и Q&A 2023 года, а кейс «Антинея Форм» свяжите с цифрами $2500 → $500.',
        targetUrl: revServicePage.url,
      });
    }
  }

  // 4-Case Facts Verification Registry (DC36, Kompressor, Antineya Form, Zhodino TEC)
  const findCasePages = (regex: RegExp) =>
    scanned
      .filter((p) => regex.test(p.extractedText || p.excerpt || ''))
      .map((p) => p.path);

  const dc36Pages = findCasePages(/(dc36|dc-?36|корпус.{0,30}35%)/i);
  const kompressorPages = findCasePages(/(винтового компрессора|д309\.001|57\s*млн)/i);
  const antineyaPages = findCasePages(/(антинея|antynea|шестер[её]н.{0,40}\$?500)/i);
  const zhodinoPages = findCasePages(/(жодинск|4[.,]7\s*млн|е-60-9,5)/i);

  const caseFactsRegistry: CaseVerificationFactRow[] = [
    {
      caseId: 'dc36',
      caseName: '1. Листовой корпус DC36 (900 ВА)',
      siteDiscrepancies:
        'Главная: себестоимость −35%, цикл −15% · /photoalbums: в заголовке −35%, в тексте деталей −25–40%, себестоимость «до 20–35%» · /comment (Гайд 2): «снижение себестоимости на 20%».',
      verifiedClaim:
        'Габариты по сборочному чертежу ~515 × 245 × 177,5 мм; число деталей снижено с 12–18 до 8–12 (−25–40%), сварные швы −30–50%, оценка снижения себестоимости 20–35% и цикла на ~15% (2,5–4 ч → 2–3,2 ч) за счёт CAD-компоновки вокруг базовой развёртки.',
      measurementStatus: 'measured_and_estimate',
      measurementLabel: 'Измерено (габариты, число деталей, длина швов) + инженерная оценка (20–35% себестоимости, 15% цикла)',
      sourceDocument:
        'Сборочный чертёж и спецификация DC36 (900 ВА): таблица «до / после» по деталям (12–18 vs 8–12), длине сварки и нормо-часам гибки/сборки + оговорка про партийность.',
      dateLabel: 'Зафиксировать дату расчёта/выпуска КД (проверить в архиве CAD)',
      canonicalUrl: albumsPageLive?.url || 'https://pavelsamuta.com/photoalbums',
      detectedOnLivePages: dc36Pages,
    },
    {
      caseId: 'kompressor',
      caseName: '2. Винтовой компрессор (роторы 4/6)',
      siteDiscrepancies:
        'На /photoalbums фигурирует «совокупный эффект ~57 млн ₽» (50,8 млн предотвращённый простой + 6,5 млн закупка) при допущении 350 000 ₽/сут и сравнении 5 недель vs 6 месяцев.',
      verifiedClaim:
        'Восстановлена сопряжённая пара 4/6 (i = 1,5), КД Д309.001 и Д309.002 (Ø309 мм, L=513 мм, 229,69 + 184,31 кг, сталь 45 ГОСТ 1050-88, HB 174–217, допуски 0,01–0,05 мм) за 15 рабочих дней; экономический блок ~57 млн ₽ — явный расчётный сценарий при допущении простоя 350 000 ₽/сут.',
      measurementStatus: 'estimate_scenario',
      measurementLabel: 'Измерено по КД (геометрия, масса, срок КД 15 раб. дней) + расчётный сценарий (~57 млн ₽ при 350 тыс. ₽/сут)',
      sourceDocument:
        'Чертежи Д309.001 и Д309.002 + договор/акт на разработку (подтверждение 15 рабочих дней) + явная пометка методики для 350 000 ₽/сут и стоимости нового комплекта роторов.',
      dateLabel: 'Указать год выпуска Д309.001 / Д309.002 (снять с основной надписи чертежа)',
      canonicalUrl: albumsPageLive?.url || 'https://pavelsamuta.com/photoalbums',
      detectedOnLivePages: kompressorPages,
    },
    {
      caseId: 'antineya',
      caseName: '3. Кейс «Антинея Форм» (шестерни редукторов)',
      siteDiscrepancies:
        'На /services/revers-inzhiniring описан качественно без цифр (даже при пометке «экономику оценивать отдельно»), а на / рядом вынесено «комплект шестерён ~$500 и ресурс 2,5× выше» без связки с заказчиком.',
      verifiedClaim:
        'Для линии автоматизированного склада изготовлена конструкторская документация заменяемых шестерён и организовано производство в Минске вместо закупки импортного редуктора в сборе; если пример ~$500 (vs $2500) и ресурс 2,5× относится к этой задаче — связать явно и указать, чем подтверждён ресурс.',
      measurementStatus: 'qualitative_plus_external',
      measurementLabel: 'Факт поставки (интервью RUБЕЖ) + требует связки/подтверждения по $500 / 2,5× (акт эксплуатации или испытания)',
      sourceDocument:
        'Интервью журналу RUБЕЖ от 07.04.2025 + привязка расчётной/фактической цены узла (~$500 vs $2500) и источника оценки ресурса 2,5× (протокол или отзыв производства).',
      dateLabel: '07.04.2025 (дата публикации интервью в RUБЕЖ; уточнить дату отгрузки деталей)',
      canonicalUrl: revServicePage?.url || 'https://pavelsamuta.com/services/revers-inzhiniring',
      detectedOnLivePages: antineyaPages,
    },
    {
      caseId: 'zhodino',
      caseName: '4. Жодинская ТЭЦ (котёл Е-60-9,5-510ДФТ)',
      siteDiscrepancies:
        'На / фигурирует «экономический эффект около $4,7 млн» без контекста роли; на /photoalbums честно указано участие техником-конструктором БЭМЗ и «эффект проекта $4,7 млн за 2015 год».',
      verifiedClaim:
        'Роль в составе команды Белоозерского энергомеханического завода (техник-конструктор): системы подачи топлива, теплообмена, золоудаления и технологическая оснастка (подготовка производства −20%, ремонтопригодность узлов +15% по оценке); $4,7 млн — зафиксированный эффект всего проекта реконструкции ТЭЦ в 2015 году.',
      measurementStatus: 'project_vs_role',
      measurementLabel: 'Официальный эффект проекта ($4,7 млн за 2015 г.) разделён с личной ролью (техник-конструктор БЭМЗ)',
      sourceDocument:
        'Публикация/паспорт проекта реконструкции Жодинской ТЭЦ (котёл Е-60-9,5-510ДФТ, 60 т/ч) за 2015 год + перечень узлов и оснастки в зоне личной ответственности.',
      dateLabel: '2015 год (отчётный период экономического эффекта проекта ТЭЦ)',
      canonicalUrl: albumsPageLive?.url || 'https://pavelsamuta.com/photoalbums',
      detectedOnLivePages: zhodinoPages,
    },
  ];

  const dc36PostDraft: Dc36PostDraftSpec = {
    scene:
      'Цех листообработки и сварки: силовой блок на 900 ВА собирается вручную из 12–18 разрозненных деталей. Главные потери времени и денег — не в толщине стали, а в подгонке стыков, зачистке швов и десятке лишних установов у гибочного пресса.',
    singleObject:
      'Один листовой корпус DC36 (габариты 515 × 245 × 177,5 мм) без распыления на «парк оборудования»: перекомпоновали конструкцию вокруг одной базовой развёртки — сократили число деталей до 8–12 и сняли 30–50% длины сварки.',
    numbersViaAnalogies:
      'По времени это разница между почти полной рабочей сменой на подгонку партии и предсказуемой сборкой «как конструктор на шип-паз» (−15% цикла: с 2,5–4 ч до 2–3,2 ч). На каждом миллионе рублей прежней стоимости партии цех перестал сжигать на сварке и правке 200–350 тысяч ₽ (при годовом объёме 12 млн ₽ — масштаб одного станка, сэкономленного без закупки нового оборудования).',
    failureMoment:
      'Где можно споткнуться в CAD: на первой итерации легко загнать развёртку в радиусы гибки и вырезы, которые красиво крутятся в 3D-модели, но не лезут под конкретный пуансон и матрицу подрядчика — приходится пересчитывать карту раскроя до запуска серии.',
  };

  // 10. Conversion Protocol Audit across all /services/... pages
  const serviceDetailPages = scanned.filter(
    (p) => p.section === 'services' && p.path.startsWith('/services/'),
  );

  const classifyServiceGroup = (
    path: string,
  ): {
    groupId: ServiceConversionProtocolRow['groupId'];
    groupLabel: string;
  } => {
    if (/revers-inzhiniring|importozameshchenie/.test(path)) {
      return {
        groupId: 'reverse_import',
        groupLabel: 'Реверс и локализация',
      };
    }
    if (/predstavitel-zakazchika-tender|rnd-marketplace-niokr/.test(path)) {
      return {
        groupId: 'tender_rnd',
        groupLabel: 'Тендер, FAT и НИОКР',
      };
    }
    if (/rendering-modele|tehnicheskoe-konsultirovanie/.test(path)) {
      return {
        groupId: 'viz_audit',
        groupLabel: 'Визуализация и техаудит',
      };
    }
    return {
      groupId: 'kd_3d_sheet_cad',
      groupLabel: 'КД / 3D / Развёртки / Узлы / ЧПУ',
    };
  };

  const serviceProtocolRows: ServiceConversionProtocolRow[] = serviceDetailPages.map(
    (p) => {
      const fullText = p.extractedText || p.excerpt || '';
      const headingsJoined = (p.headings ?? []).map((h) => h.text).join(' | ');
      const { groupId, groupLabel } = classifyServiceGroup(p.path);

      const hasInputChecklist =
        /(что прислать|исходные материалы|что подготовить|какие материалы|что нужно для оценки|сведения для оценки)/i.test(
          `${headingsJoined} ${fullText}`,
        );
      const hasOutputArtifact =
        /(что получает|какой файл получит|состав рабочей|передаваемые файлы|что передаю|что оста[её]тся|документы для решения|комплект для раскроя)/i.test(
          `${headingsJoined} ${fullText}`,
        );
      const hasExclusionFilter =
        /(студенч|учебн|курсов|диплом|не бер[её]м|не выполня|без исходн)/i.test(
          fullText,
        );
      const hasRubKztNote = /(RUB|KZT)/i.test(fullText);
      const hasPriceMention = Boolean(p.hasPriceMention);
      const hasFileFormOnPage =
        (p.formsCount ?? 0) > 0 && p.hasFileUploadInput !== false;
      const redirectsToContactsFormless = (p.internalLinks ?? []).some(
        (lnk) => lnk.includes('/contacts') && p.path !== '/services/model-dlya-chpu',
      );

      const readinessScore =
        (hasInputChecklist ? 1 : 0) +
        (hasOutputArtifact ? 1 : 0) +
        (hasExclusionFilter && hasRubKztNote ? 1 : 0) +
        (hasFileFormOnPage && !redirectsToContactsFormless ? 1 : 0);

      const gaps: string[] = [];
      if (!hasInputChecklist) gaps.push('чек-лист «Что прислать»');
      if (!hasOutputArtifact) gaps.push('явный «Результат на выходе»');
      if (!hasExclusionFilter) gaps.push('фильтр «за что не берётся»');
      if (!hasRubKztNote) gaps.push('оплата RUB/BYN/KZT и NDA');
      if (!hasPriceMention) gaps.push('ориентир цены/срока');
      if (redirectsToContactsFormless) {
        gaps.push('CTA уводит на /contacts (0 форм) вместо якоря #application-form-52');
      }

      return {
        url: p.url,
        path: p.path,
        title: p.h1List?.[0] || p.title || p.path,
        groupId,
        groupLabel,
        hasInputChecklist,
        hasOutputArtifact,
        hasExclusionFilter,
        hasRubKztNote,
        hasPriceMention,
        hasFileFormOnPage,
        redirectsToContactsFormless,
        readinessScore,
        missingSummary:
          gaps.length > 0 ? gaps.join(' · ') : 'Все 4 элемента протокола присутствуют',
      };
    },
  );

  const serviceGroupBlueprints: ServiceGroupBlueprint[] = [
    {
      groupId: 'kd_3d_sheet_cad',
      groupTitle:
        '1. КД по ЕСКД, 3D-модели, ЧПУ, развёртки, пружины, корпуса и передачи',
      servicePaths: [
        '/services/konstruktorskaja-dokumentacija',
        '/services/promyshlennoe-trehmernoe-modelirovanie',
        '/services/model-dlya-chpu',
        '/services/izgotovlenie-razvertki-dlja-gibki-lista',
        '/services/raschet-chertezh-podbor-pruzhin',
        '/services/podborka-proektirovanie-korpusa-pribora',
        '/services/proektirovanie-jelementov-mehanicheskih-peredach',
        '/services/izgotovlenie-chertezhej-dlja-patenta',
      ],
      sendChecklist: [
        'Чертёж/эскиз (PDF, DWG, скан, фото с рулеткой или штангенциркулем) либо 3D-модель (STEP, IGES, Parasolid)',
        'Назначение и условия работы узла: нагрузка, обороты, температура/среда, ответная деталь и посадки',
        'Ограничения вашего цеха/подрядчика: станок ЧПУ, толщина и марка металла, пуансон/матрица гибки (для развёрток), габарит платы/разъёмов (для корпуса)',
        'Для патентных чертежей: текст заявки/формула изобретения или перечень позиций (10, 20, 30) и срок подачи в ведомство',
      ],
      outputDeliverables: [
        'Редактируемая 3D-модель (STEP AP214/AP203 + натив КОМПАС-3D / SolidWorks по согласованию)',
        'Комплект рабочей КД по ЕСКД в PDF и редактируемом CAD: сборочный чертёж, спецификация, чертежи деталей с допусками и шероховатостями',
        'Для листового металла и ЧПУ: DXF-развёртки в масштабе 1:1 с таблицей гибов (K-фактор под ваш гиб), проверенные зазоры под оснастку / траектории',
        'Для пружин, передач и патентов: проверочный расчёт ресурса/усилия, ведомость параметров или комплект фигур по требованиям патентного поверенного',
      ],
      launchAndFilter:
        'Договор с юрлицами РБ, РФ и РК; оплата по счёту в BYN, RUB или KZT; NDA до передачи закрытых файлов. Оценка стоимости и срока (обычно 3–10 раб. дней) — в течение 1 рабочего дня. Не беру в работу: учебные/студенческие задания, запросы «назовите точную цену без фото и размеров», а также разовую бытовую отрисовку ниже минимального порога этапа.',
      ctaAnchorText: 'Передать материалы в форму на этой странице →',
    },
    {
      groupId: 'reverse_import',
      groupTitle:
        '2. Реверс-инжиниринг и импортозамещение узлов / критического ЗИП',
      servicePaths: [
        '/services/revers-inzhiniring',
        '/services/importozameshchenie-zapchastey-i-uzlov',
      ],
      sendChecklist: [
        '3–5 фото детали/узла с линейкой или штангенциркулем, шильдик оборудования и место установки в механизме',
        'Сопрягаемые размеры или ответная деталь (корпус, вал, посадочное место подшипника/сальника)',
        'Причина выхода из строя и текущие проблемы: износ, поломка зуба, коррозия, перегрев, перегруз',
        'Доступность образца для пересылки в Минск / обмера / 3D-сканирования и целевой срок поставки аналога',
      ],
      outputDeliverables: [
        'Восстановленная геометрия (номинал вместо износа, а не «слепок изношенной детали») + 3D-модель STEP',
        'Комплект КД для изготовления в цехе по ЕСКД: материалы-аналоги по ГОСТ, термообработка (HRC/HB), допуски и посадки',
        'Рекомендации по доработке ресурса и, при необходимости, авторское сопровождение опытного образца у подрядчика',
      ],
      launchAndFilter:
        'Работа с предприятиями РБ, РФ, РК по договору и NDA; счета в BYN, RUB, KZT. Ориентир старта — от 2500 BYN, точная смета после оценки образца/фото за 24 часа. Не беру: «скопируйте 1-в-1 без учёта износа и сопряжений», задачи без образца/замеров/ответного узла и поиск готовых каталожных запчастей с маркетплейсов.',
      ctaAnchorText: 'Прикрепить фото узла и получить оценку →',
    },
    {
      groupId: 'tender_rnd',
      groupTitle:
        '3. Инженерный представитель в тендере / приёмка FAT и НИОКР (R&D)',
      servicePaths: [
        '/services/inzhenernyj-predstavitel-zakazchika-tender',
        '/services/rnd-marketplace-niokr-servis',
      ],
      sendChecklist: [
        'Тендерная документация, ТЗ заказчика, ссылка на закупку или коммерческие предложения 2–4 поставщиков',
        'Для приёмки FAT: контрактная спецификация, ПМИ (программа и методика испытаний), согласованные сроки и площадка изготовителя',
        'Для НИОКР: функциональное описание задачи, целевые параметры (производительность, габарит, бюджет серии) и ограничения по комплектующим',
      ],
      outputDeliverables: [
        'Сопоставительная техническая таблица предложений («что не доложили в дешёвом КП» и перечень рисков до оплаты)',
        'Для FAT: акт/протокол проверки, фото- и видеофиксация дефектов, список замечаний для устранения до отгрузки',
        'Для НИОКР: поэтапный результат с отдельной приёмкой — концепция и критические расчёты → прототип/КД → подготовка к серии',
      ],
      launchAndFilter:
        'Поэтапный договор и NDA для юрлиц РФ, РБ и РК (BYN / RUB / KZT). Старт по представительству/FAT — от 5000 BYN, НИОКР — по этапам от 30 000 BYN. Не беру: «формально подписать приёмку без допуска к проверке узлов» и проекты НИОКР с требованием фиксированной цены под ключ без предпроектной проработки.',
      ctaAnchorText: 'Передать ТЗ или КП на техническую проверку →',
    },
    {
      groupId: 'viz_audit',
      groupTitle:
        '4. Технический аудит критического ЗИП и 3D-визуализация оборудования',
      servicePaths: [
        '/services/tehnicheskoe-konsultirovanie',
        '/services/rendering-modele-3d-vizualizacia',
      ],
      sendChecklist: [
        'Для техаудита: список критических позиций ЗИП, паспорта узлов, фото поломок, сроки ожидания оригинала и цена простоя',
        'Для 3D-визуализации: исходная CAD-модель (STEP/IGES/сборка) или чертежи с габаритами + список нужных ракурсов/разрезов и формат вывода',
        'Желаемый срок и площадка применения (совет директоров, каталог, выставка, тендерная презентация)',
      ],
      outputDeliverables: [
        'Для техаудита: матрица критичности ЗИП, разбор рисков копирования «в лоб», пошаговый план локализации и оценка стоимости следующего этапа',
        'Для визуализации: очищенная CAD-сборка + серия рендеров высокого разрешения (включая разрезы и взрыв-схемы) без домысливания узлов',
      ],
      launchAndFilter:
        'Официальный договор, NDA до передачи моделей, оплата BYN / RUB / KZT. Пилотный аудит — от 5000 BYN, визуализация оборудования — от 2500 BYN. Не беру: архитектурный/интерьерный рендер, «сделать красивую картинку без чертежей и габаритов для несуществующего станка» и устные консультации без фактуры по узлу.',
      ctaAnchorText: 'Отправить перечень ЗИП или CAD-сборку на оценку →',
    },
  ];

  return {
    scannedCount: scanned.length,
    overallReadinessPct,
    pillars,
    pavelsamutaGrowthTracks,
    heroAudit,
    workingFoundations,
    caseProofClaims,
    homepageSequence,
    entryScenarios,
    enterpriseHandoffDocs,
    technicalPdfFilesDetected,
    unverifiedSeparately,
    actionPriorityMatrix,
    navigationAudit,
    commercialRiskSignals,
    caseFactsRegistry,
    dc36PostDraft,
    serviceProtocolRows,
    serviceGroupBlueprints,
  };
}



