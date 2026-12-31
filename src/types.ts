export interface WireFilterOption {
  key: string;
  label: string;
}

export interface WireFinancialDelta {
  period_basis: 'annual_fy' | 'quarterly_standalone';
  basis_label: 'FY' | 'Standalone Q';
  post_window: 'post' | 'during';
  pre_revenue: number | null;
  post_revenue: number | null;
  revenue_delta_pct: number | null;
  pre_operating_income: number | null;
  post_operating_income: number | null;
  pre_fcf: number | null;
  post_fcf: number | null;
}

export interface WireFinancialWindow {
  period_label: string;
  revenue: number | null;
  operating_income: number | null;
  operating_margin_pct: number | null;
  fcf: number | null;
  cash: number | null;
  debt: number | null;
}

export interface WireFinancialTable {
  period_basis: 'annual_fy' | 'quarterly_standalone';
  basis_label: 'FY' | 'Standalone Q';
  revenue_delta_pct: number | null;
  pre: WireFinancialWindow | null;
  during: WireFinancialWindow | null;
  post: WireFinancialWindow | null;
}

export interface WirePrecedentMilestone {
  date: string;
  form: string;
  eight_k_items: string[];
  action: string;
  motivation: string | null;
  expected_outcome: string | null;
  sec_url: string | null;
}

export type WireSchemaVersion = 'wire_v1' | 'wire_v2';

export type WireCohortScope = 'full_cohort' | 'matched_sample' | 'retrieved_sample' | string;

export type TensionSlotKey = 'bind' | 'lever' | 'tradeoff' | 'trajectory';

export interface WireTensionCardFields {
  wire_schema_version?: WireSchemaVersion | string;
  tension_bind?: string | null;
  tension_lever?: string | null;
  tension_tradeoff?: string | null;
  tension_trajectory?: string | null;
  has_tension_bind?: boolean;
  has_tension_tradeoff?: boolean;
  cohort_scope?: WireCohortScope;
}

export interface WirePrecedent extends WireTensionCardFields {
  case_id?: number;
  /** @deprecated Transitional fallback for pre-migration feeds; backend now emits `case_id`. */
  arc_id?: number;
  company: string;
  ticker: string | null;
  issuer_status: string;
  sic_industry: string | null;
  domain: 'Outside-Industry' | 'Direct Peer' | 'Other';
  years: string | null;
  summary?: string | null;
  match_basis?: string[];
  situation_count?: number;
  episode_state: string;
  trajectory_and_milestones: string;
  financial_delta: WireFinancialDelta | null;
  financial_table?: WireFinancialTable | null;
  timeline?: WirePrecedentMilestone[];
  edgar_url: string | null;
}

export interface WireCohortSummary {
  cohort_scope: WireCohortScope;
  cohort_scope_label?: 'FULL COHORT' | 'MATCHED SAMPLE' | string;
  matched_cases: number;
  sampled_cases?: number;
  domain_counts: {
    outside_industry: number;
    direct_peer: number;
    unknown: number;
  };
  episode_state_counts: Record<string, number>;
}

export interface WireArchiveBucket {
  basis_label: string;
  total_arcs: number;
  issuer_status_counts: Record<string, number>;
}

export interface WireFeedItem extends WireTensionCardFields {
  id: string;
  filing_date: string;
  ticker: string | null;
  company: string;
  form: string;
  eight_k_items: string[];
  situation_kind: string;
  type_label: string;
  strategic_intent: string | null;
  action: string;
  motivation: string | null;
  expected_outcome: string | null;
  sec_url: string | null;
  accession_number: string | null;
  pulse: string;
  cohort: WireCohortSummary;
  archive_bucket?: WireArchiveBucket | null;
  precedents: WirePrecedent[];
}

export interface WireFeedPayload {
  schema_version: string;
  feed_scope: string;
  window_days: number;
  generated_at: string;
  cache_ttl_seconds: number;
  item_count: number;
  stale: boolean;
  filters: WireFilterOption[];
  items: WireFeedItem[];
}

export interface WireMePayload {
  user: {
    id: string;
    email: string | null;
    tier: string;
    status: string | null;
  };
  session: {
    token_prefix: string;
    scope: string;
    policy_id: string;
    expires_at: string;
  };
  policy: {
    policy_id: string;
    daily_limit: number;
    user_rpm: number;
    ip_rpm: number;
    separate_from_mcp_cap: boolean;
  };
  usage: {
    day_utc: string;
    used: number;
    limit: number;
    remaining: number;
    resets_at: string;
    separate_from_mcp_cap: boolean;
  };
}

export interface StoredCredentials {
  access_token: string;
  token_type: 'bearer';
  scope: string;
  policy_id: string;
  expires_at: string;
  api_base_url: string;
  user_email: string | null;
  user_tier: string;
}

export interface WireExchangeResponse {
  access_token: string;
  token_type: 'bearer';
  scope: string;
  policy_id: string;
  expires_at: string;
  user: {
    id: string;
    email: string | null;
    tier: string;
  };
}
