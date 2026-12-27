import React, { useCallback, useEffect, useState } from 'react';
import {
  Link2,
  RefreshCw,
  Plus,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  Clock,
  ShieldCheck,
  Loader2,
  Info,
  Zap,
} from 'lucide-react';
import type { Language, LiveLinkSource, LiveLinkSourceType } from '../types/gsh';
import { apiRequest } from '../lib/api';
import { formatDateTime, toLocaleDigits } from '../lib/format';

interface LiveLinksPanelProps {
  language: Language;
  isAdmin: boolean;
  onSynced: () => Promise<void>;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

const SOURCE_LABELS: Record<LiveLinkSourceType, { en: string; bn: string }> = {
  meta_sheet: { en: 'Meta Ads (Sheet / Report)', bn: 'Meta Ads (Sheet / রিপোর্ট)' },
  google_sheet: { en: 'Google Sheet', bn: 'Google Sheet' },
  google_drive: { en: 'Google Drive File', bn: 'Google Drive ফাইল' },
  csv_json_url: { en: 'CSV / JSON HTTPS Feed', bn: 'CSV / JSON HTTPS লিংক' },
};

export function LiveLinksPanel({ language, isAdmin, onSynced, onNotify }: LiveLinksPanelProps) {
  const bn = language === 'bn';
  const [links, setLinks] = useState<LiveLinkSource[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);

  const [name, setName] = useState('');
  const [sourceType, setSourceType] = useState<LiveLinkSourceType>('meta_sheet');
  const [url, setUrl] = useState('');
  const [updateMode, setUpdateMode] = useState<'merge' | 'replace'>('merge');
  const [autoSyncEnabled, setAutoSyncEnabled] = useState(true);
  const [intervalMinutes, setIntervalMinutes] = useState<5 | 15 | 30 | 60>(15);
  const [saving, setSaving] = useState(false);
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const loadLinks = useCallback(async () => {
    try {
      const res = await apiRequest<{ liveLinks: LiveLinkSource[] }>('/api/live-links');
      setLinks(res.liveLinks || []);
    } catch {
      // ignore non-fatal load error
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadLinks();
  }, [loadLinks]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    setFormError(null);
    if (!name.trim() || !url.trim()) {
      setFormError(bn ? 'লিংকের নাম এবং নিরাপদ HTTPS URL দিন।' : 'Enter both a name and a secure HTTPS URL.');
      return;
    }
    setSaving(true);
    try {
      const res = await apiRequest<{ liveLink: LiveLinkSource }>('/api/live-links', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          sourceType,
          url: url.trim(),
          updateMode,
          autoSyncEnabled,
          intervalMinutes,
        }),
      });
      setLinks((prev) => [res.liveLink, ...prev]);
      setName('');
      setUrl('');
      setShowAdd(false);
      onNotify(
        bn
          ? `"${res.liveLink.name}" রিয়েল-টাইম লিংক যুক্ত হয়েছে!`
          : `"${res.liveLink.name}" added as a live sync link!`,
        'success'
      );
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save link.');
    } finally {
      setSaving(false);
    }
  };

  const handleSyncNow = async (link: LiveLinkSource) => {
    if (!isAdmin) return;
    setSyncingId(link.id);
    try {
      const res = await apiRequest<{
        liveLink: LiveLinkSource;
        summary: string;
      }>(`/api/live-links/${link.id}/sync`, {
        method: 'POST',
      });
      setLinks((prev) => prev.map((it) => (it.id === res.liveLink.id ? res.liveLink : it)));
      onNotify(
        bn
          ? `"${link.name}" সিঙ্ক সম্পন্ন: ${res.summary}`
          : `"${link.name}" synced: ${res.summary}`,
        'success'
      );
      await onSynced();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sync failed.';
      onNotify(msg, 'error');
      await loadLinks();
    } finally {
      setSyncingId(null);
    }
  };

  const handlePatch = async (link: LiveLinkSource, patch: Partial<LiveLinkSource>) => {
    if (!isAdmin) return;
    setBusyId(link.id);
    try {
      const res = await apiRequest<{ liveLink: LiveLinkSource }>(`/api/live-links/${link.id}`, {
        method: 'PUT',
        body: JSON.stringify(patch),
      });
      setLinks((prev) => prev.map((it) => (it.id === res.liveLink.id ? res.liveLink : it)));
      onNotify(
        bn ? 'অটো-সিঙ্ক সেটিংস আপডেট হয়েছে।' : 'Live link settings updated.',
        'info'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Update failed.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (link: LiveLinkSource) => {
    if (!isAdmin) return;
    setBusyId(link.id);
    try {
      await apiRequest(`/api/live-links/${link.id}`, { method: 'DELETE' });
      setLinks((prev) => prev.filter((it) => it.id !== link.id));
      onNotify(
        bn ? `"${link.name}" লিংক মুছে ফেলা হয়েছে।` : `"${link.name}" removed.`,
        'success'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Delete failed.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const activeAutoCount = links.filter((l) => l.autoSyncEnabled).length;

  return (
    <section className="rounded-3xl bg-white dark:bg-[#121E19] border border-[#16804A]/25 dark:border-emerald-500/25 p-5 sm:p-6 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#172B24]/8 dark:border-[#23372F]">
        <div>
          <h3 className="text-base font-semibold flex items-center gap-2 text-[#103D2B] dark:text-emerald-300">
            <Zap className="h-4.5 w-4.5 text-[#16804A]" />
            {bn
              ? 'রিয়েল-টাইম লিংক সিঙ্ক (Meta Ads / Sheet / Drive — Auto + Manual)'
              : 'Real-Time Link Sync (Meta Ads / Sheet / Drive — Auto + Manual)'}
          </h3>
          <p className="text-xs text-[#5B6F67] dark:text-[#9EB3AA] mt-0.5">
            {bn
              ? 'লিংক একবার সেভ করলে নির্ধারিত সময় পরপর অটো আপডেট হবে এবং চাইলে যেকোনো সময় "Sync Now" দিয়ে ম্যানুয়াল আপডেটও করা যাবে।'
              : 'Save any live HTTPS link once — auto-updates on schedule and refreshes manually anytime with Sync Now.'}
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <span className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg bg-[#16804A]/10 text-[#103D2B] dark:text-emerald-300 text-[11px] font-semibold">
            <ShieldCheck className="h-3.5 w-3.5 text-[#16804A]" />
            {bn
              ? `${toLocaleDigits(activeAutoCount, language)} অটো চালু`
              : `${activeAutoCount} Auto Active`}
          </span>
          {isAdmin && (
            <button
              type="button"
              onClick={() => {
                setShowAdd((v) => !v);
                setFormError(null);
              }}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-[#103D2B] text-white dark:bg-[#16804A] hover:bg-[#0B2A1E] text-xs font-semibold cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              {bn ? 'নতুন লাইভ লিংক' : 'Add Live Link'}
            </button>
          )}
        </div>
      </div>

      {/* Helpful Meta Ads Connection Note */}
      <div className="rounded-2xl bg-[#F5F7F6] dark:bg-[#1B2B24] px-4 py-3 flex items-start gap-2.5 text-xs text-[#395047] dark:text-[#C5D5CE]">
        <Info className="h-4 w-4 text-[#16804A] shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          {bn ? (
            <>
              <strong>Meta Ads লাইভ যুক্ত করার নিয়ম:</strong> Meta Ads Manager থেকে আপনার ক্যাম্পেইন রিপোর্টটি Google Sheet-এ এক্সপোর্ট/সিডিউল করে শেয়ার লিংক (<em>Anyone with the link can view</em>) এখানে বসান—অথবা সরাসরি যেকোনো HTTPS CSV / JSON ফিড লিংক দিন। সিস্টেম নিজেই নির্দিষ্ট সময় পরপর অটো আপডেট করবে।
            </>
          ) : (
            <>
              <strong>Connecting Meta Ads live:</strong> Export or schedule your Meta Ads Manager report to a Google Sheet (shared as <em>Anyone with the link can view</em>) and paste that link here, or use any direct HTTPS CSV/JSON feed URL. Both automatic background sync and manual 1-tap Sync Now work seamlessly.
            </>
          )}
        </p>
      </div>

      {/* Add Live Link Form (Admin) */}
      {isAdmin && showAdd && (
        <form
          onSubmit={handleAdd}
          className="rounded-2xl border border-[#16804A]/25 bg-[#16804A]/[0.04] dark:bg-emerald-500/[0.06] p-4 space-y-3.5"
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <label className="space-y-1 text-xs font-semibold">
              <span className="text-[#5B6F67] dark:text-[#9EB3AA]">
                {bn ? 'লিংকের নাম' : 'Link Name'}
              </span>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={bn ? 'যেমন: Meta Ads Live Boost Sheet' : 'e.g. Meta Ads Live Boost Sheet'}
                className="w-full h-10 px-3.5 rounded-xl bg-white dark:bg-[#121E19] border border-[#172B24]/10 dark:border-[#23372F] text-sm font-medium outline-none focus:border-[#16804A]"
              />
            </label>

            <label className="space-y-1 text-xs font-semibold">
              <span className="text-[#5B6F67] dark:text-[#9EB3AA]">
                {bn ? 'সোর্সের ধরন' : 'Source Type'}
              </span>
              <select
                value={sourceType}
                onChange={(e) => setSourceType(e.target.value as LiveLinkSourceType)}
                className="w-full h-10 px-3 rounded-xl bg-white dark:bg-[#121E19] border border-[#172B24]/10 dark:border-[#23372F] text-sm font-medium outline-none focus:border-[#16804A]"
              >
                {(Object.keys(SOURCE_LABELS) as LiveLinkSourceType[]).map((key) => (
                  <option key={key} value={key}>
                    {bn ? SOURCE_LABELS[key].bn : SOURCE_LABELS[key].en}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="block space-y-1 text-xs font-semibold">
            <span className="text-[#5B6F67] dark:text-[#9EB3AA]">
              {bn ? 'নিরাপদ HTTPS লিংক' : 'Secure HTTPS URL'}
            </span>
            <input
              type="url"
              required
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://docs.google.com/spreadsheets/d/... or https://.../meta-ads.csv"
              className="w-full h-10 px-3.5 rounded-xl bg-white dark:bg-[#121E19] border border-[#172B24]/10 dark:border-[#23372F] text-sm font-medium outline-none focus:border-[#16804A]"
            />
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
            <label className="space-y-1 text-xs font-semibold">
              <span className="text-[#5B6F67] dark:text-[#9EB3AA]">
                {bn ? 'আপডেট পদ্ধতি' : 'Update Mode'}
              </span>
              <select
                value={updateMode}
                onChange={(e) => setUpdateMode(e.target.value as 'merge' | 'replace')}
                className="w-full h-10 px-3 rounded-xl bg-white dark:bg-[#121E19] border border-[#172B24]/10 dark:border-[#23372F] text-xs font-semibold outline-none focus:border-[#16804A]"
              >
                <option value="merge">
                  {bn ? 'Merge (আগের ডাটার সাথে আপডেট)' : 'Merge (Update Existing)'}
                </option>
                <option value="replace">
                  {bn ? 'Replace (নতুন করে প্রতিস্থাপন + ব্যাকআপ)' : 'Replace (Fresh + Auto Backup)'}
                </option>
              </select>
            </label>

            <label className="space-y-1 text-xs font-semibold">
              <span className="text-[#5B6F67] dark:text-[#9EB3AA]">
                {bn ? 'অটো সিঙ্ক বিরতি' : 'Auto-Sync Interval'}
              </span>
              <select
                value={intervalMinutes}
                onChange={(e) => setIntervalMinutes(Number(e.target.value) as 5 | 15 | 30 | 60)}
                className="w-full h-10 px-3 rounded-xl bg-white dark:bg-[#121E19] border border-[#172B24]/10 dark:border-[#23372F] text-xs font-semibold outline-none focus:border-[#16804A]"
              >
                <option value={5}>{bn ? 'প্রতি ৫ মিনিটে' : 'Every 5 min'}</option>
                <option value={15}>{bn ? 'প্রতি ১৫ মিনিটে' : 'Every 15 min'}</option>
                <option value={30}>{bn ? 'প্রতি ৩০ মিনিটে' : 'Every 30 min'}</option>
                <option value={60}>{bn ? 'প্রতি ১ ঘণ্টায়' : 'Every 60 min'}</option>
              </select>
            </label>

            <label className="inline-flex items-center gap-2 pt-4 text-xs font-semibold cursor-pointer select-none">
              <input
                type="checkbox"
                checked={autoSyncEnabled}
                onChange={(e) => setAutoSyncEnabled(e.target.checked)}
                className="h-4.5 w-4.5 accent-[#16804A]"
              />
              <span>{bn ? 'অটো সিঙ্ক চালু রাখুন' : 'Enable Auto-Sync'}</span>
            </label>
          </div>

          {formError && (
            <div className="flex items-start gap-2 rounded-xl bg-[#D92332]/10 text-[#D92332] dark:text-rose-300 px-3.5 py-2.5 text-xs font-medium">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAdd(false)}
              className="h-9 px-4 rounded-xl bg-white dark:bg-[#121E19] border border-[#172B24]/10 text-xs font-semibold cursor-pointer"
            >
              {bn ? 'বাতিল' : 'Cancel'}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 h-9 px-5 rounded-xl bg-[#16804A] text-white hover:bg-[#103D2B] text-xs font-bold cursor-pointer disabled:opacity-60"
            >
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Link2 className="h-3.5 w-3.5" />}
              {bn ? 'লিংক সংরক্ষণ করুন' : 'Save Live Link'}
            </button>
          </div>
        </form>
      )}

      {/* Saved Links List */}
      {loading ? (
        <div className="py-6 text-center text-xs text-[#6B7F77]">
          <Loader2 className="h-4 w-4 animate-spin inline mr-1.5" />
          {bn ? 'লোড হচ্ছে...' : 'Loading live links...'}
        </div>
      ) : links.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#172B24]/15 dark:border-[#2B4339] py-7 px-4 text-center text-xs text-[#5B6F67] dark:text-[#9EB3AA]">
          {bn
            ? 'এখনো কোনো রিয়েল-টাইম লিংক যুক্ত করা হয়নি। Meta Ads / Google Sheet / CSV লিংক যুক্ত করতে উপরের "নতুন লাইভ লিংক" বাটনে ক্লিক করুন।'
            : 'No live links connected yet. Click "Add Live Link" above to connect a Meta Ads report Sheet, Google Drive file, or CSV/JSON HTTPS feed.'}
        </div>
      ) : (
        <div className="space-y-3">
          {links.map((link) => {
            const isSyncing = syncingId === link.id;
            const isBusy = busyId === link.id;
            return (
              <div
                key={link.id}
                className="rounded-2xl border border-[#172B24]/10 dark:border-[#23372F] bg-[#F5F7F6]/65 dark:bg-[#1B2B24]/55 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-sm">{link.name}</span>
                    <span className="px-2 py-0.5 rounded-md bg-[#103D2B]/10 dark:bg-white/10 text-[10px] font-semibold">
                      {bn ? SOURCE_LABELS[link.sourceType]?.bn : SOURCE_LABELS[link.sourceType]?.en}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-[#D99A22]/15 text-[#8F6412] dark:text-amber-200 text-[10px] font-semibold uppercase">
                      {link.updateMode}
                    </span>
                    {link.lastSyncStatus === 'ok' && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#16804A] dark:text-emerald-300">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {bn ? 'সিঙ্ক OK' : 'Synced'}
                      </span>
                    )}
                    {link.lastSyncStatus === 'error' && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#D92332] dark:text-rose-300">
                        <AlertTriangle className="h-3.5 w-3.5" />
                        {bn ? 'ত্রুটি' : 'Error'}
                      </span>
                    )}
                    {link.lastSyncStatus === 'idle' && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#6B7F77]">
                        <Clock className="h-3.5 w-3.5" />
                        {bn ? 'অপেক্ষমাণ' : 'Pending'}
                      </span>
                    )}
                  </div>

                  <div className="text-[11px] text-[#5B6F67] dark:text-[#9EB3AA] truncate font-mono">
                    {link.url}
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[#5B6F67] dark:text-[#9EB3AA]">
                    <span>
                      {bn ? 'সর্বশেষ সিঙ্ক:' : 'Last sync:'}{' '}
                      <strong className="text-[#172B24] dark:text-[#EDF3F0] tabular-nums">
                        {link.lastSyncAt ? formatDateTime(link.lastSyncAt, language) : bn ? 'এখনো হয়নি' : 'Never'}
                      </strong>
                    </span>
                    {link.lastSyncSummary && <span>{link.lastSyncSummary}</span>}
                    {link.lastSyncError && (
                      <span className="text-[#D92332] dark:text-rose-300 font-medium">
                        {link.lastSyncError}
                      </span>
                    )}
                  </div>
                </div>

                {isAdmin && (
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <label className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl bg-white dark:bg-[#121E19] border border-[#172B24]/10 dark:border-[#23372F] text-xs font-semibold cursor-pointer select-none">
                      <input
                        type="checkbox"
                        disabled={isBusy}
                        checked={link.autoSyncEnabled}
                        onChange={(e) => handlePatch(link, { autoSyncEnabled: e.target.checked })}
                        className="h-3.5 w-3.5 accent-[#16804A]"
                      />
                      <span>{bn ? 'Auto' : 'Auto'}</span>
                    </label>

                    <select
                      disabled={isBusy}
                      value={link.intervalMinutes}
                      onChange={(e) =>
                        handlePatch(link, {
                          intervalMinutes: Number(e.target.value) as 5 | 15 | 30 | 60,
                        })
                      }
                      aria-label={bn ? 'সিঙ্ক বিরতি' : 'Sync interval'}
                      className="h-9 px-2.5 rounded-xl bg-white dark:bg-[#121E19] border border-[#172B24]/10 dark:border-[#23372F] text-xs font-semibold outline-none cursor-pointer"
                    >
                      <option value={5}>{toLocaleDigits('5', language)}m</option>
                      <option value={15}>{toLocaleDigits('15', language)}m</option>
                      <option value={30}>{toLocaleDigits('30', language)}m</option>
                      <option value={60}>{toLocaleDigits('60', language)}m</option>
                    </select>

                    <button
                      type="button"
                      disabled={isSyncing}
                      onClick={() => handleSyncNow(link)}
                      className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-[#103D2B] text-white dark:bg-[#16804A] hover:bg-[#0B2A1E] text-xs font-semibold cursor-pointer disabled:opacity-60"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                      {isSyncing ? (bn ? 'সিঙ্ক হচ্ছে...' : 'Syncing...') : bn ? 'এখন সিঙ্ক করুন' : 'Sync Now'}
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleDelete(link)}
                      aria-label={bn ? 'লিংক মুছুন' : 'Delete link'}
                      className="h-9 w-9 rounded-xl border border-[#D92332]/25 text-[#D92332] hover:bg-[#D92332]/10 flex items-center justify-center cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
