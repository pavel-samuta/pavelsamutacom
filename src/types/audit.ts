export type PageSection = 'core' | 'services' | 'articles' | 'photoalbums';

export type IssueSeverity = 'critical' | 'warning' | 'info';

export type AuditStatus = 'idle' | 'scanning' | 'done' | 'error';

export type ActiveTab =
  | 'overview'
  | 'registry'
  | 'semantics'
  | 'topology3d'
  | 'strategy';

export type SpecificSeoIssueFilter =
  | 'missing-h1'
  | 'missing-desc'
  | 'broken-links'
  | 'missing-title'
  | 'noindex'
  | 'no-cta-service';

export interface TargetUrlEntry {
  url: string;
  path: string;
  section: PageSection;
}

export interface AuditIssue {
  id: string;
  severity: IssueSeverity;
  category: 'technical' | 'seo' | 'content' | 'conversion' | 'media' | 'url';
  title: string;
  detail: string;
  recommendation: string;
}

export interface HeadingItem {
  level: 1 | 2 | 3;
  text: string;
}

export interface PageAuditResult {
  url: string;
  path: string;
  section: PageSection;
  status: AuditStatus;
  scannedAt?: string;
  httpStatus?: number;
  finalUrl?: string;
  redirected?: boolean;
  responseTimeMs?: number;
  htmlSizeKb?: number;
  generator?: string;

  title?: string;
  titleLength?: number;
  description?: string;
  descriptionLength?: number;
  canonical?: string;
  canonicalMatchesSelf?: boolean;
  robots?: string;
  noindex?: boolean;

  ogTitle?: string;
  ogDescription?: string;
  ogImage?: string;

  h1List?: string[];
  headings?: HeadingItem[];

  wordCount?: number;
  charCountNoSpaces?: number;
  readingTimeMin?: number;
  textToHtmlRatio?: number;
  paragraphCount?: number;
  listCount?: number;
  tableCount?: number;
  excerpt?: string;
  extractedText?: string;

  formsCount?: number;
  phoneLinksCount?: number;
  emailLinksCount?: number;
  messengerLinksCount?: number;
  hasPriceMention?: boolean;
  ctaCount?: number;
  ctaZones?: {
    top: number;
    middle: number;
    bottom: number;
    labels: string[];
  };

  imagesTotal?: number;
  imagesMissingAlt?: number;
  imagesMissingDimensions?: number;

  internalLinks?: string[];
  internalLinksCount?: number;
  externalLinksCount?: number;
  brokenHrefCount?: number;

  schemaTypes?: string[];
  hasViewport?: boolean;
  hasAnalytics?: boolean;
  hasShareButtons?: boolean;
  trustSignalsCount?: number;
  pdfLinks?: string[];
  hasFileUploadInput?: boolean;
  hasUploadLimitationNotice?: boolean;
  hasNethouseCopyright?: boolean;
  hasNarrowHoursMention?: boolean;
  hasDuplicateHeroMetrics?: boolean;
  hasDecisionMakerSegmentation?: boolean;
  homepageNarrowH1Match?: boolean;
  hasDrawingNotProductBlock?: boolean;
  hasResponsibilityBoundaries?: boolean;
  caseClaimsFound?: string[];
  technicalPdfFilenames?: string[];
  repeatedCycleMentions?: number;
  navLinks?: Array<{ text: string; path: string; href: string }>;
  issues?: AuditIssue[];
  errorMessage?: string;

  aiAudit?: AiPageAudit;
}

export interface AiPageAudit {
  generatedAt: string;
  contentVerdict: string;
  eeatAssessment: string;
  conversionDiagnosis: string;
  semanticGaps: string[];
  suggestedTitle: string;
  suggestedDescription: string;
  suggestedH1: string;
  prioritizedActions: Array<{
    priority: 'high' | 'medium' | 'low';
    action: string;
    expectedImpact: string;
  }>;
}

export interface AiSiteAudit {
  generatedAt: string;
  executiveSummary: string;
  positioningAndFunnel: string;
  cannibalizationStrategy: string;
  technicalAndSchemaRoadmap: string;
  quickWins: Array<{
    area: string;
    task: string;
    affectedScope: string;
    impact: string;
  }>;
  contentPlanRecommendations: Array<{
    topic: string;
    targetSection: string;
    rationale: string;
  }>;
}

export interface DuplicateGroup {
  type: 'title' | 'description' | 'h1';
  value: string;
  urls: string[];
}

export interface CannibalizationPair {
  urlA: string;
  urlB: string;
  titleA: string;
  titleB: string;
  sectionA: PageSection;
  sectionB: PageSection;
  similarityScore: number;
  sharedTokens: string[];
  reason: string;
}

export interface SlugIssue {
  url: string;
  path: string;
  section: PageSection;
  issueType: string;
  explanation: string;
}

export type KeywordRiskStatus = 'stuffing' | 'cannibalization' | 'normal';

export interface KeywordPageDensity {
  url: string;
  path: string;
  section: PageSection;
  title: string;
  count: number;
  wordCount: number;
  densityPct: number;
}

export interface KeywordDensityItem {
  stem: string;
  keyword: string;
  variants: string[];
  totalOccurrences: number;
  siteDensityPct: number;
  pagesCount: number;
  maxPageDensityPct: number;
  riskStatus: KeywordRiskStatus;
  riskExplanation: string;
  topPages: KeywordPageDensity[];
}

export type ContentGapStatus = 'gap' | 'weak' | 'covered';

export interface IndustryKeywordTopic {
  id: string;
  topic: string;
  category: 'Услуги и инжиниринг' | 'Расчеты и CAE/CAM' | 'Документация и стандарты';
  recommendedPageType: 'Услуга' | 'Статья' | 'Услуга + Статья';
  patterns: string[];
  suggestedSlug: string;
  suggestedTitle: string;
  rationale: string;
  isCustom?: boolean;
}

export interface ContentGapResult {
  topic: IndustryKeywordTopic;
  status: ContentGapStatus;
  dedicatedMatches: Array<{
    url: string;
    path: string;
    title: string;
    section: PageSection;
  }>;
  bodyMentionPagesCount: number;
  totalBodyOccurrences: number;
}

export type ConnectivityTier = 'orphan' | 'weak' | 'healthy';

export interface PageLinkEquityNode {
  url: string;
  path: string;
  section: PageSection;
  title: string;
  inboundCount: number;
  outboundCount: number;
  equityScore: number;
  equitySharePct: number;
  tier: ConnectivityTier;
  inboundFrom: string[];
  outboundTo: string[];
}

export interface SectionLinkFlow {
  source: PageSection;
  target: PageSection;
  linkCount: number;
  equityFlow: number;
}

export interface SectionEquitySummary {
  section: PageSection;
  pagesCount: number;
  outboundLinks: number;
  inboundLinks: number;
  totalEquityPct: number;
  orphanCount: number;
  weakCount: number;
}

export interface LinkEquityDistribution {
  nodes: PageLinkEquityNode[];
  flows: SectionLinkFlow[];
  sections: SectionEquitySummary[];
  totalInternalLinks: number;
  orphanCount: number;
  weakCount: number;
  healthyCount: number;
}

export type ChatRole = 'seo' | 'eeat' | 'conversion';

export type ChatModelId =
  | 'gemini-4-hydrogen'
  | 'gemini-4-carbon'
  | 'gemini-3.1-flash-lite';

export interface ChatGroundingSource {
  uri: string;
  title: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  modelUsed?: string;
  sources?: ChatGroundingSource[];
  createdAt: string;
}

export type ReadabilityTier = 'easy' | 'optimal' | 'hard' | 'very_hard' | 'insufficient';

export interface ReadabilityMetrics {
  score: number | null;
  gradeLevel: number | null;
  tier: ReadabilityTier;
  tierLabel: string;
  shortLabel: string;
  avgWordsPerSentence: number;
  avgSyllablesPerWord: number;
  sentenceCount: number;
  wordCount: number;
}

export type ConversionVisibilityTier = 'strong' | 'partial' | 'blind' | 'none';

export interface PageConversionPlacement {
  url: string;
  path: string;
  section: PageSection;
  title: string;
  topScore: number;
  middleScore: number;
  bottomScore: number;
  topCtas: number;
  middleCtas: number;
  bottomCtas: number;
  formsCount: number;
  ctaCount: number;
  contactChannels: number;
  hasPriceMention: boolean;
  visibilityScore: number;
  tier: ConversionVisibilityTier;
  detectedLabels: string[];
  layoutSuggestion: string;
  hasDomZoneData: boolean;
}

export interface SectionConversionHeat {
  section: PageSection;
  pagesCount: number;
  avgVisibilityScore: number;
  topCoveragePct: number;
  middleCoveragePct: number;
  bottomCoveragePct: number;
  formsCoveragePct: number;
  priceCoveragePct: number;
  blindHeroCount: number;
  zeroCtaCount: number;
}

export interface LayoutRecommendation {
  id: string;
  zone: 'top' | 'middle' | 'bottom' | 'global';
  priority: 'high' | 'medium';
  title: string;
  affectedCount: number;
  detail: string;
  recommendation: string;
}

export interface ConversionHeatmapSummary {
  pages: PageConversionPlacement[];
  sections: SectionConversionHeat[];
  recommendations: LayoutRecommendation[];
  avgVisibilityScore: number;
  overallTopHeat: number;
  overallMiddleHeat: number;
  overallBottomHeat: number;
  blindHeroCount: number;
  zeroCtaCount: number;
}

export interface CompetitorKeywordMetric {
  stem: string;
  keyword: string;
  count: number;
  densityPct: number;
}

export interface LighthouseMetricsEstimate {
  performanceScore: number;
  seoScore: number;
  accessibilityScore: number;
  bestPracticesScore: number;
  estimatedLcpMs: number;
  clsRisk: 'low' | 'medium' | 'high';
  responseTimeMs: number;
  htmlSizeKb: number;
  blockingScriptsCount?: number;
  stylesheetsCount?: number;
  domNodesCount?: number;
}

export interface CompetitorAuditResult {
  url: string;
  domain: string;
  path: string;
  status: 'done' | 'error';
  errorMessage?: string;
  scannedAt: string;
  httpStatus?: number;
  finalUrl?: string;
  title?: string;
  description?: string;
  h1?: string;
  wordCount: number;
  textToHtmlRatio: number;
  headingsCount: number;
  paragraphCount: number;
  listCount: number;
  tableCount: number;
  imagesTotal: number;
  imagesMissingAlt: number;
  imagesMissingDimensions: number;
  schemaTypes: string[];
  hasCanonical: boolean;
  hasOgTags: boolean;
  hasViewport: boolean;
  ctaCount: number;
  formsCount: number;
  readabilityScore: number | null;
  topKeywords: CompetitorKeywordMetric[];
  avgTopKeywordDensityPct: number;
  lighthouse: LighthouseMetricsEstimate;
}

export interface SiteBenchmarkBaseline {
  pagesCount: number;
  avgWordCount: number;
  avgTextToHtmlRatio: number;
  avgHeadingsCount: number;
  avgImagesTotal: number;
  avgCtaCount: number;
  avgFormsCount: number;
  schemaCoveragePct: number;
  ogCoveragePct: number;
  avgReadabilityScore: number | null;
  topKeywords: CompetitorKeywordMetric[];
  avgTopKeywordDensityPct: number;
  stemDensityMap: Map<string, number>;
  lighthouse: LighthouseMetricsEstimate;
}

export type ContentDensityTier = 'critical_gap' | 'deficit' | 'optimal' | 'rich';

export interface PageContentDensityItem {
  url: string;
  path: string;
  section: PageSection;
  title: string;
  wordCount: number;
  targetWords: number;
  wordRatioPct: number;
  missingWords: number;
  textToHtmlRatio: number;
  headingsCount: number;
  h2h3Count: number;
  paragraphCount: number;
  listCount: number;
  tableCount: number;
  structureScore: number;
  semanticScore: number;
  overallDensityScore: number;
  tier: ContentDensityTier;
  recommendation: string;
}

export interface SectionContentDensityRow {
  section: PageSection;
  pagesCount: number;
  targetWords: number;
  avgWordCount: number;
  wordDepthPct: number;
  avgTextToHtmlRatio: number;
  textRatioPctScore: number;
  avgStructureScore: number;
  avgSemanticScore: number;
  overallScore: number;
  gapPagesCount: number;
  criticalGapCount: number;
  gapSharePct: number;
  tier: ContentDensityTier;
}

export interface ContentDensityGapSummary {
  sections: SectionContentDensityRow[];
  pages: PageContentDensityItem[];
  totalScanned: number;
  totalGapPages: number;
  totalCriticalGapPages: number;
  avgOverallScore: number;
  weakestSection: PageSection | null;
}

export type BusinessAuditPillarId = 'tech_ux' | 'sales_trust' | 'viral_content';

export interface BusinessAuditCheckItem {
  id: string;
  pillar: BusinessAuditPillarId;
  title: string;
  description: string;
  affectedPages: Array<{
    url: string;
    path: string;
    section: PageSection;
    reason: string;
  }>;
  totalChecked: number;
  passedCount: number;
  passRatePct: number;
  priority: 'high' | 'medium';
  fixRecommendation: string;
}

export interface BusinessAuditPillarSummary {
  id: BusinessAuditPillarId;
  title: string;
  subtitle: string;
  primaryMetricName: string;
  primaryMetricValue: string;
  topFixFocus: string;
  scorePct: number;
  checks: BusinessAuditCheckItem[];
}

export type PavelsamutaGrowthGroup =
  | 'positioning_offer'
  | 'evidence_cases'
  | 'structure_entries'
  | 'enterprise_handoff';

export interface PavelsamutaGrowthTrack {
  id: string;
  group: PavelsamutaGrowthGroup;
  title: string;
  problemSummary: string;
  status: 'detected' | 'missing' | 'partial' | 'ok';
  evidenceLabel: string;
  actionPlan: string;
  nethousePath: string;
  affectedPages: Array<{
    url: string;
    path: string;
    section: PageSection;
    reason: string;
  }>;
}

export interface HeroPositioningAudit {
  detectedH1: string;
  hasNarrowServiceFraming: boolean;
  hasResponsibilityBoundaries: boolean;
  hasDrawingNotProduct: boolean;
  hasLowBarrierFirstContact: boolean;
  proposedH1: string;
  proposedLead: string;
  proposedSublead: string;
  proposedServicesLine: string;
  proposedCta: string;
  proposedCtaNote: string;
  boundaryRule: string;
}

export interface CaseProofClaimAudit {
  id: string;
  claimTitle: string;
  metricLabel: string;
  foundOnUrls: string[];
  hasFull6BlockProof: boolean;
  specificVerificationGap: string;
}

export interface EntryChannelScenario {
  id: string;
  entryChannel: string;
  requiredContent: string;
  targetAction: string;
  matchedPages: Array<{
    url: string;
    path: string;
    wordCount: number;
    hasCta: boolean;
  }>;
  status: 'ok' | 'partial' | 'missing';
}

export interface ActionPriorityStep {
  order: number;
  action: string;
  verificationGoal: string;
  currentSignal: string;
}

export interface NavigationSlugMismatch {
  menuLabel: string;
  targetPath: string;
  pageTitle?: string;
  pageH1?: string;
  pageWordCount?: number;
  status: 'mismatch' | 'partial' | 'ok' | 'unscanned';
  finding: string;
  recommendation: string;
}

export interface MenuRepackagingRow {
  newOrder: number;
  proposedLabel: string;
  currentLabel: string;
  targetPath: string;
  placement: 'header' | 'footer_or_end';
  rationale: string;
}

export interface CommercialTrustRiskSignal {
  id: string;
  severity: 'critical' | 'warning';
  title: string;
  observedFact: string;
  fixAction: string;
  targetUrl: string;
}

export interface NavigationMenuAudit {
  items: Array<{
    order: number;
    text: string;
    path: string;
    href: string;
    isPersonalized: boolean;
  }>;
  personalizedCount: number;
  impersonalCount: number;
  namingStyleMixed: boolean;
  contactsPosition: number | null;
  casesOrReviewsPosition: number | null;
  contactsBeforeEvidence: boolean;
  slugMismatches: NavigationSlugMismatch[];
  servicesLabelCheck: {
    menuLabel: string;
    pageH1: string;
    pageTitle: string;
    hasMismatch: boolean;
    recommendation: string;
  } | null;
  repackagingPlan: MenuRepackagingRow[];
}

export interface CaseVerificationFactRow {
  caseId: 'dc36' | 'kompressor' | 'antineya' | 'zhodino';
  caseName: string;
  siteDiscrepancies: string;
  verifiedClaim: string;
  measurementStatus:
    | 'measured_and_estimate'
    | 'estimate_scenario'
    | 'qualitative_plus_external'
    | 'project_vs_role';
  measurementLabel: string;
  sourceDocument: string;
  dateLabel: string;
  canonicalUrl: string;
  detectedOnLivePages: string[];
}

export interface Dc36PostDraftSpec {
  scene: string;
  singleObject: string;
  numbersViaAnalogies: string;
  failureMoment: string;
}

export interface ServiceConversionProtocolRow {
  url: string;
  path: string;
  title: string;
  groupId: 'kd_3d_sheet_cad' | 'reverse_import' | 'tender_rnd' | 'viz_audit';
  groupLabel: string;
  hasInputChecklist: boolean;
  hasOutputArtifact: boolean;
  hasExclusionFilter: boolean;
  hasRubKztNote: boolean;
  hasPriceMention: boolean;
  hasFileFormOnPage: boolean;
  redirectsToContactsFormless: boolean;
  readinessScore: number; // 0..4
  missingSummary: string;
}

export interface ServiceGroupBlueprint {
  groupId: 'kd_3d_sheet_cad' | 'reverse_import' | 'tender_rnd' | 'viz_audit';
  groupTitle: string;
  servicePaths: string[];
  sendChecklist: string[];
  outputDeliverables: string[];
  launchAndFilter: string;
  ctaAnchorText: string;
}

export interface BusinessAuditFrameworkSummary {
  scannedCount: number;
  overallReadinessPct: number;
  pillars: BusinessAuditPillarSummary[];
  pavelsamutaGrowthTracks: PavelsamutaGrowthTrack[];
  heroAudit: HeroPositioningAudit | null;
  workingFoundations: Array<{ title: string; detected: boolean; detail: string }>;
  caseProofClaims: CaseProofClaimAudit[];
  homepageSequence: Array<{ step: number; title: string; detail: string }>;
  entryScenarios: EntryChannelScenario[];
  enterpriseHandoffDocs: Array<{ title: string; purpose: string }>;
  technicalPdfFilesDetected: Array<{ url: string; filename: string; pagePath: string }>;
  unverifiedSeparately: string[];
  actionPriorityMatrix: ActionPriorityStep[];
  navigationAudit: NavigationMenuAudit | null;
  commercialRiskSignals: CommercialTrustRiskSignal[];
  caseFactsRegistry: CaseVerificationFactRow[];
  dc36PostDraft: Dc36PostDraftSpec;
  serviceProtocolRows: ServiceConversionProtocolRow[];
  serviceGroupBlueprints: ServiceGroupBlueprint[];
}




