import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type {
  Appointment,
  AuditLog,
  BillStatus,
  BoostUpdateStatus,
  CalculatorLogItem,
  Campaign,
  CampaignType,
  FinancialSettings,
  LiveLinkSource,
  ManagedUser,
  MonthlyMetric,
  NotificationItem,
  Payment,
  ShareSnapshotPayload,
  TeamLeader,
} from '../src/types/gsh.ts';
import { DEFAULT_CURRENCY_RATES } from '../src/lib/currencies.ts';

export interface StoredUser extends ManagedUser {
  passwordHash: string;
  passwordSalt: string;
}

export interface StoredSession {
  id: string;
  tokenHash: string;
  userId: string;
  email: string;
  role: 'admin' | 'viewer';
  rememberMe: boolean;
  createdAt: string;
  expiresAt: number;
}

export interface GshDatabase {
  users: StoredUser[];
  sessions: StoredSession[];
  envAdminProfile?: { name?: string; avatarUrl?: string };
  campaigns: Campaign[];
  payments: Payment[];
  appointments: Appointment[];
  teamLeaders: TeamLeader[];
  calculatorLogs: CalculatorLogItem[];
  settings: FinancialSettings;
  monthlyMetrics: MonthlyMetric[];
  auditLogs: AuditLog[];
  notifications: NotificationItem[];
  shareSnapshots?: ShareSnapshotPayload[];
  liveLinks?: LiveLinkSource[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = path.resolve(DATA_DIR, 'gsh-db.json');
const BACKUPS_DIR = path.resolve(DATA_DIR, 'backups');

export function hashPassword(password: string, existingSalt?: string): { hash: string; salt: string } {
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash, salt };
}

export function verifyPassword(password: string, salt: string, storedHash: string): boolean {
  if (!password || !salt || !storedHash) return false;
  const computed = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(storedHash, 'hex');
  if (computed.length !== expected.length) return false;
  return crypto.timingSafeEqual(computed, expected);
}

export function sanitizeUser(user: StoredUser): ManagedUser {
  const { passwordHash: _h, passwordSalt: _s, ...publicUser } = user;
  return publicUser;
}

interface RawSeedCampaign {
  sl: number;
  name: string;
  nameBn: string;
  mobileNo: string;
  boostNo: string;
  campaignType: CampaignType;
  spendUsd: number;
  billStatus: BillStatus;
  startDate: string;
  endDate: string;
  hasNoEndDate: boolean;
  boostStatus: BoostUpdateStatus;
  resultsRaw: string;
  smsLeads: number;
  reach: number;
  impressions: number;
  adType: string;
  teamLeader: string;
  boostFrom: string;
  email?: string;
  facebookPageLink?: string;
  boostPostLink?: string;
  notes?: string;
  problem?: string;
  solution?: string;
}

// Exact 31 campaigns transcribed from attached spreadsheets (image_8eea949a.png + cross-checked with image_5ac7a75e.png, image_14ce1bbf.png, image_15b329e6.png)
// Verified totals: 31 campaigns, $437.12 total spend, 12 Bill Done = $176.89, 19 Bill Pending = $260.23, 21 New / 9 Old / 1 Other
const SEED_RAW_CAMPAIGNS: RawSeedCampaign[] = [
  {
    sl: 1,
    name: 'Md. Saif Ali',
    nameBn: 'মো. সাইফ আলী',
    mobileNo: '01884787313',
    boostNo: '1st Boost',
    campaignType: 'old',
    spendUsd: 21.24,
    billStatus: 'pending',
    startDate: '2026-12-15',
    endDate: '2026-12-22',
    hasNoEndDate: false,
    boostStatus: 'recently_completed',
    resultsRaw: '31',
    smsLeads: 31,
    reach: 20624,
    impressions: 24351,
    adType: 'SMS / Messages',
    teamLeader: 'Mithun Chowdhury (MD SIR)',
    boostFrom: 'MD SIR Boost',
    email: 'mdsaifali20072000@gmail.com',
    facebookPageLink: 'https://fb.com/mdsaifali',
    boostPostLink: 'https://fb.com/post/101',
    notes: '',
  },
  {
    sl: 2,
    name: 'Fatima Akter Mahi',
    nameBn: 'ফাতিমা আক্তার মাহি',
    mobileNo: '01999-580094',
    boostNo: '1st Boost',
    campaignType: 'new',
    spendUsd: 20.56,
    billStatus: 'done',
    startDate: '2026-12-15',
    endDate: '2026-12-22',
    hasNoEndDate: false,
    boostStatus: 'recently_completed',
    resultsRaw: '30',
    smsLeads: 30,
    reach: 17871,
    impressions: 21276,
    adType: 'SMS / Messages',
    teamLeader: 'Mithun Chowdhury (MD SIR)',
    boostFrom: 'Gonoshastho Homeo',
  },
  {
    sl: 3,
    name: 'Nayemur Rahman',
    nameBn: 'নায়েমুর রহমান',
    mobileNo: '01999-396966',
    boostNo: '4th Boost',
    campaignType: 'new',
    spendUsd: 21.27,
    billStatus: 'done',
    startDate: '2026-12-15',
    endDate: '2026-12-22',
    hasNoEndDate: false,
    boostStatus: 'recently_completed',
    resultsRaw: '29',
    smsLeads: 29,
    reach: 9134,
    impressions: 12452,
    adType: 'SMS / Messages',
    teamLeader: 'Najmul Huda Nayem',
    boostFrom: 'Gonoshastho Homeo',
  },
  {
    sl: 4,
    name: 'Syeda Habiba',
    nameBn: 'সৈয়দা হাবিবা',
    mobileNo: '01747-598219',
    boostNo: '1st Boost',
    campaignType: 'old',
    spendUsd: 26.07,
    billStatus: 'pending',
    startDate: '2026-12-16',
    endDate: '2026-12-23',
    hasNoEndDate: true,
    boostStatus: 'inactive',
    resultsRaw: '23',
    smsLeads: 23,
    reach: 15028,
    impressions: 18397,
    adType: 'SMS / Messages',
    teamLeader: 'Sume Preyoshi',
    boostFrom: 'Gonoshastho Homeo',
  },
  {
    sl: 5,
    name: 'Taposh Ray',
    nameBn: 'তাপস রায়',
    mobileNo: '01581991220',
    boostNo: '1st Boost',
    campaignType: 'old',
    spendUsd: 15.78,
    billStatus: 'pending',
    startDate: '2026-12-17',
    endDate: '2026-12-27',
    hasNoEndDate: false,
    boostStatus: 'active',
    resultsRaw: '23',
    smsLeads: 23,
    reach: 10430,
    impressions: 12731,
    adType: 'SMS / Messages',
    teamLeader: 'Ariful Islam',
    boostFrom: 'Gonoshastho Homeo',
  },
  {
    sl: 6,
    name: 'Siam Hossain',
    nameBn: 'সিয়াম হোসেন',
    mobileNo: '01713-430692',
    boostNo: '3rd Boost',
    campaignType: 'new',
    spendUsd: 20.9,
    billStatus: 'pending',
    startDate: '2026-12-15',
    endDate: '2026-12-22',
    hasNoEndDate: false,
    boostStatus: 'recently_completed',
    resultsRaw: '22',
    smsLeads: 22,
    reach: 12433,
    impressions: 16925,
    adType: 'SMS / Messages',
    teamLeader: 'Md. Saif Ali',
    boostFrom: 'Gonoshastho Homeo',
  },
  {
    sl: 7,
    name: 'Riaz Hossain',
    nameBn: 'রিয়াজ হোসেন',
    mobileNo: '01725319187',
    boostNo: '3rd Boost',
    campaignType: 'new',
    spendUsd: 21.24,
    billStatus: 'pending',
    startDate: '2026-12-17',
    endDate: '2026-12-24',
    hasNoEndDate: false,
    boostStatus: 'recently_completed',
    resultsRaw: '21',
    smsLeads: 21,
    reach: 16923,
    impressions: 19764,
    adType: 'SMS / Messages',
    teamLeader: 'Alamgir',
    boostFrom: 'Gonoshastho Homeo',
  },
  {
    sl: 8,
    name: 'Sume Preyoshi',
    nameBn: 'সুমি প্রেয়সী',
    mobileNo: '01905700331',
    boostNo: '1st Boost',
    campaignType: 'old',
    spendUsd: 21.29,
    billStatus: 'pending',
    startDate: '2026-12-15',
    endDate: '2026-12-22',
    hasNoEndDate: false,
    boostStatus: 'recently_completed',
    resultsRaw: '21',
    smsLeads: 21,
    reach: 10775,
    impressions: 12783,
    adType: 'SMS / Messages',
    teamLeader: 'Sume Preyoshi',
    boostFrom: 'MD SIR Boost',
  },
  {
    sl: 9,
    name: 'Manzirul Shorder Joy',
    nameBn: 'মঞ্জিরুল শর্দার জয়',
    mobileNo: '',
    boostNo: '4th Boost',
    campaignType: 'new',
    spendUsd: 17.49,
    billStatus: 'done',
    startDate: '2026-12-17',
    endDate: '2026-12-24',
    hasNoEndDate: false,
    boostStatus: 'error',
    resultsRaw: '20',
    smsLeads: 20,
    reach: 9059,
    impressions: 11180,
    adType: 'SMS / Messages',
    teamLeader: 'Prosenjit',
    boostFrom: 'Gonoshastho Homeo',
  },
  {
    sl: 10,
    name: 'Ataye Rabbi',
    nameBn: 'আতায়ে রাব্বি',
    mobileNo: '01355327790',
    boostNo: '1st Boost',
    campaignType: 'old',
    spendUsd: 21.16,
    billStatus: 'pending',
    startDate: '2026-12-15',
    endDate: '2026-12-22',
    hasNoEndDate: false,
    boostStatus: 'recently_completed',
    resultsRaw: '19',
    smsLeads: 19,
    reach: 13911,
    impressions: 17614,
    adType: 'SMS / Messages',
    teamLeader: 'Mithun Chowdhury (MD SIR)',
    boostFrom: 'Gonoshastho Homeo',
  },
  {
    sl: 11,
    name: 'Sayem Pathan',
    nameBn: 'সায়েম পাঠান',
    mobileNo: '01601-337055',
    boostNo: '1st Boost',
    campaignType: 'old',
    spendUsd: 16.32,
    billStatus: 'pending',
    startDate: '2026-12-19',
    endDate: '2026-12-26',
    hasNoEndDate: false,
    boostStatus: 'active',
    resultsRaw: '18',
    smsLeads: 18,
    reach: 8532,
    impressions: 12429,
    adType: 'SMS / Messages',
    teamLeader: 'Sume Preyoshi',
    boostFrom: 'Gonoshastho Homeo',
  },
  {
    sl: 12,
    name: 'Rafiqul Islam Jewel',
    nameBn: 'রফিকুল ইসলাম জুয়েল',
    mobileNo: '01950253358',
    boostNo: '1st Boost',
    campaignType: 'new',
    spendUsd: 20.98,
    billStatus: 'done',
    startDate: '2026-12-15',
    endDate: '2026-12-22',
    hasNoEndDate: false,
    boostStatus: 'recently_completed',
    resultsRaw: '18',
    smsLeads: 18,
    reach: 11371,
    impressions: 15241,
    adType: 'SMS / Messages',
    teamLeader: 'Ariful Islam',
    boostFrom: 'Gonoshastho Homeo',
  },
  {
    sl: 13,
    name: 'Apu Howlader',
    nameBn: 'অপু হাওলাদার',
    mobileNo: '01410769491',
    boostNo: '4th Boost',
    campaignType: 'new',
    spendUsd: 17.87,
    billStatus: 'done',
    startDate: '2026-12-16',
    endDate: '2026-12-22',
    hasNoEndDate: false,
    boostStatus: 'recently_completed',
    resultsRaw: '16',
    smsLeads: 16,
    reach: 13004,
    impressions: 15084,
    adType: 'SMS / Messages',
    teamLeader: 'Md. Saif Ali',
    boostFrom: 'Gonoshastho Homeo',
  },
  {
    sl: 14,
    name: 'Labib Ahmmed',
    nameBn: 'লাবিব আহমেদ',
    mobileNo: '01980690321',
    boostNo: '1st Boost',
    campaignType: 'new',
    spendUsd: 13.63,
    billStatus: 'done',
    startDate: '2026-12-20',
    endDate: '2026-12-24',
    hasNoEndDate: false,
    boostStatus: 'active',
    resultsRaw: '16',
    smsLeads: 16,
    reach: 10404,
    impressions: 13801,
    adType: 'SMS / Messages',
    teamLeader: 'Najmul Huda Nayem',
    boostFrom: 'Gonoshastho Homeo',
  },
  {
    sl: 15,
    name: 'Srabony',
    nameBn: 'শ্রাবণী',
    mobileNo: '01706033447',
    boostNo: '1st Boost',
    campaignType: 'new',
    spendUsd: 21.08,
    billStatus: 'pending',
    startDate: '2026-12-15',
    endDate: '2026-12-22',
    hasNoEndDate: false,
    boostStatus: 'recently_completed',
    resultsRaw: '13',
    smsLeads: 13,
    reach: 9086,
    impressions: 10377,
    adType: 'SMS / Messages',
    teamLeader: 'Alamgir',
    boostFrom: 'Gonoshastho Homeo',
  },
  {
    sl: 16,
    name: 'Tahmina Jahan',
    nameBn: 'তাহমিনা জাহান',
    mobileNo: '01334-376703',
    boostNo: '4th Boost',
    campaignType: 'new',
    spendUsd: 13.2,
    billStatus: 'pending',
    startDate: '2026-12-20',
    endDate: '2026-12-26',
    hasNoEndDate: false,
    boostStatus: 'active',
    resultsRaw: '12',
    smsLeads: 12,
    reach: 13811,
    impressions: 18179,
    adType: 'SMS / Messages',
    teamLeader: 'Md. Saif Ali',
    boostFrom: 'Gonoshastho Homeo',
    email: 'jahantahmina379@gmail.com',
    facebookPageLink: 'https://fb.com/tahmina',
    boostPostLink: 'https://fb.com/post/102',
  },
  {
    sl: 17,
    name: 'Dr. Md. Ashikur Rahman',
    nameBn: 'ডা. মো. আশিকুর রহমান',
    mobileNo: '01811-900378',
    boostNo: '1st Boost',
    campaignType: 'new',
    spendUsd: 21.2,
    billStatus: 'done',
    startDate: '2026-12-15',
    endDate: '2026-12-22',
    hasNoEndDate: false,
    boostStatus: 'recently_completed',
    resultsRaw: '12',
    smsLeads: 12,
    reach: 17642,
    impressions: 22042,
    adType: 'SMS / Messages',
    teamLeader: 'Mithun Chowdhury (MD SIR)',
    boostFrom: 'MD SIR Boost',
  },
  {
    sl: 18,
    name: 'Md Ariful Islam',
    nameBn: 'মো. আরিফুল ইসলাম',
    mobileNo: '01951254112',
    boostNo: '2nd Boost',
    campaignType: 'new',
    spendUsd: 3.52,
    billStatus: 'done',
    startDate: '2026-12-19',
    endDate: '2026-12-27',
    hasNoEndDate: false,
    boostStatus: 'error',
    resultsRaw: '7',
    smsLeads: 7,
    reach: 2276,
    impressions: 2695,
    adType: 'SMS / Messages',
    teamLeader: 'Ariful Islam',
    boostFrom: 'Personal Boost',
  },
  {
    sl: 19,
    name: 'Nasima Akter',
    nameBn: 'নাসিমা আক্তার',
    mobileNo: '01998-551271',
    boostNo: '3rd Boost',
    campaignType: 'new',
    spendUsd: 5.9,
    billStatus: 'done',
    startDate: '2026-12-20',
    endDate: '2026-12-22',
    hasNoEndDate: false,
    boostStatus: 'completed',
    resultsRaw: '6 Leads',
    smsLeads: 6,
    reach: 3329,
    impressions: 3912,
    adType: 'Leads Objective',
    teamLeader: 'Sume Preyoshi',
    boostFrom: 'Gonoshastho Homeo',
  },
  {
    sl: 20,
    name: 'Md. Ahad',
    nameBn: 'মো. আহাদ',
    mobileNo: '01963849963',
    boostNo: '2nd Boost',
    campaignType: 'new',
    spendUsd: 5.4,
    billStatus: 'done',
    startDate: '2026-12-21',
    endDate: '2026-12-30',
    hasNoEndDate: false,
    boostStatus: 'active',
    resultsRaw: '5',
    smsLeads: 5,
    reach: 6431,
    impressions: 7035,
    adType: 'SMS / Messages',
    teamLeader: 'Prosenjit',
    boostFrom: 'Gonoshastho Homeo',
  },
  {
    sl: 21,
    name: 'Md Anondo Sarker',
    nameBn: 'মো. আনন্দ সরকার',
    mobileNo: '01350460356',
    boostNo: '1st Boost',
    campaignType: 'old',
    spendUsd: 17.23,
    billStatus: 'pending',
    startDate: '2026-12-19',
    endDate: '2026-12-25',
    hasNoEndDate: false,
    boostStatus: 'active',
    resultsRaw: '30 Leads',
    smsLeads: 30,
    reach: 12229,
    impressions: 17034,
    adType: 'Leads Objective',
    teamLeader: 'Najmul Huda Nayem',
    boostFrom: 'Gonoshastho Homeo',
  },
  {
    sl: 22,
    name: 'Md Rabbul Mia',
    nameBn: 'মো. রাব্বুল মিয়া',
    mobileNo: '01904348837',
    boostNo: '2nd Boost',
    campaignType: 'new',
    spendUsd: 8.07,
    billStatus: 'done',
    startDate: '2026-12-20',
    endDate: '2026-12-22',
    hasNoEndDate: false,
    boostStatus: 'recently_completed',
    resultsRaw: '1,444 Link clicks',
    smsLeads: 0,
    reach: 17473,
    impressions: 22007,
    adType: 'Link Clicks',
    teamLeader: 'Alamgir',
    boostFrom: 'Gonoshastho Homeo',
  },
  {
    sl: 23,
    name: 'Najmul Huda Nayem',
    nameBn: 'নাজমুল হুদা নায়েম',
    mobileNo: '',
    boostNo: '1st Boost',
    campaignType: 'old',
    spendUsd: 8.84,
    billStatus: 'pending',
    startDate: '2026-12-20',
    endDate: '2026-12-23',
    hasNoEndDate: false,
    boostStatus: 'completed',
    resultsRaw: '- (Leads obj)',
    smsLeads: 0,
    reach: 3704,
    impressions: 10894,
    adType: 'Leads Objective',
    teamLeader: 'Najmul Huda Nayem',
    boostFrom: 'Personal Boost',
  },
  {
    sl: 24,
    name: 'Jakiya Akter',
    nameBn: 'জাকিয়া আক্তার',
    mobileNo: '',
    boostNo: '3rd Boost',
    campaignType: 'new',
    spendUsd: 6.48,
    billStatus: 'pending',
    startDate: '2026-12-20',
    endDate: '2026-12-22',
    hasNoEndDate: false,
    boostStatus: 'completed',
    resultsRaw: '(Leads obj)',
    smsLeads: 0,
    reach: 4059,
    impressions: 4690,
    adType: 'Leads Objective',
    teamLeader: 'Sume Preyoshi',
    boostFrom: 'Gonoshastho Homeo',
  },
  {
    sl: 25,
    name: 'Arifur Rahman',
    nameBn: 'আরিফুর রহমান',
    mobileNo: '',
    boostNo: '1st Boost',
    campaignType: 'new',
    spendUsd: 17.3,
    billStatus: 'pending',
    startDate: '2026-12-16',
    endDate: '2026-12-22',
    hasNoEndDate: false,
    boostStatus: 'recently_completed',
    resultsRaw: '(Leads obj)',
    smsLeads: 0,
    reach: 10852,
    impressions: 13760,
    adType: 'Leads Objective',
    teamLeader: 'Ariful Islam',
    boostFrom: 'Gonoshastho Homeo',
  },
  {
    sl: 26,
    name: 'Najmul Huda Nayem',
    nameBn: 'নাজমুল হুদা নায়েম',
    mobileNo: '',
    boostNo: '1st Boost',
    campaignType: 'old',
    spendUsd: 12.1,
    billStatus: 'pending',
    startDate: '2026-12-15',
    endDate: '2026-12-22',
    hasNoEndDate: false,
    boostStatus: 'inactive',
    resultsRaw: '(Leads obj)',
    smsLeads: 0,
    reach: 7224,
    impressions: 8811,
    adType: 'Leads Objective',
    teamLeader: 'Najmul Huda Nayem',
    boostFrom: 'Gonoshastho Homeo',
  },
  {
    sl: 27,
    name: 'Md. Sohan Farazi',
    nameBn: 'মো. সোহান ফরাজী',
    mobileNo: '',
    boostNo: '4th Boost',
    campaignType: 'other',
    spendUsd: 21.0,
    billStatus: 'done',
    startDate: '2026-12-24',
    endDate: '2026-12-31',
    hasNoEndDate: false,
    boostStatus: 'active',
    resultsRaw: '0',
    smsLeads: 0,
    reach: 1880,
    impressions: 2076,
    adType: 'SMS / Messages',
    teamLeader: 'Mithun Chowdhury (MD SIR)',
    boostFrom: 'MD SIR Boost',
    notes: '(Dr. Shahnaz)',
  },
  {
    sl: 28,
    name: 'Rafiqul Islam Jewel',
    nameBn: 'রফিকুল ইসলাম জুয়েল',
    mobileNo: '',
    boostNo: '2nd Boost',
    campaignType: 'new',
    spendUsd: 0.0,
    billStatus: 'pending',
    startDate: '2026-12-24',
    endDate: '2026-12-31',
    hasNoEndDate: false,
    boostStatus: 'active',
    resultsRaw: '0',
    smsLeads: 0,
    reach: 50,
    impressions: 52,
    adType: 'SMS / Messages',
    teamLeader: 'Ariful Islam',
    boostFrom: 'Gonoshastho Homeo',
  },
  {
    sl: 29,
    name: 'Jakiya Akter',
    nameBn: 'জাকিয়া আক্তার',
    mobileNo: '',
    boostNo: '3rd+4th Boost',
    campaignType: 'new',
    spendUsd: 0.0,
    billStatus: 'pending',
    startDate: '2026-12-24',
    endDate: '2026-12-26',
    hasNoEndDate: false,
    boostStatus: 'active',
    resultsRaw: '0',
    smsLeads: 0,
    reach: 43,
    impressions: 47,
    adType: 'SMS / Messages',
    teamLeader: 'Sume Preyoshi',
    boostFrom: 'Gonoshastho Homeo',
  },
  {
    sl: 30,
    name: 'Nasima Akter',
    nameBn: 'নাসিমা আক্তার',
    mobileNo: '',
    boostNo: '4TH Boost',
    campaignType: 'new',
    spendUsd: 0.0,
    billStatus: 'pending',
    startDate: '2026-12-24',
    endDate: '2026-12-31',
    hasNoEndDate: false,
    boostStatus: 'active',
    resultsRaw: '0',
    smsLeads: 0,
    reach: 6,
    impressions: 6,
    adType: 'SMS / Messages',
    teamLeader: 'Sume Preyoshi',
    boostFrom: 'Gonoshastho Homeo',
  },
  {
    sl: 31,
    name: 'Tarek Hossain',
    nameBn: 'তারেক হোসেন',
    mobileNo: '',
    boostNo: '2nd Boost',
    campaignType: 'new',
    spendUsd: 0.0,
    billStatus: 'pending',
    startDate: '2026-12-24',
    endDate: '2026-12-31',
    hasNoEndDate: false,
    boostStatus: 'inactive',
    resultsRaw: '0',
    smsLeads: 0,
    reach: 0,
    impressions: 0,
    adType: 'No Ads',
    teamLeader: 'Prosenjit',
    boostFrom: 'Gonoshastho Homeo',
  },
];

export function buildSeedDatabase(): GshDatabase {
  const now = new Date().toISOString();
  const fx = 145;
  const budgetCap = 21.0;

  const campaigns: Campaign[] = SEED_RAW_CAMPAIGNS.map((r) => {
    const id = `cmp-${String(r.sl).padStart(3, '0')}`;
    const code = `GSH-${String(r.sl).padStart(3, '0')}`;
    const dollarExtendedUsd = r.spendUsd > budgetCap ? Number((r.spendUsd - budgetCap).toFixed(2)) : 0;
    const status =
      r.boostStatus === 'active'
        ? 'active'
        : r.boostStatus === 'completed' || r.boostStatus === 'recently_completed'
        ? 'completed'
        : 'paused';
    return {
      id,
      code,
      name: r.name,
      nameBn: r.nameBn,
      mobileNo: r.mobileNo,
      email: r.email ?? '',
      teamLeader: r.teamLeader,
      boostNo: r.boostNo,
      boostFrom: r.boostFrom,
      boostRequestDate: r.startDate,
      joiningDate: '',
      gender: '',
      campaignType: r.campaignType,
      adType: r.adType,
      resultsRaw: r.resultsRaw,
      billStatus: r.billStatus,
      boostDone: false,
      boostDoneDate: null,
      websiteDone: false,
      googleFormDone: false,
      boostStatus: r.boostStatus,
      channel: 'Meta Ads',
      status,
      region: 'Dhaka Division',
      owner: r.teamLeader,
      startDate: r.startDate,
      endDate: r.endDate,
      hasNoEndDate: r.hasNoEndDate,
      boostDateExtendedDays: 0,
      dollarExtendedUsd,
      budgetCapUsd: budgetCap,
      budgetUsd: r.spendUsd > budgetCap ? r.spendUsd : budgetCap,
      spendUsd: r.spendUsd,
      reach: r.reach,
      impressions: r.impressions,
      leads: r.smsLeads,
      smsLeads: r.smsLeads,
      conversions: 0,
      problem: r.problem ?? '',
      solution: r.solution ?? '',
      facebookPageLink: r.facebookPageLink ?? '',
      boostPostLink: r.boostPostLink ?? '',
      adCreativeId: '',
      notes: r.notes ?? '',
      createdAt: `${r.startDate}T${String(Math.min(23, 8 + (r.sl % 12))).padStart(2, '0')}:${String(
        (r.sl * 7) % 60
      ).padStart(2, '0')}:00.000Z`,
      updatedAt: now,
    };
  });

  const payments: Payment[] = campaigns.map((c, idx) => {
    const sl = String(idx + 1).padStart(3, '0');
    const isDone = c.billStatus === 'done';
    return {
      id: `pay-${sl}`,
      invoiceNo: `BST-2026-${sl}`,
      campaignId: c.id,
      campaignName: c.name,
      mobileNo: c.mobileNo,
      boostNo: c.boostNo,
      description: `${c.boostNo} Bill — ${c.name}`,
      amountUsd: c.spendUsd,
      paidUsd: isDone ? c.spendUsd : 0,
      exchangeRate: fx,
      status: isDone ? 'paid' : 'pending',
      method: 'bKash',
      dueDate: c.endDate,
      paidDate: isDone ? c.endDate : null,
      reference: isDone ? `PAID-${sl}` : `PENDING-${sl}`,
      notes: c.notes || '',
      receiptUrl: '',
      updatedAt: now,
    };
  });

  const teamLeaders: TeamLeader[] = [
    {
      id: 'tl-001',
      name: 'Mithun Chowdhury (MD SIR)',
      nameBn: 'মিথুন চৌধুরী (এমডি স্যার)',
      phone: '',
      email: '',
      designation: 'Managing Director / Lead',
      department: 'Executive Boost Unit',
      region: 'Dhaka Division',
      notes: 'Oversees MD SIR Boost & priority campaigns.',
      status: 'active',
      createdAt: '2026-11-01T09:00:00.000Z',
      updatedAt: now,
    },
    {
      id: 'tl-002',
      name: 'Sume Preyoshi',
      nameBn: 'সুমি প্রেয়সী',
      phone: '01905700331',
      email: '',
      designation: 'Team Leader',
      department: 'Digital Boost Unit',
      region: 'Dhaka Division',
      notes: 'Leads largest boost member group.',
      status: 'active',
      createdAt: '2026-11-02T09:00:00.000Z',
      updatedAt: now,
    },
    {
      id: 'tl-003',
      name: 'Najmul Huda Nayem',
      nameBn: 'নাজমুল হুদা নায়েম',
      phone: '',
      email: '',
      designation: 'Team Leader',
      department: 'Digital Boost Unit',
      region: 'Dhaka Division',
      notes: 'Leads Objective & SMS campaigns.',
      status: 'active',
      createdAt: '2026-11-03T09:00:00.000Z',
      updatedAt: now,
    },
    {
      id: 'tl-004',
      name: 'Md. Saif Ali',
      nameBn: 'মো. সাইফ আলী',
      phone: '01884787313',
      email: 'mdsaifali20072000@gmail.com',
      facebookId: 'https://fb.com/mdsaifali',
      designation: 'Team Leader',
      department: 'Digital Boost Unit',
      region: 'Dhaka Division',
      notes: 'Handles high-volume SMS / Messages boosts.',
      status: 'active',
      createdAt: '2026-11-04T09:00:00.000Z',
      updatedAt: now,
    },
    {
      id: 'tl-005',
      name: 'Ariful Islam',
      nameBn: 'আরিফুল ইসলাম',
      phone: '01951254112',
      email: '',
      designation: 'Team Leader',
      department: 'Digital Boost Unit',
      region: 'Dhaka Division',
      notes: 'Coordinates active and repeat boosts.',
      status: 'active',
      createdAt: '2026-11-05T09:00:00.000Z',
      updatedAt: now,
    },
    {
      id: 'tl-006',
      name: 'Alamgir',
      nameBn: 'আলমগীর',
      phone: '',
      email: '',
      designation: 'Team Leader',
      department: 'Digital Boost Unit',
      region: 'Dhaka Division',
      notes: 'Link clicks and SMS boost supervisor.',
      status: 'active',
      createdAt: '2026-11-06T09:00:00.000Z',
      updatedAt: now,
    },
    {
      id: 'tl-007',
      name: 'Prosenjit',
      nameBn: 'প্রসেনজিৎ',
      phone: '',
      email: '',
      designation: 'Team Leader',
      department: 'Digital Boost Unit',
      region: 'Dhaka Division',
      notes: 'Manages follow-up boosts and pending ads.',
      status: 'active',
      createdAt: '2026-11-07T09:00:00.000Z',
      updatedAt: now,
    },
  ];

  return {
    users: [],
    sessions: [],
    settings: {
      organizationName: 'Gonoshastho Homeo',
      organizationNameBn: 'গণস্বাস্থ্য হোমিও',
      mainDollarRate: 124.89,
      vatRatePercent: 15.0,
      taxRatePercent: 1.1,
      useCalculatedRate: true,
      usdToBdtRate: fx,
      defaultBudgetCapUsd: budgetCap,
      baseTakaInput: 3000.0,
      fiscalYear: 'FY 2026–27',
      defaultPaymentDueDays: 15,
      monthlyTargetUsd: 1200,
      taxId: 'BIN-004829103-0102',
      headOffice: 'Road 06, Dhanmondi R/A, Dhaka-1205, Bangladesh',
      currencyRates: { ...DEFAULT_CURRENCY_RATES },
      updatedAt: now,
    },
    teamLeaders,
    campaigns,
    payments,
    appointments: [
      {
        id: 'apt-001',
        title: 'Q1 Campaign Budget Sign-off',
        titleBn: 'প্রথম প্রান্তিকের ক্যাম্পেইন বাজেট অনুমোদন',
        type: 'Financial Audit',
        participant: 'Board Finance Committee',
        branch: 'Dhanmondi Head Office',
        date: '2026-12-28',
        time: '10:30',
        durationMins: 60,
        status: 'upcoming',
        notes: 'Review FY 2026–27 USD rate customization (৳145.00) and boost settlement targets.',
        updatedAt: '2026-12-24T10:00:00.000Z',
      },
      {
        id: 'apt-002',
        title: 'Team Leader Boost Review',
        titleBn: 'টিম লিডার বুস্ট পর্যালোচনা সভা',
        type: 'Strategy Review',
        participant: 'All 7 Team Leaders',
        branch: 'Dhanmondi Head Office',
        date: '2026-12-29',
        time: '09:00',
        durationMins: 45,
        status: 'upcoming',
        notes: 'Check pending bills ($260.23) and boost errors (Manzirul Shorder Joy, Md Ariful Islam).',
        updatedAt: '2026-12-24T12:00:00.000Z',
      },
    ],
    calculatorLogs: [
      {
        id: 'calc-001',
        campaignName: 'Sample 3000 Taka Ad',
        adDays: 7,
        startDate: '2026-12-25',
        baseTaka: 3000,
        dollarOverride: null,
        rate: 145,
        dollarCutUsd: 10,
        updatedAt: now,
      },
      {
        id: 'calc-002',
        campaignName: 'Sample 6000 Taka Ad',
        adDays: 10,
        startDate: '2026-12-25',
        baseTaka: 6000,
        dollarOverride: null,
        rate: 145,
        dollarCutUsd: 0,
        updatedAt: now,
      },
    ],
    monthlyMetrics: [
      { month: 'Jul', monthBn: 'জুলাই', spendUsd: 112, receivedUsd: 95, pendingUsd: 17, leads: 180 },
      { month: 'Aug', monthBn: 'আগস্ট', spendUsd: 145, receivedUsd: 128, pendingUsd: 17, leads: 215 },
      { month: 'Sep', monthBn: 'সেপ্টে', spendUsd: 168, receivedUsd: 142, pendingUsd: 26, leads: 250 },
      { month: 'Oct', monthBn: 'অক্টো', spendUsd: 184, receivedUsd: 161, pendingUsd: 23, leads: 290 },
      { month: 'Nov', monthBn: 'নভে', spendUsd: 205, receivedUsd: 179, pendingUsd: 26, leads: 320 },
      { month: 'Dec', monthBn: 'ডিসে', spendUsd: 437.12, receivedUsd: 176.89, pendingUsd: 260.23, leads: 372 },
    ],
    auditLogs: [
      {
        id: 'aud-001',
        timestamp: now,
        actorEmail: 'operations@gshomeo.org',
        actorName: 'GSH Operations Desk',
        actorRole: 'admin',
        module: 'import',
        action: 'create',
        entityId: 'spreadsheet-31',
        summary: 'Imported all 31 spreadsheet campaigns ($437.12 total spend, 12 Bill Done = $176.89, 21 New / 9 Old / 1 Other) and 7 team leaders.',
      },
      {
        id: 'aud-002',
        timestamp: '2026-12-24T17:30:00.000Z',
        actorEmail: 'operations@gshomeo.org',
        actorName: 'GSH Operations Desk',
        actorRole: 'admin',
        module: 'campaigns',
        action: 'status',
        entityId: 'cmp-009',
        summary: 'Flagged Boost Status error on Manzirul Shorder Joy (4th Boost).',
      },
      {
        id: 'aud-003',
        timestamp: '2026-12-24T16:10:00.000Z',
        actorEmail: 'operations@gshomeo.org',
        actorName: 'GSH Operations Desk',
        actorRole: 'admin',
        module: 'campaigns',
        action: 'status',
        entityId: 'cmp-018',
        summary: 'Flagged Boost Status error on Md Ariful Islam (2nd Boost).',
      },
    ],
    notifications: [
      {
        id: 'ntf-001',
        title: '19 pending boost bills ($260.23)',
        titleBn: '১৯টি বকেয়া বুস্ট বিল ($260.23)',
        body: '12 of 31 campaigns are marked Bill Done ($176.89). Follow up on remaining 19 pending settlements @ ৳145.00.',
        bodyBn: '৩১টি ক্যাম্পেইনের মধ্যে ১২টির বিল সম্পন্ন ($176.89)। বাকি ১৯টির বিল বাকি ($260.23 @ ৳১৪৫.০০)।',
        severity: 'warning',
        timestamp: now,
        read: false,
        targetTab: 'campaigns',
      },
      {
        id: 'ntf-002',
        title: '2 boost campaigns showing Error status',
        titleBn: '২টি বুস্ট ক্যাম্পেইনে ত্রুটি (Error) রয়েছে',
        body: 'Manzirul Shorder Joy (4th Boost) and Md Ariful Islam (2nd Boost) need review in Boost & Problem Log.',
        bodyBn: 'মঞ্জিরুল শর্দার জয় (৪র্থ বুস্ট) ও মো. আরিফুল ইসলাম (২য় বুস্ট) প্রবলেম লগে পর্যালোচনা প্রয়োজন।',
        severity: 'danger',
        timestamp: now,
        read: false,
        targetTab: 'problem_log',
      },
    ],
  };
}

function normalizeDb(raw: Partial<GshDatabase>): GshDatabase {
  const seed = buildSeedDatabase();
  const s = (raw.settings || {}) as Partial<FinancialSettings>;
  const settings: FinancialSettings = {
    ...seed.settings,
    ...s,
    mainDollarRate: Number.isFinite(s.mainDollarRate) ? Number(s.mainDollarRate) : seed.settings.mainDollarRate,
    vatRatePercent: Number.isFinite(s.vatRatePercent) ? Number(s.vatRatePercent) : seed.settings.vatRatePercent,
    taxRatePercent: Number.isFinite(s.taxRatePercent) ? Number(s.taxRatePercent) : seed.settings.taxRatePercent,
    useCalculatedRate: typeof s.useCalculatedRate === 'boolean' ? s.useCalculatedRate : seed.settings.useCalculatedRate,
    usdToBdtRate: Number.isFinite(s.usdToBdtRate) && Number(s.usdToBdtRate) > 0 ? Number(s.usdToBdtRate) : seed.settings.usdToBdtRate,
    defaultBudgetCapUsd: Number.isFinite(s.defaultBudgetCapUsd) && Number(s.defaultBudgetCapUsd) > 0 ? Number(s.defaultBudgetCapUsd) : seed.settings.defaultBudgetCapUsd,
    baseTakaInput: Number.isFinite(s.baseTakaInput) && Number(s.baseTakaInput) > 0 ? Number(s.baseTakaInput) : seed.settings.baseTakaInput,
    taxId: s.taxId || seed.settings.taxId,
    headOffice: s.headOffice || seed.settings.headOffice,
    currencyRates: {
      ...DEFAULT_CURRENCY_RATES,
      ...(s.currencyRates && typeof s.currencyRates === 'object' ? s.currencyRates : {}),
      USD: 1,
      BDT: Number.isFinite(s.usdToBdtRate) && Number(s.usdToBdtRate) > 0 ? Number(s.usdToBdtRate) : seed.settings.usdToBdtRate,
    },
  };

  const campaigns: Campaign[] = (Array.isArray(raw.campaigns) ? raw.campaigns : seed.campaigns).map(
    (c, idx) => ({
      ...c,
      mobileNo: c.mobileNo ?? '',
      email: typeof c.email === 'string' ? c.email : '',
      teamLeader: c.teamLeader ?? c.owner ?? '',
      boostNo: c.boostNo ?? '1st Boost',
      boostFrom: typeof c.boostFrom === 'string' ? c.boostFrom : 'Gonoshastho Homeo',
      boostRequestDate: typeof c.boostRequestDate === 'string' ? c.boostRequestDate : c.startDate ?? '',
      joiningDate: typeof c.joiningDate === 'string' ? c.joiningDate : '',
      gender: c.gender === 'Male' || c.gender === 'Female' || c.gender === 'Other' ? c.gender : '',
      campaignType: c.campaignType === 'new' || c.campaignType === 'old' || c.campaignType === 'other' ? c.campaignType : 'new',
      adType: typeof c.adType === 'string' && c.adType.trim() ? c.adType : 'SMS / Messages',
      resultsRaw: typeof c.resultsRaw === 'string' ? c.resultsRaw : String(c.smsLeads ?? c.leads ?? 0),
      billStatus: c.billStatus === 'done' || c.billStatus === 'pending' ? c.billStatus : 'pending',
      boostDone: Boolean(c.boostDone),
      boostDoneDate: typeof c.boostDoneDate === 'string' ? c.boostDoneDate : null,
      websiteDone: Boolean(c.websiteDone),
      googleFormDone: Boolean(c.googleFormDone),
      boostStatus:
        c.boostStatus === 'active' ||
        c.boostStatus === 'recently_completed' ||
        c.boostStatus === 'completed' ||
        c.boostStatus === 'inactive' ||
        c.boostStatus === 'error'
          ? c.boostStatus
          : c.status === 'active'
          ? 'active'
          : c.status === 'completed'
          ? 'completed'
          : 'inactive',
      hasNoEndDate: Boolean(c.hasNoEndDate),
      boostDateExtendedDays: Number.isFinite(c.boostDateExtendedDays) ? c.boostDateExtendedDays : 0,
      dollarExtendedUsd: Number.isFinite(c.dollarExtendedUsd) ? c.dollarExtendedUsd : 0,
      budgetCapUsd: Number.isFinite(c.budgetCapUsd) && c.budgetCapUsd > 0 ? c.budgetCapUsd : settings.defaultBudgetCapUsd,
      impressions: Number.isFinite(c.impressions) ? Number(c.impressions) : 0,
      smsLeads: Number.isFinite(c.smsLeads) ? c.smsLeads : c.leads ?? 0,
      problem: c.problem ?? '',
      solution: c.solution ?? '',
      facebookPageLink: c.facebookPageLink ?? '',
      boostPostLink: c.boostPostLink ?? '',
      adCreativeId: c.adCreativeId ?? '',
      createdAt:
        c.createdAt ||
        (c.startDate
          ? `${c.startDate}T${String(Math.min(23, 8 + (idx % 12))).padStart(2, '0')}:${String((idx * 7) % 60).padStart(2, '0')}:00.000Z`
          : c.updatedAt),
    })
  );

  const payments: Payment[] = (Array.isArray(raw.payments) ? raw.payments : seed.payments).map((p) => {
    const linked = campaigns.find((c) => c.id === p.campaignId);
    return {
      ...p,
      mobileNo: p.mobileNo ?? linked?.mobileNo ?? '',
      boostNo: p.boostNo ?? linked?.boostNo ?? '1st Boost',
      notes: p.notes ?? '',
      receiptUrl: p.receiptUrl ?? '',
    };
  });

  const teamLeaders: TeamLeader[] = Array.isArray(raw.teamLeaders)
    ? raw.teamLeaders.map((tl) => ({
        ...tl,
        nameBn: tl.nameBn || tl.name,
        phone: tl.phone || '',
        email: tl.email || '',
        designation: tl.designation || '',
        department: tl.department || '',
        region: tl.region || '',
        avatarUrl: tl.avatarUrl || '',
        notes: tl.notes || '',
        status: tl.status === 'inactive' ? 'inactive' : 'active',
        createdAt: tl.createdAt || new Date().toISOString(),
        updatedAt: tl.updatedAt || new Date().toISOString(),
      }))
    : seed.teamLeaders;

  const nowMs = Date.now();
  const sessions: StoredSession[] = (Array.isArray(raw.sessions) ? raw.sessions : []).filter(
    (sess) => sess && typeof sess.tokenHash === 'string' && typeof sess.expiresAt === 'number' && sess.expiresAt > nowMs
  );

  const users: StoredUser[] = (Array.isArray(raw.users) ? raw.users : []).map((u) => ({
    ...u,
    avatarUrl: u.avatarUrl || '',
  }));

  return {
    users,
    sessions,
    envAdminProfile:
      raw.envAdminProfile && typeof raw.envAdminProfile === 'object'
        ? {
            name: typeof raw.envAdminProfile.name === 'string' ? raw.envAdminProfile.name : undefined,
            avatarUrl: typeof raw.envAdminProfile.avatarUrl === 'string' ? raw.envAdminProfile.avatarUrl : undefined,
          }
        : undefined,
    campaigns,
    payments,
    appointments: Array.isArray(raw.appointments) ? raw.appointments : seed.appointments,
    teamLeaders,
    calculatorLogs: Array.isArray(raw.calculatorLogs) ? raw.calculatorLogs : seed.calculatorLogs,
    settings,
    monthlyMetrics: Array.isArray(raw.monthlyMetrics) ? raw.monthlyMetrics : seed.monthlyMetrics,
    auditLogs: Array.isArray(raw.auditLogs) ? raw.auditLogs : seed.auditLogs,
    notifications: Array.isArray(raw.notifications) ? raw.notifications : seed.notifications,
    shareSnapshots: Array.isArray(raw.shareSnapshots) ? raw.shareSnapshots : [],
    liveLinks: Array.isArray(raw.liveLinks) ? raw.liveLinks : [],
  };
}

let cachedDb: GshDatabase | null = null;

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

export function getDb(): GshDatabase {
  if (cachedDb) return cachedDb;
  ensureDataDir();
  if (fs.existsSync(DB_PATH)) {
    try {
      const raw = fs.readFileSync(DB_PATH, 'utf-8');
      cachedDb = normalizeDb(JSON.parse(raw) as Partial<GshDatabase>);
      return cachedDb;
    } catch {
      // Fallback to fresh seed if JSON is unreadable
    }
  }
  cachedDb = buildSeedDatabase();
  saveDb(cachedDb);
  return cachedDb;
}

export function saveDb(db: GshDatabase): void {
  ensureDataDir();
  const resolved = path.resolve(DB_PATH);
  if (!resolved.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Invalid database path');
  }
  const tempPath = `${resolved}.${process.pid}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(db, null, 2), 'utf-8');
  fs.renameSync(tempPath, resolved);
  cachedDb = db;
}

export function appendAudit(
  db: GshDatabase,
  entry: Omit<AuditLog, 'id' | 'timestamp'>
): AuditLog {
  const record: AuditLog = {
    id: `aud-${crypto.randomUUID().slice(0, 8)}`,
    timestamp: new Date().toISOString(),
    ...entry,
  };
  db.auditLogs.unshift(record);
  if (db.auditLogs.length > 2000) {
    db.auditLogs = db.auditLogs.slice(0, 2000);
  }
  return record;
}

export function createBackupSnapshot(db: GshDatabase, reason: string): string {
  ensureDataDir();
  if (!fs.existsSync(BACKUPS_DIR)) {
    fs.mkdirSync(BACKUPS_DIR, { recursive: true });
  }
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const safeReason = reason.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 32) || 'backup';
  const filename = `gsh-${safeReason}-${stamp}.json`;
  const target = path.resolve(BACKUPS_DIR, filename);
  if (!target.startsWith(BACKUPS_DIR + path.sep)) {
    throw new Error('Invalid backup path.');
  }
  // Never write credentials/sessions into portable backup snapshots
  const sanitized = {
    format: 'gsh-backup-v1',
    createdAt: new Date().toISOString(),
    reason,
    campaigns: db.campaigns,
    payments: db.payments,
    teamLeaders: db.teamLeaders,
    appointments: db.appointments,
    calculatorLogs: db.calculatorLogs,
    settings: db.settings,
  };
  fs.writeFileSync(target, JSON.stringify(sanitized, null, 2), 'utf-8');
  return filename;
}
