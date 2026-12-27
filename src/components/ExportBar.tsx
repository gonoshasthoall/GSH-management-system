import { useState } from 'react';
import {
  FileText,
  Image as ImageIcon,
  Link2,
  FileSpreadsheet,
  Table2,
  HardDriveDownload,
  Copy,
  CheckCircle2,
  Loader2,
  Lock,
} from 'lucide-react';
import type {
  Appointment,
  Campaign,
  FinancialSettings,
  Language,
  Payment,
  TeamLeader,
} from '../types/gsh';
import {
  buildGoogleSheetTsv,
  createShareSnapshotLink,
  downloadDriveBackup,
  downloadExcelWorkbook,
  downloadGoogleSheetCsv,
  exportPdfReport,
  exportPngSnapshot,
} from '../lib/exportSuite';

interface ExportBarProps {
  campaigns: Campaign[];
  payments: Payment[];
  teamLeaders: TeamLeader[];
  appointments: Appointment[];
  settings: FinancialSettings;
  language: Language;
  isAdmin: boolean;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

export function ExportBar({
  campaigns,
  payments,
  teamLeaders,
  appointments,
  settings,
  language,
  isAdmin,
  onNotify,
}: ExportBarProps) {
  const [busy, setBusy] = useState<string | null>(null);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const bn = language === 'bn';

  const run = async (key: string, fn: () => Promise<void> | void, okMsg: string) => {
    setBusy(key);
    try {
      await fn();
      onNotify(okMsg, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : bn ? 'ডাউনলোড ব্যর্থ হয়েছে।' : 'Export failed.', 'error');
    } finally {
      setBusy(null);
    }
  };

  const handleCopyTsv = async () => {
    const tsv = buildGoogleSheetTsv(campaigns, settings.usdToBdtRate || 145);
    await navigator.clipboard.writeText(tsv);
  };

  const handleCreateLink = async () => {
    setBusy('link');
    try {
      const res = await createShareSnapshotLink(24);
      setShareUrl(res.url);
      try {
        await navigator.clipboard.writeText(res.url);
        onNotify(
          bn ? 'শেয়ারযোগ্য লিংক তৈরি ও কপি হয়েছে (২৪ ঘণ্টা মেয়াদ)!' : 'Share link created & copied (expires in 24h)!',
          'success'
        );
      } catch {
        onNotify(bn ? 'শেয়ারযোগ্য লিংক তৈরি হয়েছে।' : 'Share link created.', 'success');
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to create link', 'error');
    } finally {
      setBusy(null);
    }
  };

  const buttons = [
    {
      key: 'pdf',
      label: bn ? 'PDF ডাউনলোড' : 'Export PDF',
      Icon: FileText,
      tone: 'bg-[#D92332]/10 text-[#B41C29] dark:text-rose-300 hover:bg-[#D92332]/20',
      adminOnly: false,
      onClick: () =>
        run(
          'pdf',
          () => exportPdfReport({ campaigns, payments, teamLeaders, appointments, settings }),
          bn ? 'PDF রিপোর্ট ডাউনলোড সম্পন্ন।' : 'PDF report downloaded.'
        ),
    },
    {
      key: 'image',
      label: bn ? 'Image (PNG)' : 'Export Image',
      Icon: ImageIcon,
      tone: 'bg-[#7C3AED]/10 text-[#6D28D9] dark:text-violet-300 hover:bg-[#7C3AED]/20',
      adminOnly: false,
      onClick: () =>
        run(
          'image',
          () => exportPngSnapshot({ campaigns, settings, teamLeaders }),
          bn ? 'PNG ছবি ডাউনলোড সম্পন্ন।' : 'PNG snapshot downloaded.'
        ),
    },
    {
      key: 'excel',
      label: bn ? 'Excel (.xlsx)' : 'Export Excel',
      Icon: FileSpreadsheet,
      tone: 'bg-[#16804A]/12 text-[#103D2B] dark:text-emerald-300 hover:bg-[#16804A]/22',
      adminOnly: false,
      onClick: () =>
        run(
          'excel',
          downloadExcelWorkbook,
          bn ? 'মাল্টি-শিট Excel ফাইল ডাউনলোড হয়েছে।' : 'Multi-sheet Excel workbook downloaded.'
        ),
    },
    {
      key: 'gsheet',
      label: bn ? 'Google Sheet (CSV)' : 'Google Sheet CSV',
      Icon: Table2,
      tone: 'bg-[#0F9D58]/12 text-[#0B7340] dark:text-emerald-300 hover:bg-[#0F9D58]/22',
      adminOnly: false,
      onClick: () =>
        run(
          'gsheet',
          downloadGoogleSheetCsv,
          bn ? 'Google Sheet CSV ডাউনলোড হয়েছে।' : 'Google Sheet CSV downloaded.'
        ),
    },
    {
      key: 'tsv',
      label: bn ? 'শিটে পেস্ট (TSV)' : 'Copy for Sheet',
      Icon: Copy,
      tone: 'bg-[#0284C7]/10 text-[#0369A1] dark:text-sky-300 hover:bg-[#0284C7]/20',
      adminOnly: false,
      onClick: () =>
        run(
          'tsv',
          handleCopyTsv,
          bn ? 'কপি হয়েছে! সরাসরি Google Sheet-এ পেস্ট করুন।' : 'Copied! Paste directly into Google Sheets.'
        ),
    },
    {
      key: 'drive',
      label: bn ? 'Drive ব্যাকআপ (.json)' : 'Drive Backup',
      Icon: HardDriveDownload,
      tone: 'bg-[#D99A22]/15 text-[#8F6412] dark:text-amber-300 hover:bg-[#D99A22]/25',
      adminOnly: true,
      onClick: () =>
        run(
          'drive',
          downloadDriveBackup,
          bn ? 'Drive ব্যাকআপ ফাইল ডাউনলোড হয়েছে।' : 'Google Drive JSON backup downloaded.'
        ),
    },
    {
      key: 'link',
      label: bn ? 'শেয়ার লিংক' : 'Share Link',
      Icon: Link2,
      tone: 'bg-[#103D2B]/10 text-[#103D2B] dark:bg-emerald-500/20 dark:text-emerald-200 hover:bg-[#103D2B]/18',
      adminOnly: true,
      onClick: handleCreateLink,
    },
  ];

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7 gap-2.5">
        {buttons.map(({ key, label, Icon, tone, adminOnly, onClick }) => {
          const disabled = busy !== null || (adminOnly && !isAdmin);
          return (
            <button
              key={key}
              type="button"
              disabled={disabled}
              onClick={onClick}
              title={adminOnly && !isAdmin ? (bn ? 'শুধু অ্যাডমিন' : 'Admin only') : label}
              className={`h-11 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer ${tone}`}
            >
              {busy === key ? (
                <Loader2 className="h-4 w-4 animate-spin shrink-0" />
              ) : adminOnly && !isAdmin ? (
                <Lock className="h-3.5 w-3.5 shrink-0" />
              ) : (
                <Icon className="h-4 w-4 shrink-0" />
              )}
              <span className="truncate">{label}</span>
            </button>
          );
        })}
      </div>

      {shareUrl && (
        <div className="rounded-2xl bg-[#16804A]/10 border border-[#16804A]/25 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <CheckCircle2 className="h-4 w-4 text-[#16804A] shrink-0" />
            <span className="truncate font-mono text-[#103D2B] dark:text-emerald-200">{shareUrl}</span>
          </div>
          <button
            type="button"
            onClick={async () => {
              await navigator.clipboard.writeText(shareUrl);
              onNotify(bn ? 'লিংক কপি হয়েছে!' : 'Link copied!', 'success');
            }}
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-[#103D2B] text-white font-semibold shrink-0 cursor-pointer"
          >
            <Copy className="h-3.5 w-3.5" />
            {bn ? 'কপি' : 'Copy'}
          </button>
        </div>
      )}
    </div>
  );
}
