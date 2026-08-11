// 后端 API 封装。开发时通过 next.config.js 的 rewrites 代理到 FastAPI。

export interface TagOut {
  id: number;
  name: string;
  category: string;
}

export interface ImageOut {
  id: number;
  url: string;
  filename: string;
  source: string;
  source_type: string;
  source_url: string;
  rights_note: string;
  visibility: string;
  uploader: string;
}

export interface AnalysisData {
  color: { palette: string[]; primary: string; description: string };
  composition: { type: string; description: string };
  light: { type: string; description: string };
  layout: {
    layout_type: string;
    alignment: string;
    hierarchy: string[];
    whitespace: string;
    focal: string;
    grid_columns: string;
    modules: string;
    margins: string;
    spacing: string;
    content_ratio: string;
    grid_metrics: Record<string, number>;
    description: string;
  };
  typography: {
    title_treatment: string;
    font_tone: string;
    size_contrast: string;
    pairing: string;
    text_ratio: string;
    description: string;
  };
  style: { style_tags: string[]; mood_keywords: string[]; brand_position: string };
  design_rules: { why_good: string[]; reusable_methods: string[] };
  insights: {
    target_audience: string;
    applicable_scenes: string[];
    color_roles: string[];
    composition_principles: string[];
    emotion_narrative: string;
    critique: string[];
    improvement: string[];
  } | null;
  analyzed_by: string;
  version: number;
  confidence: number;
  model_name: string;
  prompt_version: string;
  generation_mode: "model" | "heuristic_fallback";
  review_status: string;
  material: string;
  prompt: string;
}

export interface CaseOut {
  id: number;
  project_id: number | null;
  name: string;
  content_type: string;
  product_category: string;
  product_name: string;
  content_purpose: string;
  page_role: PageRole;
  sequence_index: number | null;
  brief_ref: string;
  metadata_status: "manifest" | "inferred" | "manual";
  asset_category: string;
  asset_subcategory: string;
  industry: string;
  scene: string;
  summary: string;
  business_line: string;
  channel: string;
  campaign_stage: string;
  business_goal: string;
  review_decision: string;
  review_notes: string;
  reviewer: string;
  reviewed_at: string | null;
  blueprint_correct: boolean;
  business_reusable: boolean;
  trust_status: string;
  status: string;
  created_at: string;
  image: ImageOut | null;
  tags: TagOut[];
  analysis: AnalysisData | null;
}

export type PageRole =
  | "cover_hook" | "problem_statement" | "cause_explanation"
  | "product_display" | "function_explanation" | "parameter_comparison"
  | "usage_step" | "service_assurance" | "conclusion"
  | "call_to_action" | "other";

export interface CaseBusinessUpdate {
  product_name: string;
  content_purpose: string;
  page_role: PageRole;
  sequence_index: number | null;
  brief_ref: string;
  business_line: string;
  product_category: string;
  channel: string;
  campaign_stage: string;
}

export interface NormalizedRegion {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface LayoutMargins {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface LayoutModule extends NormalizedRegion {
  id: string;
  type: string;
  priority: number;
  alignment: string;
  description: string;
  label: string;
  importance: number;
  content_summary: string;
  confidence: number;
}

export interface LayoutBlueprintInput {
  canvas_ratio: string;
  orientation: "portrait" | "landscape" | "square";
  grid_columns: number;
  grid_rows: number;
  margins: LayoutMargins;
  alignment: string;
  reading_flow: string;
  focal_region: NormalizedRegion | null;
  information_density: string;
  text_image_ratio: number;
  module_count: number;
  modules_json: LayoutModule[];
  layout_signature: string;
  review_status: "ai_generated" | "corrected" | "verified" | "human_edited";
  model_name: string;
  prompt_version: string;
  editor: string;
}

export interface LayoutBlueprint extends LayoutBlueprintInput {
  id: number;
  case_id: number;
  version: number;
  created_at: string;
  updated_at: string;
}

export interface LayoutPattern extends Omit<LayoutBlueprintInput, "review_status"> {
  id: number;
  name: string;
  pattern_code: string;
  description: string;
  layout_signature: string;
  module_structure_json: LayoutModule[];
  average_positions_json: LayoutModule[];
  required_modules_json: string[];
  optional_modules_json: string[];
  suitable_scenes_json: string[];
  unsuitable_scenes_json: string[];
  evidence_case_ids_json: number[];
  evidence_blueprint_ids_json: number[];
  evidence_count: number;
  confidence_level: "candidate" | "medium" | "high";
  discovery_method: string;
  generated_at: string | null;
  source_blueprint_ids: number[];
  source_case_ids: number[];
  industry_tags: string[];
  scene_tags: string[];
  channel_tags: string[];
  business_goal_tags: string[];
  product_category_tags_json: string[];
  content_purpose_tags_json: string[];
  campaign_stage_tags_json: string[];
  business_context_json: Record<string, unknown>;
  business_context_review_status: "suggested" | "verified" | "stale";
  business_context_reviewer: string;
  usage_notes: string;
  version: number;
  review_status: "draft" | "human_edited" | "verified" | "disabled";
  reviewer: string;
  created_at: string;
  updated_at: string;
}

export interface LayoutPatternCandidate {
  pattern_code: string;
  name: string;
  description: string;
  canvas_ratio: string;
  orientation: "portrait" | "landscape" | "square";
  information_density: string;
  reading_flow: string;
  average_positions_json: LayoutModule[];
  required_modules_json: string[];
  optional_modules_json: string[];
  evidence_case_ids_json: number[];
  evidence_blueprint_ids_json: number[];
  evidence_count: number;
  confidence_level: "candidate" | "medium" | "high";
  mean_similarity: number;
  similarities: {
    case_id: number;
    blueprint_id: number;
    similarity: Record<string, number>;
  }[];
  grouping_basis: Record<string, unknown>;
  participating_modules: string[];
  excluded_modules: string[];
  historical_pattern_ids?: number[];
  warnings?: string[];
}

export interface LayoutPatternEvidence {
  cases: CaseOut[];
  blueprints: LayoutBlueprint[];
  similarities: LayoutPatternCandidate["similarities"];
  participating_modules: string[];
  excluded_modules: string[];
  evidence_count: number;
}

export interface LayoutSearchGroundTruth {
  id: number;
  requirement_id: number;
  result_type: "pattern" | "case";
  result_id: number;
  expected_relevance: "relevant" | "partially_relevant" | "irrelevant";
  reviewer: string;
  reason: string;
  dataset_version: string;
  dataset_split: "calibration" | "holdout";
  frozen_at: string | null;
  created_at: string;
}

export interface LayoutSearchMetricBlock {
  metrics: Record<string, number>;
  requirements: Array<Record<string, number | string | null | object>>;
}

export interface LayoutSearchEvaluation {
  status: "passed" | "failed" | "not_ready";
  dataset_version: string | null;
  message: string;
  dataset: Record<string, number | boolean>;
  overall: LayoutSearchMetricBlock;
  calibration: LayoutSearchMetricBlock;
  holdout: LayoutSearchMetricBlock;
  gates: Record<string, boolean>;
  readiness?: {
    company_case_count: number;
    verified_blueprint_case_count: number;
    verified_blueprint_coverage: number;
    verified_pattern_count: number;
    confirmed_requirement_count: number;
    ground_truth_coverage: number;
    blocking_reasons: string[];
    can_enter_task_5: boolean;
  };
}

export interface LayoutSearchDataset {
  id: number;
  dataset_version: string;
  name: string;
  description: string;
  dataset_kind: "real" | "fixture";
  search_version: string;
  scoring_version: string;
  created_by: string;
  frozen_at: string | null;
  last_run_at: string | null;
  created_at: string;
  requirement_count: number;
  annotation_count: number;
  calibration_requirement_count: number;
  holdout_requirement_count: number;
}

export interface LayoutPatternCreate {
  name: string;
  description?: string;
  source_blueprint_ids: number[];
  industry_tags?: string[];
  scene_tags?: string[];
  channel_tags?: string[];
  business_goal_tags?: string[];
  usage_notes?: string;
  editor: string;
}

export interface BusinessRequirementCreate {
  project_id?: number | null;
  title: string;
  request_text: string;
  industry: string;
  product_category: string;
  product_name?: string;
  channel: string;
  page_role?: string;
  business_priority?: string;
  brief_source?: string;
  reviewer?: string;
  confirmed_at?: string | null;
  canvas_ratio: string;
  orientation: "" | "portrait" | "landscape" | "square";
  campaign_stage: string;
  business_goal: string;
  target_audience: string;
  key_message: string;
  mandatory_elements: string[];
  information_density: "" | "low" | "medium" | "high";
  reference_case_ids: number[];
  created_by: string;
  content_purpose: string;
  required_modules_json: string[];
  optional_modules_json: string[];
  forbidden_modules_json: string[];
  selling_points_json: string[];
  style_keywords_json: string[];
  raw_requirement: string;
  reference_case_ids_json: number[];
  reference_image_path: string;
  creator: string;
  status: "draft" | "confirmed" | "archived" | "ready";
}

export interface BusinessRequirement extends BusinessRequirementCreate {
  id: number;
  created_at: string;
  updated_at: string;
}

export interface RequirementCaseLink {
  id: number;
  requirement_id: number;
  case_id: number;
  relation_type: "selected_reference" | "final_output" | "revision_before" | "rejected";
  page_role: string;
  sequence_index: number | null;
  adoption_status: string;
  adoption_reason: string;
  reviewer: string;
  source_ref: string;
  verification_status: "pending" | "verified" | "rejected";
  verified_at: string | null;
  is_current: boolean;
  invalidated_at: string | null;
  invalidation_reason: string;
}

export interface HistoricalFinalOutputItem {
  link: RequirementCaseLink;
  case_id: number;
  name: string;
  filename: string;
  image_url: string;
  sha256: string;
}

export interface HistoricalFinalOutputState {
  has_conflict: boolean;
  current_count: number;
  target_count: number | null;
  batches: Array<{
    batch_id: string;
    created_at: string;
    item_count: number;
    items: HistoricalFinalOutputItem[];
  }>;
}

export interface HistoricalCaseCandidate {
  sha256: string;
  canonical_case_id: number;
  canonical_reason: string;
  duplicate_case_ids: number[];
  duplicate_count: number;
  name: string;
  filename: string;
  image_url: string;
  product_category: string;
  page_role: string;
}

export interface HistoricalCandidatesResponse {
  requirement: BusinessRequirement;
  candidate_count: number;
  unhashable_case_ids: number[];
  candidates: HistoricalCaseCandidate[];
  final_output_state: HistoricalFinalOutputState;
}

export interface FinalOutputPageRoleReviewItem {
  relation_id: number;
  case_id: number;
  filename: string;
  image_url: string;
  sequence_index: number;
  suggested_sequence_index: number;
  current_page_role: string;
  current_page_role_label: string;
  suggested_page_role: string;
  suggested_page_role_label: string;
  suggestion_basis: string;
}

export interface FinalOutputPageRoleReview {
  requirement: BusinessRequirement;
  item_count: number;
  needs_review: boolean;
  sequence_needs_review: boolean;
  sequence_issue: string;
  items: FinalOutputPageRoleReviewItem[];
}

export interface ProjectKnowledge {
  project: { id: number; name: string; description: string };
  requirements: BusinessRequirement[];
  published_cases: Array<{
    link: RequirementCaseLink;
    case: CaseOut;
    blueprint: Record<string, unknown> | null;
    context: Record<string, unknown> | null;
    keep_methods: string[];
    avoid_issues: string[];
  }>;
  case_relations: Array<{
    link: RequirementCaseLink;
    case: CaseOut;
    blueprint: Record<string, unknown> | null;
    context: Record<string, unknown> | null;
    keep_methods: string[];
    avoid_issues: string[];
  }>;
}

export interface BriefImportPreview {
  filename: string;
  file_sha256: string;
  source_columns: string[];
  row_count: number;
  counts: Record<string, number>;
  has_blocking_errors: boolean;
  rows: Array<{
    row_number: number;
    values: Record<string, string>;
    requirement_id: number | null;
    case_id: number | null;
    errors: string[];
    warnings: string[];
    status: "ready" | "blocked";
  }>;
}

export interface SearchCaseContext {
  id: number; case_id: number; case_name: string; product_category: string;
  source_type: string; project_id: number | null; image_id: number; image_url: string;
  annotation_id: number | null; blueprint_id: number | null; pattern_ids: number[];
  use_scene: string | null; content_purpose: string | null; channel: string | null;
  page_role: string | null; target_audience_json: string[] | null;
  evidence_strength: "standard" | "weak";
  field_sources: Record<string, { status?: string; [key: string]: unknown }>;
  suggestions: Record<string, { value?: string; status?: string; [key: string]: unknown }>;
  confirmation_status: "draft" | "verified"; reviewer: string | null;
  verified_at: string | null; version: number; missing_fields: string[];
  history?: Array<Record<string, unknown>>;
}

export interface BusinessRequirementMatch {
  requirement: BusinessRequirement;
  pattern_matches: {
    pattern: LayoutPattern;
    score: number;
    reasons: string[];
  }[];
  case_matches: {
    case_id: number;
    name: string;
    blueprint_id: number;
    score: number;
    reasons: string[];
  }[];
}

export interface LayoutSearchResult {
  id: number;
  name: string;
  result_type: "pattern" | "case" | "external_reference";
  total_score: number;
  score_breakdown: {
    business_scene: number;
    required_modules: number;
    layout_structure: number;
    information_density: number;
    visual_style: number;
    verification: number;
  };
  match_reasons: string[];
  matched_required_modules: string[];
  missing_required_modules: string[];
  reusable_modules: string[];
  adaptation_needed: string[];
  risks: string[];
  source_case_ids: number[];
  source_blueprint_ids: number[];
  related_pattern_ids: number[];
  review_status: string;
  company_score_eligible: boolean;
  acceptance_eligible: boolean;
  rank: number;
  content_purpose?: string;
  page_role?: string;
}

export interface LayoutSearchResponse {
  requirement: BusinessRequirement;
  search_run_id: number;
  patterns: LayoutSearchResult[];
  cases: LayoutSearchResult[];
  external_references: LayoutSearchResult[];
  excluded_results: LayoutSearchResult[];
  constraints_applied: Record<string, unknown>;
  search_summary: {
    pattern_count: number;
    case_count: number;
    external_reference_count: number;
    excluded_count: number;
    elapsed_ms: number;
    reference_analysis: {
      id: number;
      generation_mode: string;
      model_name: string;
      prompt_version: string;
      failure_reason: string;
    } | null;
  };
  scoring_version: string;
  usage_mode?: string;
  feedback?: Array<{
    result_type: "case";
    result_id: number;
    rank: number;
    relevance: "relevant" | "partially_relevant" | "irrelevant";
    reviewer: string;
    notes: string;
  }>;
}

export interface DailyWorkbench {
  pending_requirements: number;
  searchable_requirements: number;
  pending_feedback: number;
  continue_requirement_id: number | null;
  recent_runs: Array<{
    run_id: number;
    requirement_id: number;
    requirement_title: string;
    case_count: number;
    feedback_complete: boolean;
    created_at: string;
  }>;
}

export interface RealSearchAcceptanceResult extends LayoutSearchResult {
  image_url: string;
  product_category: string;
  content_purpose?: string;
  page_role?: string;
  source_evidence: Record<string, unknown>;
}

export type AcceptanceDecision = {
  requirement_id: number;
  result_type: "pattern" | "case" | "none";
  result_id: number;
  relevance: "relevant" | "irrelevant" | "uncertain";
  reasons: string[];
  notes: string;
};

export interface RealSearchAcceptanceDataset {
  dataset_version: string;
  name: string;
  scoring_version: string;
  calibration_count: number;
  holdout_count: number;
  holdout_executed: boolean;
  holdout_read: boolean;
  completed_count: number;
  calibration: Array<{
    requirement: Pick<BusinessRequirement, "id" | "title" | "raw_requirement" | "product_category" | "content_purpose" | "page_role" | "required_modules_json" | "forbidden_modules_json">;
    search_run_id: number;
    scoring_version: string;
    cases: RealSearchAcceptanceResult[];
    patterns: RealSearchAcceptanceResult[];
    feedback: Array<{ id: number; result_type: string; result_id: number; rank: number; relevance: string; reviewer: string; notes: string; created_at: string }>;
  }>;
}

export interface RealSearchHoldoutDataset {
  dataset_version: string;
  name: string;
  scoring_version: string;
  holdout_executed: boolean;
  holdout_read: boolean;
  pattern_search_enabled: false;
  pattern_pause_reason: string;
  human_answer_count: number;
  tasks: Array<{
    requirement: Pick<BusinessRequirement, "id" | "title" | "raw_requirement" | "product_category" | "content_purpose" | "page_role" | "required_modules_json" | "forbidden_modules_json">;
    search_run_id: number;
    cases: Array<Pick<RealSearchAcceptanceResult, "id" | "name" | "rank" | "image_url" | "product_category" | "content_purpose" | "page_role" | "match_reasons"> & { deduction_reasons: string[] }>;
    feedback_count: number;
  }>;
}

export interface LayoutDirection extends LayoutBlueprintInput {
  id: number;
  requirement_id: number;
  generation_version: number;
  strategy_level: "conservative" | "balanced" | "exploratory";
  name: string;
  rationale: string;
  applicable_reason: string;
  source_pattern_ids: number[];
  source_case_ids: number[];
  generation_mode: "model" | "heuristic";
  failure_reason: string;
  status: string;
  created_at: string;
  updated_at: string;
}

export interface LayoutDirectionSet {
  requirement: BusinessRequirement;
  generation_version: number;
  directions: LayoutDirection[];
}

export interface LayoutDirectionFeedback {
  id: number;
  requirement_id: number;
  direction_id: number;
  action:
    | "selected"
    | "adjustment_requested"
    | "adjusted_confirmed"
    | "rejected";
  actor: string;
  notes: string;
  adjusted_modules_json: LayoutModule[] | null;
  created_at: string;
}

async function j<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const body = await res.json().catch(() => null) as
      | { detail?: string | Array<{ msg?: string }> }
      | null;
    const detail = Array.isArray(body?.detail)
      ? body.detail.map((item) => item.msg).filter(Boolean).join("；")
      : body?.detail;
    throw new Error(detail || `请求失败（${res.status}）`);
  }
  return res.json();
}

export const api = {
  analyze: (
    file: File,
    meta?: {
      uploader?: string;
      source_type?: string;
      source_url?: string;
      rights_note?: string;
      product_category?: string;
      asset_category?: string;
      asset_subcategory?: string;
    }
  ) => {
    const fd = new FormData();
    fd.append("file", file);
    Object.entries(meta || {}).forEach(([key, value]) => {
      if (value) fd.append(key, value);
    });
    return fetch("/api/analyze", { method: "POST", body: fd }).then((r) =>
      j<CaseOut>(r)
    );
  },
  analyzeBatch: (
    files: File[],
    meta?: {
      uploader?: string;
      source_type?: string;
      source_url?: string;
      rights_note?: string;
      product_category?: string;
      asset_category?: string;
      asset_subcategory?: string;
    }
  ) => {
    const fd = new FormData();
    files.forEach((f) => fd.append("files", f));
    Object.entries(meta || {}).forEach(([key, value]) => {
      if (value) fd.append(key, value);
    });
    return fetch("/api/analyze/batch", { method: "POST", body: fd }).then((r) =>
      j<{ batch_id: string; total: number }>(r)
    );
  },
  batchStatus: (id: string) =>
    fetch(`/api/analyze/batch/${id}`, { cache: "no-store" }).then((r) =>
      j<{
        batch_id: string;
        total: number;
        done: number;
        failed: number;
        skipped: number;
        status: string;
        case_ids: number[];
        errors: string[];
        skipped_files: string[];
        concurrency: number;
      }>(r)
    ),
  cases: (
    q = "",
    tag = "",
    assetCategory = "",
    assetSubcategory = "",
    projectId?: number,
    trustStatus = "",
    analysisMode = "",
    productName = "",
    contentPurpose = "",
    pageRole = ""
  ) => {
    const p = new URLSearchParams();
    if (q) p.set("q", q);
    if (tag) p.set("tag", tag);
    if (assetCategory) p.set("asset_category", assetCategory);
    if (assetSubcategory) p.set("asset_subcategory", assetSubcategory);
    if (projectId) p.set("project_id", String(projectId));
    if (trustStatus) p.set("trust_status", trustStatus);
    if (analysisMode) p.set("analysis_mode", analysisMode);
    if (productName) p.set("product_name", productName);
    if (contentPurpose) p.set("content_purpose", contentPurpose);
    if (pageRole) p.set("page_role", pageRole);
    return fetch(`/api/cases?${p.toString()}`, { cache: "no-store" }).then((r) =>
      j<CaseOut[]>(r)
    );
  },
  companyCases: () =>
    fetch("/api/company-cases", { cache: "no-store" }).then((r) => j<CaseOut[]>(r)),
  companyAssets: () =>
    fetch("/api/company-assets", { cache: "no-store" }).then((r) => j<CaseOut[]>(r)),
  case: (id: number | string) =>
    fetch(`/api/cases/${id}`, { cache: "no-store" }).then((r) => j<CaseOut>(r)),
  updateCaseBusiness: (id: number | string, payload: CaseBusinessUpdate) =>
    fetch(`/api/cases/${id}/business`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }).then((r) => j<CaseOut>(r)),
  layoutBlueprints: (caseId: number | string) =>
    fetch(`/api/cases/${caseId}/layout-blueprints`, {
      cache: "no-store",
    }).then((r) => j<LayoutBlueprint[]>(r)),
  generateLayoutBlueprint: (caseId: number | string) =>
    fetch(`/api/cases/${caseId}/layout-blueprints/generate`, {
      method: "POST",
    }).then((r) => j<LayoutBlueprint>(r)),
  reviseLayoutBlueprint: (
    blueprintId: number,
    payload: LayoutBlueprintInput
  ) =>
    fetch(`/api/layout-blueprints/${blueprintId}/revise`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }).then((r) => j<LayoutBlueprint>(r)),
  verifyLayoutBlueprint: (blueprintId: number, editor: string) =>
    fetch(`/api/layout-blueprints/${blueprintId}/verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ editor }),
    }).then((r) => j<LayoutBlueprint>(r)),
  layoutPatterns: (filters?: {
    orientation?: string;
    scene?: string;
    channel?: string;
    review_status?: string;
    canvas_ratio?: string;
    information_density?: string;
    confidence_level?: string;
  }) => {
    const params = new URLSearchParams();
    Object.entries(filters || {}).forEach(([key, value]) => {
      if (value) params.set(key, value);
    });
    return fetch(`/api/layout-patterns?${params.toString()}`, {
      cache: "no-store",
    }).then((r) => j<LayoutPattern[]>(r));
  },
  createLayoutPattern: (payload: LayoutPatternCreate) =>
    fetch("/api/layout-patterns", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }).then((r) => j<LayoutPattern>(r)),
  verifyLayoutPattern: (patternId: number, editor: string) =>
    fetch(`/api/layout-patterns/${patternId}/verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ editor }),
    }).then((r) => j<LayoutPattern>(r)),
  layoutPattern: (patternId: number | string) =>
    fetch(`/api/layout-patterns/${patternId}`, { cache: "no-store" }).then((r) =>
      j<LayoutPattern>(r)
    ),
  rebuildLayoutPatterns: (
    dryRun: boolean,
    similarityThreshold = 0.72,
    minimumEvidence = 3
  ) =>
    fetch("/api/layout-patterns/rebuild", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        dry_run: dryRun,
        similarity_threshold: similarityThreshold,
        minimum_evidence: minimumEvidence,
      }),
    }).then((r) => j<{
      dry_run: boolean;
      candidate_count: number;
      written: number;
      updated: number;
      skipped: number;
      candidates: LayoutPatternCandidate[];
    }>(r)),
  layoutPatternEvidence: (patternId: number | string) =>
    fetch(`/api/layout-patterns/${patternId}/evidence`, {
      cache: "no-store",
    }).then((r) => j<LayoutPatternEvidence>(r)),
  updateLayoutPattern: (patternId: number, payload: {
    name?: string; description?: string; suitable_scenes_json?: string[];
    unsuitable_scenes_json?: string[]; reviewer?: string;
    product_category_tags_json?: string[];
    content_purpose_tags_json?: string[];
    campaign_stage_tags_json?: string[];
    business_context_review_status?: "suggested" | "verified" | "stale";
  }) =>
    fetch(`/api/layout-patterns/${patternId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }).then((r) => j<LayoutPattern>(r)),
  disableLayoutPattern: (patternId: number, editor: string) =>
    fetch(`/api/layout-patterns/${patternId}/disable`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ editor }),
    }).then((r) => j<LayoutPattern>(r)),
  createBusinessRequirement: (payload: BusinessRequirementCreate) =>
    fetch("/api/business-requirements", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }).then((r) => j<BusinessRequirement>(r)),
  businessRequirements: () =>
    fetch("/api/business-requirements", { cache: "no-store" }).then((r) =>
      j<BusinessRequirement[]>(r)
    ),
  dailyBusinessRequirements: () =>
    fetch("/api/daily/business-requirements", { cache: "no-store" }).then((r) =>
      j<BusinessRequirement[]>(r)
    ),
  knowledgeProjects: () =>
    fetch("/api/daily/knowledge-projects", { cache: "no-store" }).then((r) =>
      j<Array<{ id: number; name: string; description?: string; knowledge_url: string }>>(r)
    ),
  previewRequirementImport: (file: File, mapping: Record<string, string> = {}) => {
    const body = new FormData();
    body.append("file", file);
    body.append("mapping_json", JSON.stringify(mapping));
    return fetch("/api/business-requirement-links/import/preview", { method: "POST", body })
      .then((r) => j<BriefImportPreview>(r));
  },
  executeRequirementImport: (file: File, mapping: Record<string, string> = {}) => {
    const body = new FormData();
    body.append("file", file);
    body.append("mapping_json", JSON.stringify(mapping));
    return fetch("/api/business-requirement-links/import/execute", { method: "POST", body })
      .then((r) => j<{ created_requirements: number; created_links: number; created_events: number; idempotent: boolean }>(r));
  },
  requirementCaseLinks: (requirementId: number | string) =>
    fetch(`/api/business-requirements/${requirementId}/case-links`, { cache: "no-store" })
      .then((r) => j<RequirementCaseLink[]>(r)),
  createRequirementCaseLink: (requirementId: number | string, payload: Record<string, unknown>) =>
    fetch(`/api/business-requirements/${requirementId}/case-links`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
    }).then((r) => j<RequirementCaseLink>(r)),
  verifyRequirementCaseLink: (linkId: number, payload: Record<string, unknown>) =>
    fetch(`/api/business-requirement-case-links/${linkId}/verify`, {
      method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
    }).then((r) => j<RequirementCaseLink>(r)),
  historicalLinkingRequirements: () =>
    fetch("/api/historical-linking/requirements", { cache: "no-store" })
      .then((r) => j<BusinessRequirement[]>(r)),
  historicalLinkingCandidates: (requirementId: number, search = "") => {
    const params = new URLSearchParams();
    if (search) params.set("search", search);
    return fetch(`/api/historical-linking/requirements/${requirementId}/candidates?${params}`, { cache: "no-store" })
      .then((r) => j<HistoricalCandidatesResponse>(r));
  },
  submitHistoricalLinks: (requirementId: number, payload: Record<string, unknown>) =>
    fetch(`/api/historical-linking/requirements/${requirementId}/submit`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
    }).then((r) => j<{ created: number; updated: number; events: number; idempotent: boolean; project_id: number | null; links: RequirementCaseLink[] }>(r)),
  replaceHistoricalLinks: (requirementId: number, payload: Record<string, unknown>) =>
    fetch(`/api/historical-linking/requirements/${requirementId}/replace`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
    }).then((r) => j<{ created: number; updated: number; invalidated: number; events: number; idempotent: boolean; project_id: number | null; links: RequirementCaseLink[] }>(r)),
  finalOutputPageRoleReview: (requirementId: number) =>
    fetch(`/api/historical-linking/requirements/${requirementId}/page-role-review`, { cache: "no-store" })
      .then((r) => j<FinalOutputPageRoleReview>(r)),
  confirmFinalOutputPageRoles: (requirementId: number, payload: Record<string, unknown>) =>
    fetch(`/api/historical-linking/requirements/${requirementId}/page-role-review`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
    }).then((r) => j<{ updated: number; events: number; idempotent: boolean; backup_path: string; links: RequirementCaseLink[] }>(r)),
  projectKnowledge: (projectId: number | string) =>
    fetch(`/api/projects/${projectId}/knowledge`, { cache: "no-store" })
      .then((r) => j<ProjectKnowledge>(r)),
  businessRequirement: (id: number | string) =>
    fetch(`/api/business-requirements/${id}`, { cache: "no-store" }).then((r) =>
      j<BusinessRequirement>(r)
    ),
  updateBusinessRequirement: (
    id: number | string,
    payload: BusinessRequirementCreate
  ) =>
    fetch(`/api/business-requirements/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }).then((r) => j<BusinessRequirement>(r)),
  confirmBusinessRequirement: (id: number | string, reviewer: string, notes = "") =>
    fetch(`/api/business-requirements/${id}/confirm`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reviewer, notes }),
    }).then((r) => j<BusinessRequirement>(r)),
  returnBusinessRequirement: (id: number | string, reviewer: string, notes = "") =>
    fetch(`/api/business-requirements/${id}/return`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reviewer, notes }),
    }).then((r) => j<BusinessRequirement>(r)),
  searchCaseContexts: (params = "") =>
    fetch(`/api/admin/search-case-contexts${params ? `?${params}` : ""}`, { cache: "no-store" })
      .then((r) => j<{ target_count: number; item_count: number; items: SearchCaseContext[] }>(r)),
  initializeSearchCaseContexts: (execute = false) =>
    fetch(`/api/admin/search-case-contexts/initialize?execute=${execute}`, { method: "POST" })
      .then((r) => j<Record<string, unknown>>(r)),
  updateSearchCaseContexts: (payload: { case_ids: number[]; values: Record<string, unknown>; reviewer: string; notes?: string; verify?: boolean }) =>
    fetch("/api/admin/search-case-contexts/batch", {
      method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
    }).then((r) => j<{ affected_count: number; items: SearchCaseContext[] }>(r)),
  uploadRequirementReference: (file: File) => {
    const body = new FormData();
    body.append("file", file);
    return fetch("/api/business-requirements/reference-image", {
      method: "POST",
      body,
    }).then((r) => j<{ path: string }>(r));
  },
  matchBusinessRequirement: (requirementId: number) =>
    fetch(`/api/business-requirements/${requirementId}/match`, {
      method: "POST",
    }).then((r) => j<BusinessRequirementMatch>(r)),
  searchRequirementLayouts: (
    requirementId: number | string,
    payload = {
      pattern_limit: 10,
      case_limit: 20,
      include_unverified: false,
      reanalyze_reference: false,
      scoring_version: "layout-search-ranking-v2",
    }
  ) =>
    fetch(`/api/business-requirements/${requirementId}/layout-search`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }).then((r) => j<LayoutSearchResponse>(r)),
  dailySearch: (requirementId: number | string) =>
    fetch(`/api/business-requirements/${requirementId}/daily-search`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ case_limit: 5 }),
    }).then((r) => j<LayoutSearchResponse>(r)),
  latestDailySearch: (requirementId: number | string) =>
    fetch(`/api/business-requirements/${requirementId}/daily-search/latest`, {
      cache: "no-store",
    }).then((r) => j<LayoutSearchResponse>(r)),
  submitDailySearchFeedback: (
    runId: number,
    payload: {
      reviewer: string;
      decisions: Array<{
        result_id: number;
        rank: number;
        relevance: "relevant" | "partially_relevant" | "irrelevant";
        notes?: string;
      }>;
    }
  ) => fetch(`/api/layout-search-runs/${runId}/daily-feedback`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  }).then((r) => j<{ created: number; total: number; idempotent: boolean }>(r)),
  dailyWorkbench: () =>
    fetch("/api/daily-workbench", { cache: "no-store" }).then((r) => j<DailyWorkbench>(r)),
  latestRequirementLayoutSearch: (requirementId: number | string) =>
    fetch(`/api/business-requirements/${requirementId}/layout-search/latest`, {
      cache: "no-store",
    }).then((r) => j<LayoutSearchResponse>(r)),
  addLayoutSearchFeedback: (
    runId: number,
    payload: {
      result_type: "pattern" | "case";
      result_id: number;
      rank: number;
      relevance: "relevant" | "partially_relevant" | "irrelevant";
      reviewer: string;
      notes?: string;
    }
  ) =>
    fetch(`/api/layout-search-runs/${runId}/feedback`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }).then((r) => j<{ id: number }>(r)),
  realSearchAcceptance: (version: string) =>
    fetch(`/api/layout-search/acceptance/${encodeURIComponent(version)}`, { cache: "no-store" }).then((r) =>
      j<RealSearchAcceptanceDataset>(r)
    ),
  addRealSearchAcceptanceFeedback: (
    version: string,
    payload: { requirement_id: number; result_type: "pattern" | "case" | "none"; result_id: number; relevance: "relevant" | "irrelevant" | "uncertain"; reviewer: string; notes: string }
  ) => fetch(`/api/layout-search/acceptance/${encodeURIComponent(version)}/feedback`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
  }).then((r) => j<{ id: number }>(r)),
  submitRealSearchAcceptance: (version: string, payload: { reviewer: string; decisions: AcceptanceDecision[] }) =>
    fetch(`/api/layout-search/acceptance/${encodeURIComponent(version)}/submit`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
    }).then((r) => j<{ created: number; total: number; idempotent: boolean }>(r)),
  realSearchHoldout: (version: string) =>
    fetch(`/api/layout-search/holdout/${encodeURIComponent(version)}`, { cache: "no-store" }).then((r) =>
      j<RealSearchHoldoutDataset>(r)
    ),
  submitRealSearchHoldout: (version: string, payload: { reviewer: string; decisions: AcceptanceDecision[] }) =>
    fetch(`/api/layout-search/holdout/${encodeURIComponent(version)}/submit`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
    }).then((r) => j<{ created: number; total: number; idempotent: boolean }>(r)),
  layoutSearchEvaluation: (datasetVersion = "") =>
    fetch(`/api/layout-search/evaluation${datasetVersion ? `?dataset_version=${encodeURIComponent(datasetVersion)}` : ""}`, { cache: "no-store" }).then((r) =>
      j<LayoutSearchEvaluation>(r)
    ),
  layoutSearchGroundTruth: (datasetVersion = "") =>
    fetch(`/api/layout-search/ground-truth${datasetVersion ? `?dataset_version=${encodeURIComponent(datasetVersion)}` : ""}`, { cache: "no-store" }).then((r) =>
      j<LayoutSearchGroundTruth[]>(r)
    ),
  layoutSearchDatasets: () =>
    fetch("/api/layout-search/datasets", { cache: "no-store" }).then((r) =>
      j<LayoutSearchDataset[]>(r)
    ),
  layoutSearchDataset: (version: string) =>
    fetch(`/api/layout-search/datasets/${encodeURIComponent(version)}`, { cache: "no-store" }).then((r) =>
      j<LayoutSearchDataset & { ground_truth: LayoutSearchGroundTruth[]; evaluation: LayoutSearchEvaluation }>(r)
    ),
  createLayoutSearchDataset: (payload: {
    dataset_version: string; name: string; description: string;
    dataset_kind: "real" | "fixture"; created_by: string;
  }) =>
    fetch("/api/layout-search/datasets", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }).then((r) => j<LayoutSearchDataset>(r)),
  createLayoutSearchGroundTruth: (payload: Omit<LayoutSearchGroundTruth, "id" | "frozen_at" | "created_at">) =>
    fetch("/api/layout-search/ground-truth", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }).then((r) => j<LayoutSearchGroundTruth>(r)),
  updateLayoutSearchGroundTruth: (
    id: number,
    payload: Pick<LayoutSearchGroundTruth, "expected_relevance" | "reviewer" | "reason" | "dataset_split">
  ) =>
    fetch(`/api/layout-search/ground-truth/${id}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }).then((r) => j<LayoutSearchGroundTruth>(r)),
  deleteLayoutSearchGroundTruth: (id: number) =>
    fetch(`/api/layout-search/ground-truth/${id}`, {
      method: "DELETE",
    }).then((r) => j<{ deleted: boolean; id: number }>(r)),
  freezeLayoutSearchGroundTruth: (dataset_version: string) =>
    fetch("/api/layout-search/ground-truth/freeze", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dataset_version }),
    }).then((r) => j<{ dataset_version: string; count: number; frozen_at: string }>(r)),
  runLayoutSearchEvaluation: (dataset_version: string, dataset_split?: "calibration" | "holdout") =>
    fetch("/api/layout-search/evaluation/run", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dataset_version, dataset_split }),
    }).then((r) => j<LayoutSearchEvaluation>(r)),
  importLayoutSearchEvaluation: (file: File, execute = false) => {
    const body = new FormData();
    body.append("file", file);
    return fetch(`/api/layout-search/evaluation/import?execute=${execute}`, {
      method: "POST", body,
    }).then((r) => j<{ dry_run: boolean; dataset_version: string; annotation_count: number; valid: boolean }>(r));
  },
  generateLayoutDirections: (requirementId: number) =>
    fetch(`/api/business-requirements/${requirementId}/directions/generate`, {
      method: "POST",
    }).then((r) => j<LayoutDirectionSet>(r)),
  addLayoutDirectionFeedback: (
    directionId: number,
    payload: {
      action: LayoutDirectionFeedback["action"];
      actor: string;
      notes: string;
      adjusted_modules_json?: LayoutModule[];
    }
  ) =>
    fetch(`/api/layout-directions/${directionId}/feedback`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }).then((r) => j<LayoutDirectionFeedback>(r)),
  reviewCase: (id: number | string, review: CaseReviewInput) =>
    fetch(`/api/cases/${id}/review`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(review),
    }).then((r) => j<CaseOut>(r)),
  caseVersions: (id: number | string) =>
    fetch(`/api/cases/${id}/versions`, { cache: "no-store" }).then((r) =>
      j<CaseVersion[]>(r)
    ),
  projects: () =>
    fetch("/api/projects", { cache: "no-store" }).then((r) =>
      j<ProjectOut[]>(r)
    ),
  assignCaseProject: (id: number | string, projectId: number | null) =>
    fetch(`/api/cases/${id}/project`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ project_id: projectId }),
    }).then((r) => j<CaseOut>(r)),
  addPreference: (
    id: number | string,
    event_type: PreferenceEventType,
    actor = "",
    context = ""
  ) =>
    fetch(`/api/cases/${id}/preferences`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ event_type, value: 1, actor, context }),
    }).then((r) => j<{ id: number }>(r)),
  casePreferences: (id: number | string) =>
    fetch(`/api/cases/${id}/preferences`, { cache: "no-store" }).then((r) =>
      j<Record<string, number>>(r)
    ),
  trainingOverview: () =>
    fetch("/api/training/overview", { cache: "no-store" }).then((r) =>
      j<TrainingOverview>(r)
    ),
  trainingTaskPack: () =>
    fetch("/api/training/task-pack", { cache: "no-store" }).then((r) =>
      j<TrainingTaskPack>(r)
    ),
  trainingReadiness: () =>
    fetch("/api/training/readiness", { cache: "no-store" }).then((r) =>
      j<TrainingReadiness[]>(r)
    ),
  trainingReviewQuality: (projectId?: number) => {
    const params = new URLSearchParams();
    if (projectId) params.set("project_id", String(projectId));
    return fetch(`/api/training/review-quality?${params.toString()}`, {
      cache: "no-store",
    }).then((r) => j<ReviewQuality[]>(r));
  },
  batchReview: (
    caseIds: number[],
    action: "confirm" | "recommend" | "reject",
    reviewer: string,
    reviewNotes = "",
    businessLine = "",
    keepReasons: string[] = [],
    avoidReasons: string[] = []
  ) =>
    fetch("/api/training/batch-review", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        case_ids: caseIds,
        action,
        reviewer,
        review_notes: reviewNotes,
        business_line: businessLine,
        keep_reasons: keepReasons,
        avoid_reasons: avoidReasons,
      }),
    }).then((r) =>
      j<{
        action: string;
        updated: number[];
        updated_count: number;
        missing: number[];
        failed: { case_id: number; detail: string }[];
      }>(r)
    ),
  batchCategorize: (
    caseIds: number[],
    assetCategory: "layout" | "style" | "color" | "photo",
    actor: string
  ) =>
    fetch("/api/training/batch-categorize", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        case_ids: caseIds,
        asset_category: assetCategory,
        actor,
      }),
    }).then((r) =>
      j<{
        asset_category: string;
        updated: number[];
        updated_count: number;
      }>(r)
    ),
  categorySuggestions: (projectId?: number) => {
    const params = new URLSearchParams();
    if (projectId) params.set("project_id", String(projectId));
    return fetch(`/api/training/category-suggestions?${params.toString()}`, {
      cache: "no-store",
    }).then((r) => j<CategorySuggestion[]>(r));
  },
  categoryDiscovery: () =>
    fetch("/api/training/category-discovery", {
      cache: "no-store",
    }).then((r) => j<CategoryDiscovery[]>(r)),
  suggestCategories: (caseIds: number[]) =>
    fetch("/api/training/batch-suggest-categories", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ case_ids: caseIds }),
    }).then((r) =>
      j<{
        suggestions: CategorySuggestion[];
        suggested_count: number;
        failed: { case_id: number; detail: string }[];
      }>(r)
    ),
  startCategorySuggestionJob: (caseIds: number[]) =>
    fetch("/api/training/category-suggestion-jobs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ case_ids: caseIds }),
    }).then((r) => j<CategorySuggestionJob>(r)),
  categorySuggestionJob: (jobId: number) =>
    fetch(`/api/training/category-suggestion-jobs/${jobId}`, {
      cache: "no-store",
    }).then((r) => j<CategorySuggestionJob>(r)),
  latestCategorySuggestionJob: () =>
    fetch("/api/training/category-suggestion-job-status", {
      cache: "no-store",
    }).then((r) => j<CategorySuggestionJob | null>(r)),
  reanalyzeCase: (id: number | string) =>
    fetch(`/api/cases/${id}/reanalyze`, { method: "POST" }).then((r) =>
      j<CaseOut>(r)
    ),
  serviceFeedback: (
    runId: number,
    outcome: "adopted" | "rejected" | "needs_revision",
    actor: string,
    notes = ""
  ) =>
    fetch(`/api/service-runs/${runId}/feedback`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ outcome, actor, notes }),
    }).then((r) =>
      j<{
        run_id: number;
        previous_status: string;
        status: string;
        evidence_cases_updated: number[];
      }>(r)
    ),
  serviceRuns: (limit = 50) =>
    fetch(`/api/service-runs?limit=${limit}`, { cache: "no-store" }).then((r) =>
      j<ServiceRunSummary[]>(r)
    ),
  serviceRun: (id: number | string) =>
    fetch(`/api/service-runs/${id}`, { cache: "no-store" }).then((r) =>
      j<ServiceRunDetail>(r)
    ),
  tags: () =>
    fetch(`/api/tags`, { cache: "no-store" }).then((r) =>
      j<{ id: number; name: string; category: string; count: number }[]>(r)
    ),
  search: (input: SearchInput) => {
    const fd = new FormData();
    if (input.query_text) fd.append("query_text", input.query_text);
    if (input.product) fd.append("product", input.product);
    if (input.scene) fd.append("scene", input.scene);
    if (input.content_type) fd.append("content_type", input.content_type);
    if (input.source_type) fd.append("source_type", input.source_type);
    if (input.tags?.length) fd.append("tags", input.tags.join(","));
    if (input.reference_image) fd.append("reference_image", input.reference_image);
    return fetch("/api/search", { method: "POST", body: fd }).then((r) =>
      j<SearchHit[]>(r)
    );
  },
  concept: (businessLine = "") => {
    const params = new URLSearchParams();
    if (businessLine) params.set("business_line", businessLine);
    return fetch(`/api/concept?${params.toString()}`, { cache: "no-store" }).then(
      (r) => j<ConceptData>(r)
    );
  },
  methodology: () =>
    fetch(`/api/concept/methodology`, { method: "POST" }).then((r) =>
      j<{ enabled: boolean; methodology: string; model?: string; note?: string }>(r)
    ),
  recommend: (input: {
    text: string;
    industry?: string;
    channel?: string;
    campaign_stage?: string;
    focus_category?: "layout" | "style" | "color" | "photo";
    business_goal?: string;
    file?: File | null;
  }) => {
    const fd = new FormData();
    fd.append("text", input.text);
    fd.append("industry", input.industry || "");
    fd.append("channel", input.channel || "");
    fd.append("campaign_stage", input.campaign_stage || "");
    fd.append("focus_category", input.focus_category || "layout");
    fd.append("business_goal", input.business_goal || "");
    if (input.file) fd.append("file", input.file);
    return fetch(`/api/recommend`, { method: "POST", body: fd }).then((r) =>
      j<RecommendResult>(r)
    );
  },
};

export interface CaseReviewInput {
  reviewer: string;
  trust_status: "ai_unverified" | "verified" | "company_recommended" | "rejected";
  review_decision: "" | "adopt" | "adapt" | "reject";
  review_notes: string;
  blueprint_correct?: boolean;
  business_reusable?: boolean;
  business_line?: string;
  channel?: string;
  campaign_stage?: string;
  business_goal?: string;
  product_name?: string;
  content_purpose?: string;
  page_role?: PageRole;
  sequence_index?: number | null;
  brief_ref?: string;
  asset_category?: "layout" | "style" | "color" | "photo";
  name?: string;
  summary?: string;
  layout_type?: string;
  alignment?: string;
  hierarchy?: string[];
  style_tags?: string[];
  mood_keywords?: string[];
  color_description?: string;
  why_good?: string[];
  reusable_methods?: string[];
  prompt?: string;
  keep_reasons: string[];
  avoid_reasons: string[];
}

export interface CaseVersion {
  version: number;
  source: string;
  model_name: string;
  prompt_version: string;
  editor: string;
  created_at: string;
}

export interface ProjectOut {
  id: number;
  name: string;
  description: string;
  business_line: string;
  status: string;
  is_gold: boolean;
  case_count: number;
  verified_count: number;
  recommended_count: number;
  model_analyzed_count: number;
  company_published_count: number;
  created_at: string;
}

export type PreferenceEventType =
  | "like"
  | "dislike"
  | "adopt"
  | "reject"
  | "favorite"
  | "selected"
  | "published";

export interface TrainingOverview {
  total_cases: number;
  reviewed_cases: number;
  unreviewed_cases: number;
  verified_cases: number;
  recommended_cases: number;
  rejected_cases: number;
  preference_events: number;
  service_runs: number;
  adopted_service_runs: number;
  service_outcomes: Record<string, number>;
  business_line_coverage: Record<
    string,
    {
      total: number;
      model_analyzed: number;
      company_published: number;
      trusted: number;
      recommended: number;
    }
  >;
  training_matrix: {
    business_line: string;
    project_id: number | null;
    ready_categories: number;
    cells: Record<
      "layout" | "style" | "color" | "photo",
      {
        total: number;
        company_published: number;
        model_analyzed: number;
        trusted: number;
        recommended: number;
        ready: boolean;
        gaps: string[];
      }
    >;
  }[];
  maturity_score: number;
  targets: {
    trusted_cases: number;
    recommended_cases: number;
    preference_events: number;
  };
  category_coverage: Record<
    string,
    { total: number; trusted: number; recommended: number }
  >;
}

export interface TrainingReadiness {
  business_line: string;
  stage:
    | "collect"
    | "organize"
    | "analyze"
    | "verify"
    | "curate"
    | "operate"
    | "feedback"
    | "operational";
  score: number;
  next_action: string;
  service_mode: "reference_only" | "pilot" | "operational";
  review_candidate_ids: number[];
  weekly_actions: string[];
  owner_role: string;
  acceptance_criteria: string[];
  asset_category_coverage: Record<
    "layout" | "style" | "color" | "photo",
    { current: number; target: number; met: boolean }
  >;
  coverage_gaps: ("layout" | "style" | "color" | "photo")[];
  gates: Record<
    | "company_assets"
    | "category_balance"
    | "model_analyzed"
    | "human_verified"
    | "company_recommended"
    | "service_runs"
    | "adopted_runs",
    { current: number; target: number; met: boolean }
  >;
}

export interface TrainingTaskPack {
  generated_at: string;
  total_tasks: number;
  ready_cells: number;
  total_cells: number;
  tasks: {
    task_id: string;
    business_line: string;
    project_id: number | null;
    asset_category: "layout" | "style" | "color" | "photo";
    category_label: string;
    priority: "urgent" | "high" | "normal";
    owner_role: string;
    next_action: string;
    candidate_case_ids: number[];
    current: {
      company_published: number;
      model_analyzed: number;
      trusted: number;
      recommended: number;
    };
    acceptance_criteria: string[];
  }[];
}

export interface ReviewQuality {
  case_id: number;
  score: number;
  ready: boolean;
  warnings: string[];
  model_name: string;
  analysis_version: number;
}

export interface CategorySuggestion {
  id: number;
  case_id: number;
  suggested_category: "layout" | "style" | "color" | "photo";
  confidence: number;
  reason: string;
  signals: string[];
  model_name: string;
  status: "pending" | "accepted" | "overridden" | "superseded";
  reviewer: string;
  created_at: string;
}

export interface CategorySuggestionJob {
  id: number;
  status:
    | "queued"
    | "running"
    | "completed"
    | "completed_with_errors"
    | "failed"
    | "interrupted";
  total: number;
  completed: number;
  succeeded: number;
  failed: number;
  errors: { case_id: number | null; detail: string }[];
  created_at: string;
  started_at?: string | null;
  finished_at?: string | null;
}

export interface CategoryDiscovery {
  business_line: string;
  coverage: Record<"layout" | "style" | "color" | "photo", number>;
  gaps: {
    category: "layout" | "style" | "color" | "photo";
    label: string;
    needed: number;
    candidate_count: number;
  }[];
  candidates: Record<
    "layout" | "style" | "color" | "photo",
    {
      case_id: number;
      case_name: string;
      image_url: string;
      current_category: string;
      suggested_category: "layout" | "style" | "color" | "photo";
      confidence: number;
      reason: string;
      signals: string[];
      status: string;
    }[]
  >;
  suggested_count: number;
  total_assets: number;
}

export interface SearchInput {
  query_text?: string;
  product?: string;
  scene?: string;
  content_type?: string;
  source_type?: string;
  tags?: string[];
  reference_image?: File | null;
}

export interface SearchHit {
  case: CaseOut;
  score: number;
  reasons: string[];
}

export interface DistItem {
  name: string;
  count: number;
  pct: number;
}

export interface ConceptData {
  scope: string;
  total: number;
  contributing_cases: number;
  weighted_total: number;
  enough: boolean;
  threshold: number;
  trusted_count: number;
  company_published_count: number;
  model_analyzed_count: number;
  evidence_count: number;
  service_run_count: number;
  adopted_run_count: number;
  trust_counts: Record<string, number>;
  category_weights: Record<string, number>;
  distributions: Record<string, DistItem[]>;
  visual_dna: {
    colors: { hex: string; count: number }[];
    top_layout: string;
    top_style: string;
    top_grid: string;
  };
  principles: string[];
  explicit_guidance: {
    keep: { text: string; count: number }[];
    avoid: { text: string; count: number }[];
  };
  by_industry: {
    industry: string;
    count: number;
    top_layouts: DistItem[];
    top_styles: string[];
    top_colors: string[];
    principle: string;
  }[];
  weight_rules: {
    trust: Record<string, number>;
    preference: Record<string, number>;
    gold_project_multiplier: number;
  };
}

export interface RecommendResult {
  run_id: number;
  directions: string[];
  recommended_tags: string[];
  reference_case_ids: number[];
  prompt: string;
  has_reference: boolean;
  reference_style: string[];
  reference_palette: string[];
  reference_layout: string;
  reference_font: string;
  reference_summary: string;
  preference_applied: boolean;
  company_evidence: {
    scope: string;
    applied: boolean;
    evidence_level: "insufficient" | "growing" | "strong";
    trusted_cases: number;
    company_published_cases: number;
    model_analyzed_cases: number;
    evidence_cases: number;
    service_runs: number;
    adopted_runs: number;
    usage_mode: "reference_only" | "pilot" | "operational";
    layouts: string[];
    styles: string[];
    grids: string[];
    fonts: string[];
    color_families: string[];
    keep_rules: string[];
    avoid_rules: string[];
    industry_profile?: Record<string, unknown> | null;
  };
  company_maturity: "insufficient" | "growing" | "strong";
  company_usage_mode: "reference_only" | "pilot" | "operational";
  focus_category: "layout" | "style" | "color" | "photo";
  evidence_case_ids: number[];
}

export interface ServiceRunSummary {
  id: number;
  request_text: string;
  industry: string;
  channel: string;
  campaign_stage: string;
  focus_category: "layout" | "style" | "color" | "photo";
  business_goal: string;
  status: "generated" | "adopted" | "rejected" | "needs_revision";
  actor: string;
  feedback: string;
  evidence_case_ids: number[];
  created_at: string;
  updated_at: string;
}

export interface ServiceRunDetail extends ServiceRunSummary {
  company_profile_snapshot: RecommendResult["company_evidence"];
  result: RecommendResult;
}
