export type UserRole = 'admin' | 'viewer';
export type UserStatus = 'active' | 'suspended';
export type Language = 'en' | 'bn';
export type ThemeMode = 'light' | 'dark';
export type CurrencyView = 'dual' | 'bdt' | 'usd';

export type CampaignStatus = 'active' | 'paused' | 'completed' | 'draft';
export type CampaignType = 'new' | 'old' | 'other';
export type BillStatus = 'done' | 'pending';
export type BoostUpdateStatus =
  | 'active'
  | 'recently_completed'
  | 'completed'
  | 'inactive'
  | 'error';

export type CampaignChannel =
  | 'Meta Ads'
  | 'Google Ads'
  | 'Community Outreach'
  | 'Print & Media'
  | 'Health Camp'
  | 'YouTube & Video';

export interface Campaign {
  id: string;
  code: string;
  name: string;
  nameBn: string;
  mobileNo: string;
  email?: string;
  teamLeader: string;
  boostNo: string;
  boostFrom?: string;
  boostRequestDate?: string;
  joiningDate?: string;
  gender?: 'Male' | 'Female' | 'Other' | '';
  campaignType: CampaignType;
  adType?: string;
  resultsRaw?: string;
  billStatus: BillStatus;
  boostDone?: boolean;
  boostDoneDate?: string | null;
  websiteDone?: boolean;
  googleFormDone?: boolean;
  boostStatus: BoostUpdateStatus;
  channel: CampaignChannel;
  status: CampaignStatus;
  region: string;
  owner: string;
  startDate: string;
  endDate: string;
  hasNoEndDate: boolean;
  boostDateExtendedDays: number;
  dollarExtendedUsd: number;
  budgetCapUsd: number;
  budgetUsd: number;
  spendUsd: number;
  reach: number;
  impressions?: number;
  leads: number;
  smsLeads: number;
  conversions: number;
  problem: string;
  solution: string;
  facebookPageLink: string;
  boostPostLink: string;
  adCreativeId: string;
  notes: string;
  createdAt?: string;
  updatedAt: string;
}

export type PaymentStatus = 'paid' | 'partial' | 'pending';
export type PaymentMethod =
  | 'Bank Transfer'
  | 'bKash'
  | 'Nagad'
  | 'Wire Transfer'
  | 'Card'
  | 'Cash';

export interface Payment {
  id: string;
  invoiceNo: string;
  campaignId: string;
  campaignName: string;
  mobileNo: string;
  boostNo: string;
  description: string;
  amountUsd: number;
  paidUsd: number;
  exchangeRate: number;
  status: PaymentStatus;
  method: PaymentMethod;
  dueDate: string;
  paidDate: string | null;
  reference: string;
  notes: string;
  receiptUrl?: string;
  updatedAt: string;
}

export type AppointmentStatus = 'upcoming' | 'completed' | 'cancelled';
export type AppointmentType =
  | 'Consultation'
  | 'Strategy Review'
  | 'Clinic Outreach'
  | 'Financial Audit';

export interface Appointment {
  id: string;
  title: string;
  titleBn: string;
  type: AppointmentType;
  participant: string;
  branch: string;
  date: string;
  time: string;
  durationMins: number;
  status: AppointmentStatus;
  notes: string;
  updatedAt: string;
}

export interface CalculatorLogItem {
  id: string;
  campaignName: string;
  adDays: number;
  startDate: string;
  baseTaka: number;
  dollarOverride: number | null;
  rate: number;
  dollarCutUsd: number;
  updatedAt: string;
}

export interface FinancialSettings {
  organizationName: string;
  organizationNameBn: string;
  mainDollarRate: number;
  vatRatePercent: number;
  taxRatePercent: number;
  useCalculatedRate: boolean;
  usdToBdtRate: number;
  defaultBudgetCapUsd: number;
  baseTakaInput: number;
  fiscalYear: string;
  defaultPaymentDueDays: number;
  monthlyTargetUsd: number;
  taxId: string;
  headOffice: string;
  currencyRates?: Record<string, number>;
  updatedAt: string;
}

export interface TeamLeader {
  id: string;
  name: string;
  nameBn: string;
  phone: string;
  email: string;
  facebookId?: string;
  designation: string;
  department: string;
  region: string;
  avatarUrl?: string;
  notes: string;
  status: 'active' | 'inactive';
  createdAt: string;
  updatedAt: string;
}

export interface ManagedUser {
  id: string;
  name: string;
  email: string;
  phone?: string;
  facebookId?: string;
  authProvider?: 'local' | 'google' | 'facebook';
  providerId?: string;
  role: UserRole;
  status: UserStatus;
  department: string;
  avatarUrl?: string;
  createdAt: string;
  lastLoginAt: string | null;
}

export interface AuditLog {
  id: string;
  timestamp: string;
  actorEmail: string;
  actorName: string;
  actorRole: UserRole;
  module:
    | 'campaigns'
    | 'payments'
    | 'appointments'
    | 'calculator'
    | 'users'
    | 'settings'
    | 'auth'
    | 'reports'
    | 'team_leaders'
    | 'import';
  action: 'create' | 'update' | 'delete' | 'login' | 'logout' | 'setup' | 'export' | 'status';
  entityId: string;
  summary: string;
}

export interface NotificationItem {
  id: string;
  title: string;
  titleBn: string;
  body: string;
  bodyBn: string;
  severity: 'info' | 'warning' | 'danger' | 'success';
  timestamp: string;
  read: boolean;
  targetTab: NavSection;
}

export type NavSection =
  | 'home'
  | 'campaigns'
  | 'payments'
  | 'appointments'
  | 'boost_status'
  | 'bill_status'
  | 'bill_done_summary'
  | 'whole_app_sync'
  | 'add_member'
  | 'sms_leads'
  | 'contact_info'
  | 'problem_log'
  | 'team_leaders'
  | 'smart_import'
  | 'calculator'
  | 'reports'
  | 'profile'
  | 'admin';

export type AdminTab =
  | 'overview'
  | 'users'
  | 'settings'
  | 'audit'
  | 'reports';

export interface AuthSession {
  user: ManagedUser | null;
  token: string | null;
  needsAdminSetup: boolean;
  envPasscodeConfigured: boolean;
}

export interface MonthlyMetric {
  month: string;
  monthBn: string;
  spendUsd: number;
  receivedUsd: number;
  pendingUsd: number;
  leads: number;
}

export interface BootstrapPayload {
  campaigns: Campaign[];
  payments: Payment[];
  appointments: Appointment[];
  teamLeaders: TeamLeader[];
  calculatorLogs: CalculatorLogItem[];
  settings: FinancialSettings;
  monthlyMetrics: MonthlyMetric[];
  recentActivities: AuditLog[];
  notifications: NotificationItem[];
  needsAdminSetup: boolean;
  envPasscodeConfigured: boolean;
}

export type ImportModule = 'campaigns' | 'payments' | 'team_leaders' | 'appointments';

export interface ImportAnalyzeResult {
  detectedModule: ImportModule;
  sourceKind: 'excel' | 'csv' | 'image' | 'pdf' | 'google_sheet' | 'google_doc' | 'link' | 'text' | 'json';
  sourceLabel: string;
  confidence: 'high' | 'medium' | 'low';
  rows: Record<string, string | number | boolean>[];
  warnings: string[];
  securityChecks: string[];
}

export interface WholeAppAnalyzeDiff {
  campaigns: { total: number; newCount: number; updateCount: number };
  payments: { total: number; newCount: number; updateCount: number };
  teamLeaders: { total: number; newCount: number; updateCount: number };
  appointments: { total: number; newCount: number; updateCount: number };
  hasSettings: boolean;
}

export interface WholeAppAnalyzeResult {
  sourceKind: 'excel' | 'csv' | 'image' | 'pdf' | 'google_sheet' | 'google_doc' | 'link' | 'text' | 'json';
  sourceLabel: string;
  confidence: 'high' | 'medium' | 'low';
  detectedModules: ImportModule[];
  campaigns: Record<string, string | number | boolean>[];
  payments: Record<string, string | number | boolean>[];
  teamLeaders: Record<string, string | number | boolean>[];
  appointments: Record<string, string | number | boolean>[];
  settingsPatch?: Partial<FinancialSettings>;
  diff: WholeAppAnalyzeDiff;
  warnings: string[];
  securityChecks: string[];
}

export interface ShareSnapshotPayload {
  token: string;
  createdAt: string;
  expiresAt: string;
  createdByName: string;
  settings: FinancialSettings;
  campaigns: Campaign[];
  payments: Payment[];
  teamLeaders: TeamLeader[];
  appointments: Appointment[];
}

export interface OAuthProvidersStatus {
  google: boolean;
  facebook: boolean;
}

export type LiveLinkSourceType = 'meta_sheet' | 'google_sheet' | 'google_drive' | 'csv_json_url';

export interface LiveLinkSource {
  id: string;
  name: string;
  sourceType: LiveLinkSourceType;
  url: string;
  updateMode: 'merge' | 'replace';
  autoSyncEnabled: boolean;
  intervalMinutes: 5 | 15 | 30 | 60;
  lastSyncAt: string | null;
  lastSyncStatus: 'idle' | 'ok' | 'error';
  lastSyncSummary: string;
  lastSyncError: string;
  createdAt: string;
  createdByName: string;
}

