import React, { useEffect, useState } from 'react';
import { Calculator, Save, Plus, Trash2, RotateCcw, Lock, ArrowLeftRight, Globe2 } from 'lucide-react';
import type { CalculatorLogItem, FinancialSettings, Language } from '../types/gsh';
import { getCopy } from '../lib/i18n';
import { formatBdt, formatDateShort, formatUsd, toLocaleDigits } from '../lib/format';
import { addDaysIso, calculateDollarRateBreakdown, round2 } from '../lib/calculations';
import { apiRequest } from '../lib/api';
import { CURRENCIES, DEFAULT_CURRENCY_RATES } from '../lib/currencies';

interface DollarCalculatorViewProps {
  settings: FinancialSettings;
  calculatorLogs: CalculatorLogItem[];
  language: Language;
  isAdmin: boolean;
  onSettingsUpdated: (settings: FinancialSettings) => void;
  onLogsChanged: (logs: CalculatorLogItem[]) => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

export function DollarCalculatorView({
  settings,
  calculatorLogs,
  language,
  isAdmin,
  onSettingsUpdated,
  onLogsChanged,
  onNotify,
}: DollarCalculatorViewProps) {
  const t = getCopy(language);
  const c = t.calculator;

  const [activeTab, setActiveTab] = useState<'boost' | 'currency'>('boost');

  // Rate & Base Settings (editable preview for everyone; saveable globally only by Admin)
  const [mainDollarRate, setMainDollarRate] = useState(settings.mainDollarRate);
  const [vatRatePercent, setVatRatePercent] = useState(settings.vatRatePercent);
  const [taxRatePercent, setTaxRatePercent] = useState(settings.taxRatePercent);
  const [useCalculatedRate, setUseCalculatedRate] = useState(settings.useCalculatedRate);
  const [manualRate, setManualRate] = useState(settings.usdToBdtRate);
  const [baseTakaInput, setBaseTakaInput] = useState(settings.baseTakaInput);
  const [savingRate, setSavingRate] = useState(false);

  // Any Currency Converter state
  const [convAmount, setConvAmount] = useState(100);
  const [fromCode, setFromCode] = useState('USD');
  const [toCode, setToCode] = useState('BDT');
  const [editRatesOpen, setEditRatesOpen] = useState(false);
  const [savingConvRates, setSavingConvRates] = useState(false);
  const [customRates, setCustomRates] = useState<Record<string, number>>(() => ({
    ...DEFAULT_CURRENCY_RATES,
    ...(settings.currencyRates || {}),
    USD: 1,
    BDT: settings.usdToBdtRate || settings.currencyRates?.BDT || DEFAULT_CURRENCY_RATES.BDT,
  }));

  // Quick Ad Calculator state
  const [adDays, setAdDays] = useState(7);
  const [startDate, setStartDate] = useState(new Date().toISOString().slice(0, 10));
  const [dollarForBoost, setDollarForBoost] = useState<number | null>(null);
  const [dollarCutUsd, setDollarCutUsd] = useState(10);

  // Instant Two-Way Dollar ($) ↔ Taka (৳) Converter state
  const [quickUsdStr, setQuickUsdStr] = useState<string>('21');
  const [quickBdtStr, setQuickBdtStr] = useState<string>('');
  const [quickLastEdited, setQuickLastEdited] = useState<'usd' | 'bdt'>('usd');

  // Multi-ad add row form (Admin)
  const [newRowName, setNewRowName] = useState('');
  const [newRowDays, setNewRowDays] = useState(7);
  const [newRowBaseTaka, setNewRowBaseTaka] = useState(settings.baseTakaInput || 3000);
  const [newRowStart, setNewRowStart] = useState(new Date().toISOString().slice(0, 10));
  const [addingRow, setAddingRow] = useState(false);
  const [savingQuickLog, setSavingQuickLog] = useState(false);

  useEffect(() => {
    setMainDollarRate(settings.mainDollarRate);
    setVatRatePercent(settings.vatRatePercent);
    setTaxRatePercent(settings.taxRatePercent);
    setUseCalculatedRate(settings.useCalculatedRate);
    setManualRate(settings.usdToBdtRate);
    setBaseTakaInput(settings.baseTakaInput);
    setCustomRates({
      ...DEFAULT_CURRENCY_RATES,
      ...(settings.currencyRates || {}),
      USD: 1,
      BDT: settings.usdToBdtRate || settings.currencyRates?.BDT || DEFAULT_CURRENCY_RATES.BDT,
    });
  }, [settings]);

  const { vatTaxAmount, totalRate: calcTotalRate } = calculateDollarRateBreakdown(
    mainDollarRate,
    vatRatePercent,
    taxRatePercent
  );
  const effectiveRate = useCalculatedRate ? calcTotalRate : manualRate > 0 ? manualRate : calcTotalRate;
  const baseDollarEq = effectiveRate > 0 ? round2(baseTakaInput / effectiveRate) : 0;

  const activeBoostDollar = dollarForBoost !== null ? dollarForBoost : baseDollarEq;
  const endDate = addDaysIso(startDate, Math.max(0, adDays));
  const totalBoostTaka = round2(activeBoostDollar * effectiveRate);
  const dailyDollar = adDays > 0 ? round2(activeBoostDollar / adDays) : 0;
  const dailyTaka = round2(dailyDollar * effectiveRate);
  const remainingDollar = round2(Math.max(0, activeBoostDollar - dollarCutUsd));
  const remainingTaka = round2(remainingDollar * effectiveRate);

  const parsedQuickUsd = Math.max(0, parseFloat(quickUsdStr) || 0);
  const parsedQuickBdt = Math.max(0, parseFloat(quickBdtStr) || 0);
  const instantUsd =
    quickLastEdited === 'usd'
      ? parsedQuickUsd
      : effectiveRate > 0
      ? round2(parsedQuickBdt / effectiveRate)
      : 0;
  const instantBdt =
    quickLastEdited === 'bdt'
      ? parsedQuickBdt
      : round2(parsedQuickUsd * effectiveRate);
  const instantBaseOnlyBdt = useCalculatedRate ? round2(instantUsd * mainDollarRate) : instantBdt;
  const instantVatTaxBdt = useCalculatedRate ? round2(instantBdt - instantBaseOnlyBdt) : 0;

  const displayQuickUsd = quickLastEdited === 'usd' ? quickUsdStr : instantUsd ? String(instantUsd) : '';
  const displayQuickBdt = quickLastEdited === 'bdt' ? quickBdtStr : instantBdt ? String(instantBdt) : '';

  const handleSaveGlobalRate = async () => {
    if (!isAdmin) return;
    setSavingRate(true);
    try {
      const nextRates = { ...customRates, USD: 1, BDT: effectiveRate };
      const res = await apiRequest<{ settings: FinancialSettings }>('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({
          ...settings,
          mainDollarRate,
          vatRatePercent,
          taxRatePercent,
          useCalculatedRate,
          usdToBdtRate: effectiveRate,
          baseTakaInput,
          currencyRates: nextRates,
        }),
      });
      onSettingsUpdated(res.settings);
      onNotify(t.toasts.settingsSaved, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : t.app.unableToLoad, 'error');
    } finally {
      setSavingRate(false);
    }
  };

  const handleSaveCurrencyRates = async () => {
    if (!isAdmin) return;
    setSavingConvRates(true);
    try {
      const sanitized: Record<string, number> = { ...DEFAULT_CURRENCY_RATES };
      for (const cur of CURRENCIES) {
        const val = Number(customRates[cur.code]);
        if (Number.isFinite(val) && val > 0) sanitized[cur.code] = val;
      }
      sanitized.USD = 1;
      const res = await apiRequest<{ settings: FinancialSettings }>('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({
          ...settings,
          usdToBdtRate: sanitized.BDT,
          currencyRates: sanitized,
        }),
      });
      onSettingsUpdated(res.settings);
      onNotify(c.ratesSavedToast, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : t.app.unableToLoad, 'error');
    } finally {
      setSavingConvRates(false);
    }
  };

  const handleResetCurrencyRates = () => {
    setCustomRates({
      ...DEFAULT_CURRENCY_RATES,
      USD: 1,
      BDT: effectiveRate || DEFAULT_CURRENCY_RATES.BDT,
    });
  };

  const fromMeta = CURRENCIES.find((m) => m.code === fromCode) || CURRENCIES[1];
  const toMeta = CURRENCIES.find((m) => m.code === toCode) || CURRENCIES[0];
  const fromRatePerUsd = fromCode === 'USD' ? 1 : customRates[fromCode] > 0 ? customRates[fromCode] : DEFAULT_CURRENCY_RATES[fromCode] || 1;
  const toRatePerUsd = toCode === 'USD' ? 1 : customRates[toCode] > 0 ? customRates[toCode] : DEFAULT_CURRENCY_RATES[toCode] || 1;
  const unitRate = toRatePerUsd / fromRatePerUsd;
  const convertedValue = Number.isFinite(convAmount) && convAmount >= 0 ? convAmount * unitRate : 0;

  const formatCurrencyAmount = (val: number) =>
    toLocaleDigits(
      val.toLocaleString('en-US', {
        minimumFractionDigits: val > 0 && val < 0.1 ? 4 : 2,
        maximumFractionDigits: val > 0 && val < 0.1 ? 4 : 2,
      }),
      language
    );

  const handleAddLogRow = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !newRowName.trim()) return;
    setAddingRow(true);
    try {
      const res = await apiRequest<{ item: CalculatorLogItem }>('/api/calculator-logs', {
        method: 'POST',
        body: JSON.stringify({
          campaignName: newRowName.trim(),
          adDays: newRowDays,
          startDate: newRowStart,
          baseTaka: newRowBaseTaka,
          rate: effectiveRate,
          dollarCutUsd: 0,
        }),
      });
      onLogsChanged([...calculatorLogs, res.item]);
      setNewRowName('');
      onNotify(c.savedToServer, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : t.app.unableToLoad, 'error');
    } finally {
      setAddingRow(false);
    }
  };

  const handleSaveQuickCalcToLog = async () => {
    if (!isAdmin) return;
    setSavingQuickLog(true);
    try {
      const label =
        language === 'bn'
          ? `কুইক ক্যালক (${toLocaleDigits(adDays, language)} দিন)`
          : `Quick Calc ${adDays}d (${formatDateShort(startDate, 'en')})`;
      const res = await apiRequest<{ item: CalculatorLogItem }>('/api/calculator-logs', {
        method: 'POST',
        body: JSON.stringify({
          campaignName: label,
          adDays,
          startDate,
          baseTaka: totalBoostTaka,
          dollarOverride: activeBoostDollar,
          rate: effectiveRate,
          dollarCutUsd,
        }),
      });
      onLogsChanged([...calculatorLogs, res.item]);
      onNotify(c.savedToServer, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : t.app.unableToLoad, 'error');
    } finally {
      setSavingQuickLog(false);
    }
  };

  const handleDeleteLogRow = async (id: string) => {
    if (!isAdmin) return;
    try {
      await apiRequest(`/api/calculator-logs/${id}`, { method: 'DELETE' });
      onLogsChanged(calculatorLogs.filter((row) => row.id !== id));
      onNotify(c.deletedFromServer, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : t.app.unableToLoad, 'error');
    }
  };

  const inputCls =
    'h-10 px-3 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] border border-transparent focus:border-[#16804A] text-sm font-medium tabular-nums outline-none w-full';

  return (
    <div className="gsh-page-enter space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight">{c.title}</h2>
          <p className="mt-1 text-sm text-[#5B6F67] dark:text-[#9EB3AA]">{c.subtitle}</p>
        </div>
        <div className="text-xs font-semibold text-[#103D2B] dark:text-emerald-300 tabular-nums px-3.5 py-2 rounded-xl bg-[#103D2B]/8 dark:bg-[#16804A]/20 self-start sm:self-auto">
          {toLocaleDigits(`$1 = ৳${effectiveRate.toFixed(2)}`, language)}
        </div>
      </div>

      {/* Mode Switcher Tabs */}
      <div className="inline-flex p-1 rounded-2xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] gap-1">
        <button
          type="button"
          onClick={() => setActiveTab('boost')}
          className={`inline-flex items-center gap-2 h-10 px-4 rounded-xl text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
            activeTab === 'boost'
              ? 'bg-[#103D2B] text-white dark:bg-[#16804A]'
              : 'text-[#5B6F67] dark:text-[#9EB3AA] hover:bg-[#F5F7F6] dark:hover:bg-[#1B2B24]'
          }`}
        >
          <Calculator className="h-4 w-4" />
          {c.tabBoostCalc}
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('currency')}
          className={`inline-flex items-center gap-2 h-10 px-4 rounded-xl text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
            activeTab === 'currency'
              ? 'bg-[#103D2B] text-white dark:bg-[#16804A]'
              : 'text-[#5B6F67] dark:text-[#9EB3AA] hover:bg-[#F5F7F6] dark:hover:bg-[#1B2B24]'
          }`}
        >
          <Globe2 className="h-4 w-4" />
          {c.tabAnyCurrency}
        </button>
      </div>

      {activeTab === 'currency' ? (
        <div className="space-y-5">
          <section className="rounded-3xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] p-5 sm:p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#172B24]/7 dark:border-[#23372F]">
              <div>
                <h3 className="text-base font-semibold flex items-center gap-2">
                  <Globe2 className="h-5 w-5 text-[#16804A]" />
                  {c.anyCurrencyTitle}
                </h3>
                <p className="text-xs text-[#5B6F67] dark:text-[#9EB3AA] mt-0.5">{c.anyCurrencySub}</p>
              </div>
              <button
                type="button"
                onClick={() => setEditRatesOpen((v) => !v)}
                className="self-start sm:self-auto inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] text-xs font-semibold hover:bg-[#103D2B]/10 cursor-pointer"
              >
                {c.customRateToggle}
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
              <label className="md:col-span-3 space-y-1.5 text-xs font-medium">
                <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{c.amountLabel}</span>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={convAmount}
                  onChange={(e) => setConvAmount(Math.max(0, Number(e.target.value) || 0))}
                  className="h-12 px-4 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] border border-transparent focus:border-[#16804A] text-base font-bold tabular-nums outline-none w-full"
                />
              </label>

              <label className="md:col-span-4 space-y-1.5 text-xs font-medium">
                <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{c.fromLabel}</span>
                <select
                  value={fromCode}
                  onChange={(e) => setFromCode(e.target.value)}
                  className="h-12 px-3 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] border border-transparent focus:border-[#16804A] text-sm font-semibold outline-none w-full"
                >
                  {CURRENCIES.map((cur) => (
                    <option key={cur.code} value={cur.code}>
                      {cur.code} ({cur.symbol}) — {language === 'bn' ? cur.nameBn : cur.nameEn}
                    </option>
                  ))}
                </select>
              </label>

              <div className="md:col-span-1 flex justify-center">
                <button
                  type="button"
                  onClick={() => {
                    setFromCode(toCode);
                    setToCode(fromCode);
                  }}
                  aria-label={c.swapLabel}
                  title={c.swapLabel}
                  className="h-12 w-12 rounded-xl bg-[#103D2B] text-white dark:bg-[#16804A] hover:bg-[#0B2A1E] flex items-center justify-center cursor-pointer transition-colors"
                >
                  <ArrowLeftRight className="h-4 w-4" />
                </button>
              </div>

              <label className="md:col-span-4 space-y-1.5 text-xs font-medium">
                <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{c.toLabel}</span>
                <select
                  value={toCode}
                  onChange={(e) => setToCode(e.target.value)}
                  className="h-12 px-3 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] border border-transparent focus:border-[#16804A] text-sm font-semibold outline-none w-full"
                >
                  {CURRENCIES.map((cur) => (
                    <option key={cur.code} value={cur.code}>
                      {cur.code} ({cur.symbol}) — {language === 'bn' ? cur.nameBn : cur.nameEn}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {/* Converted Result Banner */}
            <div className="rounded-3xl bg-[#103D2B] text-white p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="text-xs font-medium text-emerald-100/80">{c.convertedLabel}</div>
                <div className="mt-1.5 text-3xl sm:text-4xl font-bold tabular-nums tracking-tight">
                  {toMeta.symbol} {formatCurrencyAmount(convertedValue)}
                </div>
                <div className="mt-1 text-xs text-emerald-100/80 tabular-nums">
                  {fromMeta.symbol} {formatCurrencyAmount(convAmount)} {fromCode} = {toMeta.symbol}{' '}
                  {formatCurrencyAmount(convertedValue)} {toCode}
                </div>
              </div>
              <div className="rounded-2xl bg-white/10 px-4 py-3 text-right self-start sm:self-auto">
                <div className="text-[11px] text-emerald-100/80">{c.ratePerUsdLabel}</div>
                <div className="mt-1 text-sm font-semibold tabular-nums">
                  1 {fromCode} = {toLocaleDigits(unitRate.toFixed(unitRate < 0.1 ? 4 : 3), language)} {toCode}
                </div>
              </div>
            </div>

            {/* Custom editable rates table */}
            {editRatesOpen && (
              <div className="rounded-2xl bg-[#F5F7F6] dark:bg-[#1B2B24] p-4 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-semibold">{c.customRateToggle} ({c.ratePerUsdLabel})</div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleResetCurrencyRates}
                      className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl bg-white dark:bg-[#121E19] text-xs font-semibold cursor-pointer"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      {c.resetRatesBtn}
                    </button>
                    {isAdmin && (
                      <button
                        type="button"
                        disabled={savingConvRates}
                        onClick={handleSaveCurrencyRates}
                        className="inline-flex items-center gap-1.5 h-9 px-4 rounded-xl bg-[#103D2B] text-white dark:bg-[#16804A] text-xs font-semibold cursor-pointer disabled:opacity-60"
                      >
                        <Save className="h-3.5 w-3.5" />
                        {savingConvRates ? t.common.saving : c.saveRatesBtn}
                      </button>
                    )}
                  </div>
                </div>
                {!isAdmin && (
                  <div className="flex items-start gap-2 text-xs text-[#5B6F67] dark:text-[#9EB3AA]">
                    <Lock className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                    <span>{c.viewerRateHint}</span>
                  </div>
                )}
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
                  {CURRENCIES.filter((cur) => cur.code !== 'USD').map((cur) => (
                    <label key={cur.code} className="space-y-1 text-xs font-medium">
                      <span className="text-[#5B6F67] dark:text-[#9EB3AA]">
                        {cur.code} ({cur.symbol})
                      </span>
                      <input
                        type="number"
                        step="0.01"
                        min="0.0001"
                        value={customRates[cur.code] ?? DEFAULT_CURRENCY_RATES[cur.code]}
                        onChange={(e) =>
                          setCustomRates((prev) => ({
                            ...prev,
                            [cur.code]: Math.max(0.0001, Number(e.target.value) || 0.0001),
                          }))
                        }
                        className="h-9 px-2.5 rounded-xl bg-white dark:bg-[#121E19] text-xs font-semibold tabular-nums outline-none border border-transparent focus:border-[#16804A] w-full"
                      />
                    </label>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* Popular Currency Rates Grid */}
          <section className="rounded-3xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] p-5 sm:p-6 space-y-4">
            <h3 className="text-base font-semibold">{c.quickRatesTitle}</h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              {CURRENCIES.filter((cur) => cur.code !== 'USD').map((cur) => {
                const rateVal = customRates[cur.code] ?? DEFAULT_CURRENCY_RATES[cur.code];
                const isSelected = toCode === cur.code;
                return (
                  <button
                    key={cur.code}
                    type="button"
                    onClick={() => setToCode(cur.code)}
                    className={`rounded-2xl p-3.5 text-left transition-colors cursor-pointer border ${
                      isSelected
                        ? 'bg-[#16804A]/12 border-[#16804A]/40 dark:bg-emerald-500/15'
                        : 'bg-[#F5F7F6] dark:bg-[#1B2B24] border-transparent hover:border-[#16804A]/30'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs font-bold">
                      <span>{cur.code}</span>
                      <span className="text-[#16804A] dark:text-emerald-300">{cur.symbol}</span>
                    </div>
                    <div className="mt-1 text-base font-bold tabular-nums">
                      {toLocaleDigits(rateVal.toFixed(2), language)}
                    </div>
                    <div className="mt-0.5 text-[10px] text-[#6B7F77] dark:text-[#8DA39A] truncate">
                      {language === 'bn' ? cur.nameBn : cur.nameEn}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        </div>
      ) : (
        <>
      {/* Instant Dollar ($) ↔ Taka (৳) Calculator */}
      <section className="rounded-3xl bg-white dark:bg-[#121E19] border border-[#16804A]/25 dark:border-emerald-500/25 p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#172B24]/7 dark:border-[#23372F]">
          <div>
            <h3 className="text-base font-semibold flex items-center gap-2 text-[#103D2B] dark:text-emerald-300">
              <ArrowLeftRight className="h-4.5 w-4.5 text-[#16804A]" />
              {language === 'bn'
                ? 'ডলার ($) → টাকা (৳) তাৎক্ষণিক হিসাব'
                : 'Instant Dollar ($) ↔ Taka (৳) Calculator'}
            </h3>
            <p className="text-xs text-[#5B6F67] dark:text-[#9EB3AA] mt-0.5 tabular-nums">
              {language === 'bn'
                ? `ডলার বা টাকার পরিমাণ লিখলেই সাথে সাথে হিসাব হবে · বর্তমান রেট: $1 = ৳${toLocaleDigits(effectiveRate.toFixed(2), language)}`
                : `Type either Dollar or Taka to convert instantly · Live rate: $1 = ৳${effectiveRate.toFixed(2)}`}
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {[5, 10, 20, 21, 50, 100].map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => {
                  setQuickLastEdited('usd');
                  setQuickUsdStr(String(preset));
                }}
                className={`h-8 px-2.5 rounded-lg text-xs font-semibold tabular-nums cursor-pointer transition-colors ${
                  quickLastEdited === 'usd' && parsedQuickUsd === preset
                    ? 'bg-[#103D2B] text-white dark:bg-[#16804A]'
                    : 'bg-[#F5F7F6] dark:bg-[#1B2B24] text-[#395047] dark:text-[#C5D5CE] hover:bg-[#16804A]/15'
                }`}
              >
                ${toLocaleDigits(preset, language)}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
          <label className="md:col-span-4 space-y-1.5 text-xs font-semibold">
            <span className="text-[#5B6F67] dark:text-[#9EB3AA]">
              {language === 'bn' ? 'ডলার লিখুন ($ USD)' : 'Enter Dollar ($ USD)'}
            </span>
            <div className="relative">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-base font-bold text-[#103D2B] dark:text-emerald-300">
                $
              </span>
              <input
                type="number"
                step="any"
                min="0"
                inputMode="decimal"
                placeholder="0.00"
                value={displayQuickUsd}
                onChange={(e) => {
                  setQuickLastEdited('usd');
                  setQuickUsdStr(e.target.value);
                }}
                className="w-full h-13 pl-8 pr-4 rounded-2xl bg-[#D99A22]/12 dark:bg-amber-500/15 border border-[#D99A22]/35 focus:border-[#D99A22] text-lg font-bold tabular-nums outline-none"
              />
            </div>
          </label>

          <div className="md:col-span-1 flex justify-center pt-0 md:pt-5">
            <button
              type="button"
              onClick={() => {
                if (quickLastEdited === 'usd') {
                  setQuickLastEdited('bdt');
                  setQuickBdtStr(instantBdt ? String(instantBdt) : '');
                } else {
                  setQuickLastEdited('usd');
                  setQuickUsdStr(instantUsd ? String(instantUsd) : '');
                }
              }}
              aria-label={c.swapLabel}
              className="h-10 w-10 rounded-full bg-[#103D2B]/10 dark:bg-[#16804A]/20 text-[#103D2B] dark:text-emerald-300 flex items-center justify-center hover:bg-[#103D2B]/20 cursor-pointer"
            >
              <ArrowLeftRight className="h-4 w-4" />
            </button>
          </div>

          <label className="md:col-span-4 space-y-1.5 text-xs font-semibold">
            <span className="text-[#5B6F67] dark:text-[#9EB3AA]">
              {language === 'bn' ? 'মোট টাকা (৳ BDT)' : 'Total Taka (৳ BDT)'}
            </span>
            <div className="relative">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-base font-bold text-[#16804A] dark:text-emerald-300">
                ৳
              </span>
              <input
                type="number"
                step="any"
                min="0"
                inputMode="decimal"
                placeholder="0.00"
                value={displayQuickBdt}
                onChange={(e) => {
                  setQuickLastEdited('bdt');
                  setQuickBdtStr(e.target.value);
                }}
                className="w-full h-13 pl-8 pr-4 rounded-2xl bg-[#16804A]/10 dark:bg-emerald-500/15 border border-[#16804A]/35 focus:border-[#16804A] text-lg font-bold tabular-nums outline-none"
              />
            </div>
          </label>

          <div className="md:col-span-3 md:pt-5">
            <button
              type="button"
              onClick={() => {
                setDollarForBoost(instantUsd);
                onNotify(
                  language === 'bn'
                    ? `${formatUsd(instantUsd, language, false, true)} বুস্ট ক্যালকুলেটরে বসানো হয়েছে`
                    : `${formatUsd(instantUsd, 'en', false, true)} applied to Boost Calculator`,
                  'info'
                );
              }}
              className="w-full h-13 px-4 rounded-2xl bg-[#103D2B] text-white dark:bg-[#16804A] hover:bg-[#0B2A1E] text-xs font-bold cursor-pointer transition-colors"
            >
              {language === 'bn' ? 'বুস্ট হিসাবে বসান' : 'Use in Boost Calc'}
            </button>
          </div>
        </div>

        <div className="rounded-2xl bg-[#103D2B] text-white px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="text-[11px] text-emerald-100/80">
              {language === 'bn' ? 'চূড়ান্ত হিসাব (রেটসহ)' : 'Final Result (with active rate)'}
            </div>
            <div className="mt-0.5 text-2xl sm:text-3xl font-bold tabular-nums">
              {formatUsd(instantUsd, language, false, true)} = {formatBdt(instantBdt, language, false, true)}
            </div>
          </div>
          {useCalculatedRate && (
            <div className="text-xs text-emerald-100/90 tabular-nums space-y-0.5 sm:text-right">
              <div>
                {language === 'bn' ? 'মূল রেট' : 'Base'}: {formatBdt(instantBaseOnlyBdt, language, false, true)}
              </div>
              <div>
                {language === 'bn' ? 'ভ্যাট + ট্যাক্স' : 'VAT + Tax'} (
                {toLocaleDigits((vatRatePercent + taxRatePercent).toFixed(1), language)}%):{' '}
                {formatBdt(instantVatTaxBdt, language, false, true)}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Main 2-column grid: Quick Ad Calculator + Rate Settings */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Quick Ad Calculator */}
        <section className="lg:col-span-7 rounded-3xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#172B24]/7 dark:border-[#23372F]">
            <div className="flex items-center gap-2.5">
              <Calculator className="h-5 w-5 text-[#16804A]" />
              <h3 className="text-base font-semibold">{c.quickCalcTitle}</h3>
            </div>
            {dollarForBoost !== null && (
              <button
                type="button"
                onClick={() => setDollarForBoost(null)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#16804A] hover:underline cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                {c.useBaseBtn}
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="space-y-1.5 text-xs font-medium">
              <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{c.adDaysLabel}</span>
              <input
                type="number"
                min={1}
                max={365}
                value={adDays}
                onChange={(e) => setAdDays(Math.max(1, Number(e.target.value) || 1))}
                className={inputCls}
              />
            </label>

            <label className="space-y-1.5 text-xs font-medium">
              <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{c.startDateLabel}</span>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className={inputCls}
              />
            </label>

            <div className="rounded-2xl bg-[#F5F7F6] dark:bg-[#1B2B24] px-4 py-3">
              <div className="text-[11px] text-[#5B6F67] dark:text-[#9EB3AA]">{c.endDateLabel}</div>
              <div className="mt-1 text-base font-semibold tabular-nums">
                {formatDateShort(endDate, language)}
              </div>
            </div>

            <label className="space-y-1.5 text-xs font-medium">
              <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{c.dollarForBoostLabel}</span>
              <input
                type="number"
                step="0.01"
                min="0"
                value={activeBoostDollar}
                onChange={(e) => setDollarForBoost(Math.max(0, Number(e.target.value) || 0))}
                className="h-10 px-3 rounded-xl bg-[#D99A22]/12 dark:bg-amber-500/15 border border-[#D99A22]/30 focus:border-[#D99A22] text-sm font-semibold tabular-nums outline-none w-full"
              />
            </label>
          </div>

          {/* Calculated Readout Rows */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
            <div className="rounded-2xl bg-[#F5F7F6] dark:bg-[#1B2B24] p-4 flex items-center justify-between">
              <span className="text-xs text-[#5B6F67] dark:text-[#9EB3AA]">{c.effectiveRateLabel}</span>
              <span className="text-base font-semibold tabular-nums">
                {formatBdt(effectiveRate, language, false, true)}
              </span>
            </div>
            <div className="rounded-2xl bg-[#103D2B] text-white p-4 flex items-center justify-between">
              <span className="text-xs text-emerald-100/85">{c.totalBoostTakaLabel}</span>
              <span className="text-base font-bold tabular-nums">
                {formatBdt(totalBoostTaka, language, false, true)}
              </span>
            </div>
            <div className="rounded-2xl bg-[#16804A]/10 dark:bg-emerald-500/15 p-4 flex items-center justify-between">
              <span className="text-xs text-[#103D2B] dark:text-emerald-200">{c.dailyDollarLabel}</span>
              <span className="text-base font-semibold tabular-nums text-[#16804A] dark:text-emerald-300">
                {formatUsd(dailyDollar, language, false, true)}
              </span>
            </div>
            <div className="rounded-2xl bg-[#16804A]/10 dark:bg-emerald-500/15 p-4 flex items-center justify-between">
              <span className="text-xs text-[#103D2B] dark:text-emerald-200">{c.dailyTakaLabel}</span>
              <span className="text-base font-semibold tabular-nums text-[#16804A] dark:text-emerald-300">
                {formatBdt(dailyTaka, language, false, true)}
              </span>
            </div>
          </div>

          {/* Dollar Cut & Remaining */}
          <div className="pt-3 border-t border-[#172B24]/7 dark:border-[#23372F] grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <label className="space-y-1.5 text-xs font-medium">
              <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{c.dollarCutLabel}</span>
              <input
                type="number"
                step="0.01"
                min="0"
                value={dollarCutUsd}
                onChange={(e) => setDollarCutUsd(Math.max(0, Number(e.target.value) || 0))}
                className={inputCls}
              />
            </label>
            <div className="rounded-2xl bg-[#F5F7F6] dark:bg-[#1B2B24] p-3">
              <div className="text-[11px] text-[#5B6F67] dark:text-[#9EB3AA]">{c.remainingDollarLabel}</div>
              <div className="mt-0.5 text-lg font-semibold tabular-nums text-[#16804A] dark:text-emerald-300">
                {formatUsd(remainingDollar, language, false, true)}
              </div>
            </div>
            <div className="rounded-2xl bg-[#F5F7F6] dark:bg-[#1B2B24] p-3">
              <div className="text-[11px] text-[#5B6F67] dark:text-[#9EB3AA]">{c.remainingTakaLabel}</div>
              <div className="mt-0.5 text-lg font-semibold tabular-nums text-[#16804A] dark:text-emerald-300">
                {formatBdt(remainingTaka, language, false, true)}
              </div>
            </div>
          </div>

          {isAdmin && (
            <div className="pt-2 flex justify-end">
              <button
                type="button"
                disabled={savingQuickLog}
                onClick={handleSaveQuickCalcToLog}
                className="inline-flex items-center gap-2 h-10 px-4 rounded-xl bg-[#103D2B] text-white hover:bg-[#0B2A1E] dark:bg-[#16804A] dark:hover:bg-[#1F9A5B] text-xs font-semibold transition-colors disabled:opacity-60 cursor-pointer"
              >
                <Save className="h-4 w-4" />
                {savingQuickLog ? t.common.saving : c.saveToLogBtn}
              </button>
            </div>
          )}
        </section>

        {/* Rate & Base Settings Panel */}
        <section className="lg:col-span-5 rounded-3xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] p-5 sm:p-6 space-y-4">
          <h3 className="text-base font-semibold pb-3 border-b border-[#172B24]/7 dark:border-[#23372F]">
            {c.rateSettingsTitle}
          </h3>

          <label className="flex items-center gap-2.5 text-xs font-medium cursor-pointer">
            <input
              type="checkbox"
              checked={!useCalculatedRate}
              onChange={(e) => setUseCalculatedRate(!e.target.checked)}
              className="h-4 w-4 accent-[#16804A] rounded"
            />
            <span>{c.manualOverrideLabel}</span>
          </label>

          {useCalculatedRate ? (
            <div className="space-y-3">
              <label className="block space-y-1 text-xs font-medium">
                <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{c.mainRateLabel}</span>
                <input
                  type="number"
                  step="0.01"
                  min="1"
                  value={mainDollarRate}
                  onChange={(e) => setMainDollarRate(Number(e.target.value) || 0)}
                  className={inputCls}
                />
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1 text-xs font-medium">
                  <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{c.vatLabel}</span>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    value={vatRatePercent}
                    onChange={(e) => setVatRatePercent(Number(e.target.value) || 0)}
                    className="h-10 px-3 rounded-xl bg-[#D99A22]/12 dark:bg-amber-500/15 border border-[#D99A22]/30 text-sm font-semibold tabular-nums outline-none w-full"
                  />
                </label>
                <label className="block space-y-1 text-xs font-medium">
                  <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{c.taxLabel}</span>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    value={taxRatePercent}
                    onChange={(e) => setTaxRatePercent(Number(e.target.value) || 0)}
                    className="h-10 px-3 rounded-xl bg-[#D99A22]/12 dark:bg-amber-500/15 border border-[#D99A22]/30 text-sm font-semibold tabular-nums outline-none w-full"
                  />
                </label>
              </div>

              <div className="rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] px-4 py-2.5 flex items-center justify-between text-xs">
                <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{c.vatTaxAmountLabel}</span>
                <span className="font-semibold tabular-nums">
                  {formatBdt(vatTaxAmount, language, false, true)}
                </span>
              </div>
            </div>
          ) : (
            <label className="block space-y-1 text-xs font-medium">
              <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{c.manualRateInputLabel}</span>
              <input
                type="number"
                step="0.01"
                min="1"
                max="500"
                value={manualRate}
                onChange={(e) => setManualRate(Number(e.target.value) || 0)}
                className={inputCls}
              />
            </label>
          )}

          <div className="rounded-2xl bg-[#16804A]/12 dark:bg-emerald-500/20 px-4 py-3 flex items-center justify-between">
            <span className="text-xs font-semibold text-[#103D2B] dark:text-emerald-200">
              {c.totalRateLabel}
            </span>
            <span className="text-xl font-bold tabular-nums text-[#103D2B] dark:text-emerald-300">
              {formatBdt(effectiveRate, language, false, true)}
            </span>
          </div>

          <div className="pt-2 border-t border-[#172B24]/7 dark:border-[#23372F] space-y-3">
            <label className="block space-y-1 text-xs font-medium">
              <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{c.baseTakaLabel}</span>
              <input
                type="number"
                step="100"
                min="0"
                value={baseTakaInput}
                onChange={(e) => setBaseTakaInput(Number(e.target.value) || 0)}
                className={inputCls}
              />
            </label>
            <div className="rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] px-4 py-2.5 flex items-center justify-between text-xs">
              <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{c.baseDollarEqLabel}</span>
              <span className="font-bold text-sm tabular-nums text-[#16804A] dark:text-emerald-300">
                {formatUsd(baseDollarEq, language, false, true)}
              </span>
            </div>
          </div>

          {isAdmin ? (
            <button
              type="button"
              disabled={savingRate}
              onClick={handleSaveGlobalRate}
              className="w-full h-11 rounded-xl bg-[#103D2B] text-white hover:bg-[#0B2A1E] dark:bg-[#16804A] text-sm font-semibold flex items-center justify-center gap-2 transition-colors disabled:opacity-60 cursor-pointer"
            >
              <Save className="h-4 w-4" />
              {savingRate ? t.common.saving : c.applyGlobalBtn}
            </button>
          ) : (
            <div className="flex items-start gap-2 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] px-3.5 py-2.5 text-xs text-[#5B6F67] dark:text-[#9EB3AA]">
              <Lock className="h-3.5 w-3.5 shrink-0 mt-0.5" />
              <span>{c.viewerRateHint}</span>
            </div>
          )}
        </section>
      </div>

      {/* Multi-Ad Planning Log */}
      <section className="rounded-3xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] overflow-hidden">
        <div className="px-5 sm:px-6 py-4 border-b border-[#172B24]/8 dark:border-[#23372F]">
          <h3 className="text-base font-semibold">{c.multiAdTitle}</h3>
          <p className="text-xs text-[#5B6F67] dark:text-[#9EB3AA] mt-0.5">{c.multiAdSub}</p>
        </div>

        {isAdmin && (
          <form
            onSubmit={handleAddLogRow}
            className="p-4 sm:px-6 border-b border-[#172B24]/7 dark:border-[#23372F] grid grid-cols-1 sm:grid-cols-12 gap-3 items-end bg-[#F5F7F6]/60 dark:bg-[#1B2B24]/40"
          >
            <label className="sm:col-span-4 space-y-1 text-xs font-medium">
              <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{c.rowCampaign}</span>
              <input
                required
                value={newRowName}
                onChange={(e) => setNewRowName(e.target.value)}
                placeholder={language === 'bn' ? 'যেমন: ৩০০০ টাকার অ্যাড' : 'e.g. 3000 Taka Ad'}
                className="h-10 px-3 rounded-xl bg-white dark:bg-[#121E19] text-sm outline-none w-full"
              />
            </label>
            <label className="sm:col-span-2 space-y-1 text-xs font-medium">
              <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{c.rowDays}</span>
              <input
                type="number"
                min={1}
                value={newRowDays}
                onChange={(e) => setNewRowDays(Math.max(1, Number(e.target.value) || 1))}
                className="h-10 px-3 rounded-xl bg-white dark:bg-[#121E19] text-sm tabular-nums outline-none w-full"
              />
            </label>
            <label className="sm:col-span-2 space-y-1 text-xs font-medium">
              <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{c.rowBaseTaka}</span>
              <input
                type="number"
                min={0}
                step="100"
                value={newRowBaseTaka}
                onChange={(e) => setNewRowBaseTaka(Number(e.target.value) || 0)}
                className="h-10 px-3 rounded-xl bg-white dark:bg-[#121E19] text-sm tabular-nums outline-none w-full"
              />
            </label>
            <label className="sm:col-span-2 space-y-1 text-xs font-medium">
              <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{c.rowStart}</span>
              <input
                type="date"
                value={newRowStart}
                onChange={(e) => setNewRowStart(e.target.value)}
                className="h-10 px-3 rounded-xl bg-white dark:bg-[#121E19] text-sm outline-none w-full"
              />
            </label>
            <button
              type="submit"
              disabled={addingRow}
              className="sm:col-span-2 h-10 rounded-xl bg-[#103D2B] text-white dark:bg-[#16804A] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <Plus className="h-4 w-4" />
              {c.addRowBtn}
            </button>
          </form>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-[#172B24]/8 dark:border-[#23372F] text-[12px] font-semibold text-[#5B6F67] dark:text-[#9EB3AA]">
                <th className="py-3 px-4">{t.boost.sl}</th>
                <th className="py-3 px-4">{c.rowCampaign}</th>
                <th className="py-3 px-3 text-right">{c.rowDays}</th>
                <th className="py-3 px-3">{c.rowStart}</th>
                <th className="py-3 px-3">{c.rowEnd}</th>
                <th className="py-3 px-3 text-right">{c.rowBaseTaka}</th>
                <th className="py-3 px-3 text-right">{c.rowDollar}</th>
                <th className="py-3 px-3 text-right">{c.rowRate}</th>
                <th className="py-3 px-3 text-right">{c.rowDailyUsd}</th>
                <th className="py-3 px-3 text-right">{c.rowDailyBdt}</th>
                <th className="py-3 px-3 text-right">{c.rowRemUsd}</th>
                <th className="py-3 px-4 text-right">{c.rowRemBdt}</th>
                {isAdmin && <th className="py-3 px-3 text-right" />}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#172B24]/6 dark:divide-[#23372F]">
              {calculatorLogs.map((row, idx) => {
                const rowRate = effectiveRate || row.rate || 145;
                const dollars = row.dollarOverride !== null ? row.dollarOverride : row.baseTaka / rowRate;
                const rowEnd = addDaysIso(row.startDate, row.adDays);
                const dUsd = row.adDays > 0 ? dollars / row.adDays : 0;
                const dBdt = dUsd * rowRate;
                const remUsd = Math.max(0, dollars - (row.dollarCutUsd || 0));
                const remBdt = remUsd * rowRate;
                return (
                  <tr key={row.id} className="hover:bg-[#F5F7F6] dark:hover:bg-[#1B2B24]/70">
                    <td className="py-3 px-4 tabular-nums text-[#6B7F77]">{toLocaleDigits(idx + 1, language)}</td>
                    <td className="py-3 px-4 font-semibold whitespace-nowrap">{row.campaignName}</td>
                    <td className="py-3 px-3 text-right tabular-nums">{toLocaleDigits(row.adDays, language)}</td>
                    <td className="py-3 px-3 tabular-nums whitespace-nowrap">{formatDateShort(row.startDate, language)}</td>
                    <td className="py-3 px-3 tabular-nums whitespace-nowrap">{formatDateShort(rowEnd, language)}</td>
                    <td className="py-3 px-3 text-right tabular-nums whitespace-nowrap">
                      {formatBdt(row.baseTaka, language, false, true)}
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums font-medium whitespace-nowrap">
                      {formatUsd(dollars, language, false, true)}
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums whitespace-nowrap">
                      {formatBdt(rowRate, language, false, true)}
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums text-[#16804A] dark:text-emerald-300 whitespace-nowrap">
                      {formatUsd(dUsd, language, false, true)}
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums text-[#16804A] dark:text-emerald-300 whitespace-nowrap">
                      {formatBdt(dBdt, language, false, true)}
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums font-medium whitespace-nowrap">
                      {formatUsd(remUsd, language, false, true)}
                    </td>
                    <td className="py-3 px-4 text-right tabular-nums font-medium whitespace-nowrap">
                      {formatBdt(remBdt, language, false, true)}
                    </td>
                    {isAdmin && (
                      <td className="py-3 px-3 text-right">
                        <button
                          type="button"
                          onClick={() => handleDeleteLogRow(row.id)}
                          aria-label={t.common.delete}
                          className="p-1.5 rounded-lg text-[#D92332] hover:bg-[#D92332]/10 cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
        </>
      )}
    </div>
  );
}
