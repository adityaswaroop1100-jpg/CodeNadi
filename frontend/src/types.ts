export type EvidenceLabel = 'Verified (tested)' | 'Found in code' | 'Guess';

export interface EvidenceItem {
  name: string;
  file_path: string;
  line_number: number;
  evidence_label: EvidenceLabel;
}

export interface TracedFeature {
  feature_id: string;
  ui_label: string;
  event_type: string;
  component_name: string;
  file_path: string;
  line_number: number;
  evidence_label: EvidenceLabel;
  description: string;
  functions_called: { name: string; file_path: string; line_number: number }[];
  api_routes: { path: string; method: string; file_path: string; line_number: number }[];
  tables_touched: { table: string; operation: string; file_path: string; line_number: number }[];
  auth_actions: { action: string; file_path: string; line_number: number }[];
  unresolved_reason?: string | null;
}

export interface ModuleSummary {
  name: string;
  file_path: string;
  role: string;
  sample_actions: string[];
}

export interface TechHighlight {
  name: string;
  purpose: string;
}

export interface LanguageRole {
  language: string;
  file_count: number;
  percentage: number;
  role: string;
  sample_files: string[];
}

export interface PitchSections {
  hook: string;
  solution: string;
  architecture: string;
  proof: string;
}

export interface ProjectBrief {
  project_name: string;
  tagline: string;
  what_it_does: string;
  how_it_works: string;
  pages_and_modules: ModuleSummary[];
  tech_highlights: TechHighlight[];
  language_breakdown?: LanguageRole[];
  key_capabilities: string[];
  pitch_sections: PitchSections;
  full_pitch: string;
}

export interface ChangeGuardItem {
  feature_id: string;
  ui_label: string;
  file_path: string;
  line_number: number;
  status: 'regressed' | 'fixed' | 'new' | 'removed' | 'unchanged';
  before_test_result?: string | null;
  after_test_result?: string | null;
  likely_causes: string[];
  cause_label: string;
  evidence_label: string;
}

export interface ChangeGuardResponse {
  has_baseline: boolean;
  message?: string;
  before_scan_id?: number;
  after_scan_id: number;
  before_commit_sha?: string | null;
  after_commit_sha?: string | null;
  changed_files?: string[];
  summary?: {
    regressed: number;
    fixed: number;
    new: number;
    removed: number;
    unchanged: number;
  };
  items?: ChangeGuardItem[];
}

export interface TestCredentialsSetting {
  opt_in: boolean;
  repo_url: string | null;
  has_credentials: boolean;
}

export interface ProofSnapshot {
  project_name: string;
  repo_url: string;
  tested_on: string;
  commit_sha: string;
  features_tested: { name: string; status: string }[];
  not_tested: string[];
  viva: {
    score_correct: number;
    score_total: number;
    label: string;
  };
}

export interface ProofCardResponse {
  exists: boolean;
  proof_id?: string;
  proof_url?: string;
  is_public?: boolean;
  out_of_date?: boolean;
  snapshot?: ProofSnapshot;
}

export interface ScanResponse {
  scan_id: number;
  project_id: number;
  status: string;
  repo_url: string;
  live_url: string | null;
  commit_sha?: string | null;
  languages: string[];
  frameworks: string[];
  is_supported: boolean;
  unsupported_reason?: string | null;
  has_sql_migrations: boolean;
  pulse_verified: number;
  pulse_traced: number;
  pulse_viva: number;
  features_count?: number;
  evidence: EvidenceItem[];
  features: TracedFeature[];
  unresolved_guesses: TracedFeature[];
  project_brief?: ProjectBrief | null;
  graph_nodes?: GraphNode[];
  graph_edges?: GraphEdge[];
  findings?: FindingItem[];
  viva_questions?: (VivaQuestion & { correct_answer?: string; expected_fact?: string })[];
  error_message?: string | null;
}

export interface GraphNode {
  node_key: string;
  node_type: string;
  label: string;
  file_path: string | null;
  line_number: number | null;
  evidence_label: EvidenceLabel;
}

export interface GraphEdge {
  source_key: string;
  target_key: string;
  edge_type: string;
}

export interface ScanGraphResponse {
  scan_id: number;
  pulse_traced: number;
  nodes: GraphNode[];
  edges: GraphEdge[];
  features: TracedFeature[];
  unresolved_guesses: TracedFeature[];
}

export interface TestRunItem {
  feature_id?: string;
  flow_name: string;
  result: string;
  evidence_label?: string;
  screenshot_path?: string | null;
  error_message?: string | null;
  visible_change?: boolean;
  console_errors?: string[];
}

export interface LiveTestResponse {
  scan_id: number;
  live_url?: string;
  pulse_verified: number;
  test_runs: TestRunItem[];
}

export interface VivaQuestion {
  question_id: string;
  feature_id: string;
  feature_label: string;
  question_type: 'mcq' | 'free_text';
  prompt: string;
  options: string[];
  evidence_ref: string;
  hint: string;
}

export interface PerFeatureScore {
  feature_id: string;
  feature_label: string;
  correct: number;
  asked: number;
  understanding_score: number;
}

export interface GradedVivaAnswer {
  question_id: string;
  feature_id: string;
  feature_label: string;
  question_type: string;
  user_answer: string;
  is_correct: boolean;
  grading_label: string;
  feedback: string;
  correct_answer: string;
  evidence_ref: string;
}

export interface VivaSubmitResponse {
  session_id: number;
  scan_id: number;
  pulse_viva: number;
  score_correct: number;
  score_total: number;
  per_feature_scores: PerFeatureScore[];
  graded_answers: GradedVivaAnswer[];
}

export interface FindingItem {
  id: number;
  finding_type: string;
  severity: string;
  file_path: string | null;
  line_number: number | null;
  evidence_label: string;
  masked_preview: string | null;
  fix_prompt: string;
  description: string;
}

export interface RescanComparison {
  before_scan_id: number;
  after_scan_id: number;
  pulse_diff: {
    pulse_verified: { before: number; after: number; delta: number };
    pulse_traced: { before: number; after: number; delta: number };
    pulse_viva: { before: number; after: number; delta: number };
  };
  resolved_findings: FindingItem[];
  new_findings: FindingItem[];
  remaining_findings: FindingItem[];
}
