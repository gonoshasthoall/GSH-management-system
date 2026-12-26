import React, { useMemo, useRef, useState } from 'react';
import {
  UploadCloud,
  Link2,
  FileSpreadsheet,
  FileText,
  Camera,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
  Trash2,
  Lock,
  Loader2,
  RotateCcw,
} from 'lucide-react';
import type {
  Campaign,
  ImportAnalyzeResult,
  ImportModule,
  Language,
  Payment,
  TeamLeader,
} from '../types/gsh';
import { getCopy } from '../lib/i18n';
import { apiRequest } from '../lib/api';
import { normalizePhoneKey } from '../lib/contactLinks';
import { toLocaleDigits } from '../lib/format';

interface SmartImportViewProps {
  language: Language;
  isAdmin: boolean;
  existingCampaigns: Campaign[];
  existingPayments: Payment[];
  existingLeaders: TeamLeader[];
  onImported: (module: ImportModule, count: number) => Promise<void>;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

export function SmartImportView({
  language,
  isAdmin,
  existingCampaigns,
  existingPayments,
  existingLeaders,
  onImported,
  onNotify,
}: SmartImportViewProps) {
  const t = getCopy(language);
  const s = t.smartImport;

  const [mode, setMode] = useState<'file' | 'link' | 'text'>('file');
  const [preferredModule, setPreferredModule] = useState<'auto' | ImportModule>('auto');
  const [linkUrl, setLinkUrl] = useState('');
  const [rawText, setRawText] = useState('');
  const [selectedFile, setSelectedFile] = useState<{
    name: string;
    mimeType: string;
    dataUrl: string;
  } | null>(null);
  const [dragActive, setDragActive] = useState(false);

  const [analyzing, setAnalyzing] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [result, setResult] = useState<ImportAnalyzeResult | null>(null);
  const [targetModule, setTargetModule] = useState<ImportModule>('campaigns');
  const [editableRows, setEditableRows] = useState<Record<string, string | number | boolean>[]>([]);
  const [selectedIndices, setSelectedIndices] = useState<Set<number>>(new Set());

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const moduleLabel = (mod: ImportModule) => {
    if (mod === 'campaigns') return s.modCampaigns;
    if (mod === 'payments') return s.modPayments;
    if (mod === 'team_leaders') return s.modLeaders;
    return s.modAppointments;
  };

  const readFileAsDataUrl = (file: File) => {
    setError(null);
    if (file.size > 6 * 1024 * 1024) {
      setError(
        language === 'bn'
          ? 'ফাইলের আকার ৬ মেগাবাইটের কম হতে হবে।'
          : 'File size must be smaller than 6 MB.'
      );
      return;
    }
    const lower = file.name.toLowerCase();
    const okExt = /\.(xlsx|xls|csv|pdf|jpg|jpeg|png|webp|txt)$/.test(lower);
    const okMime = /^(image\/(jpeg|png|webp)|application\/pdf|text\/(csv|plain)|application\/vnd\.(ms-excel|openxmlformats-officedocument\.spreadsheetml\.sheet))$/i.test(
      file.type
    );
    if (!okExt && !okMime) {
      setError(
        language === 'bn'
          ? 'শুধুমাত্র Excel (.xlsx/.xls), CSV, PDF, ছবি (JPG/PNG/WebP) বা টেক্সট ফাইল অনুমোদিত।'
          : 'Only Excel (.xlsx/.xls), CSV, PDF, image (JPG/PNG/WebP), or text files are allowed.'
      );
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setSelectedFile({
          name: file.name,
          mimeType: file.type || 'application/octet-stream',
          dataUrl: reader.result,
        });
      }
    };
    reader.onerror = () => setError('Could not read file.');
    reader.readAsDataURL(file);
  };

  const handleAnalyze = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!isAdmin) return;
    setError(null);
    setAnalyzing(true);
    try {
      const payload: Record<string, unknown> = {
        mode,
        preferredModule: preferredModule === 'auto' ? undefined : preferredModule,
      };
      if (mode === 'file') {
        if (!selectedFile) {
          throw new Error(
            language === 'bn' ? 'অনুগ্রহ করে একটি ফাইল নির্বাচন করুন।' : 'Please choose a file first.'
          );
        }
        payload.fileName = selectedFile.name;
        payload.mimeType = selectedFile.mimeType;
        payload.fileDataUrl = selectedFile.dataUrl;
      } else if (mode === 'link') {
        if (!linkUrl.trim()) {
          throw new Error(
            language === 'bn' ? 'অনুগ্রহ করে একটি লিংক পেস্ট করুন।' : 'Please paste a link first.'
          );
        }
        payload.url = linkUrl.trim();
      } else {
        if (!rawText.trim()) {
          throw new Error(
            language === 'bn' ? 'অনুগ্রহ করে কিছু তথ্য পেস্ট করুন।' : 'Please paste some text first.'
          );
        }
        payload.rawText = rawText.trim();
      }

      const res = await apiRequest<ImportAnalyzeResult>('/api/import/analyze', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setResult(res);
      setTargetModule(res.detectedModule);
      setEditableRows(res.rows);
      setSelectedIndices(new Set(res.rows.map((_, idx) => idx)));
    } catch (err) {
      setError(err instanceof Error ? err.message : t.app.unableToLoad);
    } finally {
      setAnalyzing(false);
    }
  };

  const duplicateSet = useMemo(() => {
    const dups = new Set<number>();
    editableRows.forEach((row, idx) => {
      if (targetModule === 'campaigns') {
        const name = String(row.name || row.campaignName || '').trim().toLowerCase();
        const phone = normalizePhoneKey(String(row.mobileNo || row.phone || ''));
        if (
          existingCampaigns.some(
            (c) =>
              (name && c.name.trim().toLowerCase() === name) &&
              (!phone || normalizePhoneKey(c.mobileNo) === phone)
          )
        ) {
          dups.add(idx);
        }
      } else if (targetModule === 'payments') {
        const name = String(row.campaignName || row.name || '').trim().toLowerCase();
        const amt = Number(row.amountUsd || 0);
        if (
          existingPayments.some(
            (p) => p.campaignName.trim().toLowerCase() === name && Math.abs(p.amountUsd - amt) < 0.01
          )
        ) {
          dups.add(idx);
        }
      } else if (targetModule === 'team_leaders') {
        const name = String(row.name || '').trim().toLowerCase();
        if (existingLeaders.some((l) => l.name.trim().toLowerCase() === name)) {
          dups.add(idx);
        }
      }
    });
    return dups;
  }, [editableRows, targetModule, existingCampaigns, existingPayments, existingLeaders]);

  const previewColumns = useMemo(() => {
    const preferredOrder: Record<ImportModule, string[]> = {
      campaigns: [
        'name',
        'mobileNo',
        'teamLeader',
        'boostNo',
        'campaignType',
        'billStatus',
        'spendUsd',
        'smsLeads',
        'startDate',
        'endDate',
        'facebookPageLink',
        'boostPostLink',
      ],
      payments: [
        'campaignName',
        'mobileNo',
        'amountUsd',
        'paidUsd',
        'exchangeRate',
        'method',
        'status',
        'dueDate',
      ],
      team_leaders: ['name', 'phone', 'email', 'facebookId', 'designation', 'department', 'region'],
      appointments: ['title', 'participant', 'branch', 'date', 'time', 'type', 'status'],
    };
    const keys = new Set<string>(preferredOrder[targetModule]);
    editableRows.forEach((r) => {
      Object.keys(r).forEach((k) => {
        if (keys.size < 14) keys.add(k);
      });
    });
    return Array.from(keys);
  }, [editableRows, targetModule]);

  const updateCell = (rowIdx: number, col: string, value: string) => {
    setEditableRows((prev) =>
      prev.map((row, idx) => (idx === rowIdx ? { ...row, [col]: value } : row))
    );
  };

  const toggleRow = (idx: number) => {
    setSelectedIndices((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  };

  const handleCommit = async () => {
    if (!isAdmin || selectedIndices.size === 0) return;
    setCommitting(true);
    setError(null);
    try {
      const rowsToSend = editableRows.filter((_, idx) => selectedIndices.has(idx));
      const res = await apiRequest<{ importedCount: number; module: ImportModule }>(
        '/api/import/commit',
        {
          method: 'POST',
          body: JSON.stringify({ module: targetModule, rows: rowsToSend }),
        }
      );
      onNotify(`${toLocaleDigits(res.importedCount, language)} ${s.successToast}`, 'success');
      await onImported(res.module, res.importedCount);
      setResult(null);
      setEditableRows([]);
      setSelectedIndices(new Set());
      setSelectedFile(null);
      setLinkUrl('');
      setRawText('');
    } catch (err) {
      setError(err instanceof Error ? err.message : t.app.unableToLoad);
    } finally {
      setCommitting(false);
    }
  };

  if (!isAdmin) {
    return (
      <div className="gsh-page-enter rounded-3xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] p-10 text-center max-w-lg mx-auto mt-6">
        <div className="mx-auto h-12 w-12 rounded-2xl bg-[#103D2B]/10 dark:bg-[#16804A]/20 text-[#103D2B] dark:text-emerald-300 flex items-center justify-center">
          <Lock className="h-6 w-6" />
        </div>
        <h2 className="mt-4 text-lg font-semibold">{s.adminOnlyTitle}</h2>
        <p className="mt-2 text-sm text-[#5B6F67] dark:text-[#9EB3AA] leading-relaxed">
          {s.adminOnlyDesc}
        </p>
      </div>
    );
  }

  return (
    <div className="gsh-page-enter space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight flex items-center gap-2.5">
            <UploadCloud className="h-6 w-6 text-[#16804A]" />
            {s.title}
          </h2>
          <p className="mt-1 text-sm text-[#5B6F67] dark:text-[#9EB3AA] max-w-3xl">{s.subtitle}</p>
        </div>
        <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#16804A]/10 text-[#103D2B] dark:text-emerald-300 text-xs font-semibold self-start sm:self-auto">
          <ShieldCheck className="h-4 w-4 text-[#16804A]" />
          <span>{language === 'bn' ? 'ভাইরাস ও স্প্যাম সুরক্ষিত' : 'Protected Scanner'}</span>
        </div>
      </div>

      {/* Input Card */}
      <section className="rounded-3xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="inline-flex p-1 rounded-2xl bg-[#F5F7F6] dark:bg-[#1B2B24] gap-1 self-start">
            {(
              [
                { id: 'file', label: s.tabFile, Icon: FileSpreadsheet },
                { id: 'link', label: s.tabLink, Icon: Link2 },
                { id: 'text', label: s.tabText, Icon: FileText },
              ] as const
            ).map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setMode(id);
                  setError(null);
                }}
                className={`inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                  mode === id
                    ? 'bg-[#103D2B] text-white dark:bg-[#16804A]'
                    : 'text-[#5B6F67] dark:text-[#9EB3AA] hover:text-[#172B24] dark:hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </button>
            ))}
          </div>

          <label className="flex items-center gap-2 text-xs font-medium">
            <span className="text-[#5B6F67] dark:text-[#9EB3AA] whitespace-nowrap">
              {s.targetHintLabel}:
            </span>
            <select
              value={preferredModule}
              onChange={(e) => setPreferredModule(e.target.value as 'auto' | ImportModule)}
              className="h-9 px-3 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] text-xs font-semibold outline-none border border-transparent focus:border-[#16804A]"
            >
              <option value="auto">{s.autoDetectOption}</option>
              <option value="campaigns">{s.modCampaigns}</option>
              <option value="payments">{s.modPayments}</option>
              <option value="team_leaders">{s.modLeaders}</option>
              <option value="appointments">{s.modAppointments}</option>
            </select>
          </label>
        </div>

        <form onSubmit={handleAnalyze} className="space-y-4">
          {mode === 'file' && (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragActive(false);
                const f = e.dataTransfer.files?.[0];
                if (f) readFileAsDataUrl(f);
              }}
              className={`rounded-2xl border-2 border-dashed p-8 text-center transition-colors ${
                dragActive
                  ? 'border-[#16804A] bg-[#16804A]/8'
                  : 'border-[#172B24]/15 dark:border-[#2B4339] bg-[#F5F7F6]/60 dark:bg-[#1B2B24]/40'
              }`}
            >
              <div className="mx-auto h-12 w-12 rounded-2xl bg-[#103D2B]/10 dark:bg-[#16804A]/20 text-[#103D2B] dark:text-emerald-300 flex items-center justify-center">
                <UploadCloud className="h-6 w-6" />
              </div>
              <p className="mt-3 text-sm font-semibold">{s.dropTitle}</p>
              <p className="mt-1 text-xs text-[#6B7F77] dark:text-[#8DA39A]">{s.dropSub}</p>

              <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
                <label className="inline-flex items-center gap-2 h-10 px-4 rounded-xl bg-[#103D2B] text-white dark:bg-[#16804A] text-xs font-semibold cursor-pointer">
                  <FileSpreadsheet className="h-4 w-4" />
                  {s.chooseFileBtn}
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".xlsx,.xls,.csv,.pdf,.jpg,.jpeg,.png,.webp,.txt"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      if (f) readFileAsDataUrl(f);
                    }}
                    className="sr-only"
                  />
                </label>
                <label className="inline-flex items-center gap-2 h-10 px-4 rounded-xl bg-white dark:bg-[#121E19] border border-[#172B24]/12 dark:border-[#2B4339] text-xs font-semibold cursor-pointer">
                  <Camera className="h-4 w-4 text-[#16804A]" />
                  {s.takePhotoBtn}
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      if (f) readFileAsDataUrl(f);
                    }}
                    className="sr-only"
                  />
                </label>
              </div>

              {selectedFile && (
                <div className="mt-4 inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#16804A]/12 text-[#103D2B] dark:text-emerald-300 text-xs font-semibold">
                  <CheckCircle2 className="h-4 w-4" />
                  <span className="truncate max-w-[260px]">{selectedFile.name}</span>
                  <button
                    type="button"
                    onClick={() => setSelectedFile(null)}
                    className="text-[#D92332] hover:opacity-80 cursor-pointer"
                    aria-label={t.common.delete}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>
          )}

          {mode === 'link' && (
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-[#4A5E56] dark:text-[#A5B8B0]">
                {s.linkLabel}
              </label>
              <input
                type="url"
                value={linkUrl}
                onChange={(e) => setLinkUrl(e.target.value)}
                placeholder={s.linkPlaceholder}
                className="w-full h-12 px-4 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] border border-transparent focus:border-[#16804A] text-sm outline-none"
              />
              <p className="text-xs text-[#6B7F77] dark:text-[#8DA39A]">{s.linkHint}</p>
            </div>
          )}

          {mode === 'text' && (
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-[#4A5E56] dark:text-[#A5B8B0]">
                {s.textLabel}
              </label>
              <textarea
                rows={5}
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                placeholder={s.textPlaceholder}
                className="w-full p-4 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] border border-transparent focus:border-[#16804A] text-sm outline-none"
              />
            </div>
          )}

          {error && (
            <div className="flex items-start gap-2 rounded-xl bg-[#D92332]/10 text-[#D92332] dark:text-rose-300 px-4 py-3 text-xs font-medium">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="submit"
              disabled={analyzing}
              className="inline-flex items-center gap-2 h-11 px-6 rounded-xl bg-[#103D2B] text-white hover:bg-[#0B2A1E] dark:bg-[#16804A] dark:hover:bg-[#1F9A5B] text-sm font-semibold transition-colors disabled:opacity-60 cursor-pointer"
            >
              {analyzing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              {analyzing ? s.analyzingBtn : s.analyzeBtn}
            </button>
          </div>
        </form>
      </section>

      {/* Auto-Detected Preview Table */}
      {result && (
        <section className="rounded-3xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] overflow-hidden">
          <div className="p-5 sm:p-6 border-b border-[#172B24]/8 dark:border-[#23372F] space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#16804A]/12 text-[#16804A] dark:text-emerald-300 text-xs font-semibold">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {s.detectedAs}: {moduleLabel(result.detectedModule)}
                  </span>
                  <span className="text-xs font-medium text-[#5B6F67] dark:text-[#9EB3AA]">
                    {toLocaleDigits(editableRows.length, language)} {s.rowsFound} · {s.confidenceLabel}:{' '}
                    <strong className="uppercase">{result.confidence}</strong>
                  </span>
                </div>
                <div className="text-xs text-[#6B7F77] dark:text-[#8DA39A]">
                  {result.sourceLabel}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={targetModule}
                  onChange={(e) => setTargetModule(e.target.value as ImportModule)}
                  className="h-10 px-3 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] text-xs font-semibold outline-none border border-transparent focus:border-[#16804A]"
                >
                  <option value="campaigns">{s.modCampaigns}</option>
                  <option value="payments">{s.modPayments}</option>
                  <option value="team_leaders">{s.modLeaders}</option>
                  <option value="appointments">{s.modAppointments}</option>
                </select>
                <button
                  type="button"
                  onClick={() => {
                    setResult(null);
                    setEditableRows([]);
                    setSelectedIndices(new Set());
                  }}
                  className="inline-flex items-center gap-1.5 h-10 px-3.5 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] text-xs font-semibold cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  {s.discardBtn}
                </button>
                <button
                  type="button"
                  disabled={committing || selectedIndices.size === 0}
                  onClick={handleCommit}
                  className="inline-flex items-center gap-2 h-10 px-5 rounded-xl bg-[#16804A] hover:bg-[#103D2B] text-white text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {committing ? <Loader2 className="h-4 w-4 animate-spin" /> : <UploadCloud className="h-4 w-4" />}
                  {committing
                    ? s.importingBtn
                    : `${s.importNowBtn} (${toLocaleDigits(selectedIndices.size, language)})`}
                </button>
              </div>
            </div>

            {/* Security Checks & Warnings */}
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              {result.securityChecks.map((chk) => (
                <span
                  key={chk}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#103D2B]/6 dark:bg-emerald-500/10 text-[#103D2B] dark:text-emerald-300 font-medium"
                >
                  <ShieldCheck className="h-3 w-3 text-[#16804A]" />
                  {chk}
                </span>
              ))}
              {result.warnings.map((w) => (
                <span
                  key={w}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#D99A22]/15 text-[#8F6412] dark:text-amber-200 font-medium"
                >
                  <AlertTriangle className="h-3 w-3" />
                  {w}
                </span>
              ))}
            </div>

            <div className="flex items-center gap-3 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setSelectedIndices(new Set(editableRows.map((_, i) => i)))}
                className="text-[#16804A] hover:underline cursor-pointer"
              >
                {s.selectAll}
              </button>
              <button
                type="button"
                onClick={() => setSelectedIndices(new Set())}
                className="text-[#6B7F77] hover:underline cursor-pointer"
              >
                {s.clearAll}
              </button>
            </div>
          </div>

          {editableRows.length === 0 ? (
            <div className="p-10 text-center text-sm text-[#5B6F67] dark:text-[#9EB3AA]">
              {s.noRowsDetected}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#172B24]/8 dark:border-[#23372F] bg-[#F5F7F6]/70 dark:bg-[#1B2B24]/60 text-[11px] font-semibold text-[#5B6F67] dark:text-[#9EB3AA]">
                    <th className="py-2.5 px-3 w-10">#</th>
                    <th className="py-2.5 px-3 w-10">{t.boost.sl}</th>
                    {previewColumns.map((col) => (
                      <th key={col} className="py-2.5 px-2.5 whitespace-nowrap">
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#172B24]/6 dark:divide-[#23372F]">
                  {editableRows.map((row, rIdx) => {
                    const checked = selectedIndices.has(rIdx);
                    const isDup = duplicateSet.has(rIdx);
                    return (
                      <tr
                        key={rIdx}
                        className={
                          isDup
                            ? 'bg-[#D99A22]/[0.08] dark:bg-amber-500/[0.08]'
                            : checked
                            ? 'bg-[#16804A]/[0.04]'
                            : 'opacity-55'
                        }
                      >
                        <td className="py-2 px-3">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleRow(rIdx)}
                            className="h-4 w-4 accent-[#16804A] rounded cursor-pointer"
                          />
                        </td>
                        <td className="py-2 px-3 tabular-nums text-[#6B7F77] whitespace-nowrap">
                          {toLocaleDigits(rIdx + 1, language)}
                          {isDup && (
                            <span
                              title={s.duplicateHint}
                              className="ml-1.5 inline-block h-2 w-2 rounded-full bg-[#D99A22]"
                            />
                          )}
                        </td>
                        {previewColumns.map((col) => (
                          <td key={col} className="py-1.5 px-2">
                            <input
                              type="text"
                              value={row[col] !== undefined && row[col] !== null ? String(row[col]) : ''}
                              onChange={(e) => updateCell(rIdx, col, e.target.value)}
                              className="h-8 min-w-[110px] px-2 rounded-lg bg-[#F5F7F6] dark:bg-[#1B2B24] text-xs outline-none border border-transparent focus:border-[#16804A] tabular-nums"
                            />
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
