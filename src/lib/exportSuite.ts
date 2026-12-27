import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {
  Appointment,
  Campaign,
  FinancialSettings,
  Payment,
  TeamLeader,
} from '../types/gsh';
import { formatDateShort, getLocalTodayIso } from './format';
import { ApiError, apiRequest, getMemoryAuthToken } from './api';

async function downloadAuthBlob(path: string, fallbackFilename: string): Promise<void> {
  const headers = new Headers();
  const token = getMemoryAuthToken();
  if (token) headers.set('Authorization', `Bearer ${token}`);

  const res = await fetch(path, {
    headers,
    credentials: 'same-origin',
  });
  if (!res.ok) {
    let msg = `Download failed (${res.status})`;
    try {
      const data = (await res.json()) as { error?: string };
      if (data?.error) msg = data.error;
    } catch {
      // keep default
    }
    throw new ApiError(msg, res.status);
  }
  const cd = res.headers.get('Content-Disposition') || '';
  const m = /filename="?([^"]+)"?/i.exec(cd);
  const filename = m?.[1] || fallbackFilename;

  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadExcelWorkbook(): Promise<void> {
  const day = new Date().toISOString().slice(0, 10);
  return downloadAuthBlob('/api/export/excel', `gsh-complete-report-${day}.xlsx`);
}

export function downloadGoogleSheetCsv(): Promise<void> {
  const day = new Date().toISOString().slice(0, 10);
  return downloadAuthBlob('/api/export/google-sheet-csv', `gsh-google-sheet-${day}.csv`);
}

export function downloadDriveBackup(): Promise<void> {
  const day = new Date().toISOString().slice(0, 10);
  return downloadAuthBlob('/api/export/drive-backup', `gsh-drive-backup-${day}.json`);
}

export async function createShareSnapshotLink(
  expiresHours = 24
): Promise<{ token: string; url: string; expiresAt: string }> {
  return apiRequest<{ token: string; url: string; expiresAt: string }>('/api/export/share-link', {
    method: 'POST',
    body: JSON.stringify({ expiresHours }),
  });
}

export function buildGoogleSheetTsv(campaigns: Campaign[], rate: number): string {
  const clean = (v: unknown) =>
    String(v ?? '')
      .replace(/[\t\r\n]+/g, ' ')
      .trim();
  const headers = [
    'SL',
    'Code',
    'Campaign Name',
    'Mobile No.',
    'Email',
    'Team Leader',
    'Boost No.',
    'Type',
    'Ad Type',
    'Bill Status',
    'Boost Done',
    'Spend ($)',
    'Spend (BDT)',
    'SMS/Leads',
    'Start Date',
    'End Date',
    'Facebook Link',
    'Boost Post Link',
  ];
  const lines = [headers.join('\t')];
  campaigns.forEach((c, idx) => {
    lines.push(
      [
        idx + 1,
        c.code,
        c.name,
        c.mobileNo,
        c.email || '',
        c.teamLeader,
        c.boostNo,
        c.campaignType,
        c.adType || '',
        c.billStatus === 'done' ? 'Bill Done' : 'Pending',
        c.boostDone ? 'Yes' : 'No',
        (c.spendUsd || 0).toFixed(2),
        ((c.spendUsd || 0) * rate).toFixed(2),
        c.smsLeads || c.leads || 0,
        formatDateShort(c.startDate, 'en'),
        c.hasNoEndDate ? 'No end date' : formatDateShort(c.endDate, 'en'),
        c.facebookPageLink || '',
        c.boostPostLink || '',
      ]
        .map(clean)
        .join('\t')
    );
  });
  return lines.join('\n');
}

export function exportPdfReport(params: {
  campaigns: Campaign[];
  payments: Payment[];
  teamLeaders: TeamLeader[];
  appointments: Appointment[];
  settings: FinancialSettings;
}): void {
  const { campaigns, payments, teamLeaders, appointments, settings } = params;
  const rate = settings.usdToBdtRate || 145;
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  const day = getLocalTodayIso();
  const dayDisplay = formatDateShort(day, 'en');

  const totalSpendUsd = campaigns.reduce((s, c) => s + (c.spendUsd || 0), 0);
  const doneList = campaigns.filter((c) => c.billStatus === 'done');
  const pendingList = campaigns.filter((c) => c.billStatus !== 'done');
  const doneUsd = doneList.reduce((s, c) => s + (c.spendUsd || 0), 0);
  const pendingUsd = pendingList.reduce((s, c) => s + (c.spendUsd || 0), 0);
  const boostDoneCount = campaigns.filter((c) => Boolean(c.boostDone)).length;
  const totalLeads = campaigns.reduce((s, c) => s + (c.smsLeads || c.leads || 0), 0);

  // Header Banner
  doc.setFillColor(16, 61, 43);
  doc.rect(0, 0, doc.internal.pageSize.getWidth(), 68, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(18);
  doc.text('GSH Management System — Gonoshastho Homeo', 32, 30);
  doc.setFontSize(10);
  doc.text(
    `Generated: ${dayDisplay}   |   USD Rate: ${rate.toFixed(2)} BDT   |   Campaigns: ${campaigns.length}   |   Leaders: ${teamLeaders.length}   |   Appointments: ${appointments.length}`,
    32,
    50
  );

  // Summary Strip
  doc.setTextColor(23, 43, 36);
  autoTable(doc, {
    startY: 84,
    head: [[
      'Total Spend ($ / BDT)',
      'Bill Done (Count / $)',
      'Bill Pending (Count / $)',
      'Boost Done',
      'Total SMS/Leads',
      'Payments Recorded',
    ]],
    body: [[
      `$${totalSpendUsd.toFixed(2)} / BDT ${(totalSpendUsd * rate).toFixed(2)}`,
      `${doneList.length} / $${doneUsd.toFixed(2)}`,
      `${pendingList.length} / $${pendingUsd.toFixed(2)}`,
      `${boostDoneCount} / ${campaigns.length}`,
      `${totalLeads}`,
      `${payments.length}`,
    ]],
    theme: 'grid',
    headStyles: { fillColor: [22, 128, 74], fontSize: 9 },
    bodyStyles: { fontSize: 9.5, fontStyle: 'bold' },
    margin: { left: 32, right: 32 },
  });

  // Campaigns Table
  const lastY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 140;
  autoTable(doc, {
    startY: lastY + 18,
    head: [[
      'SL',
      'Campaign Name',
      'Mobile',
      'Team Leader',
      'Boost',
      'Type',
      'Ad Type',
      'Bill',
      'Boost Done',
      'Spend ($)',
      'Spend (BDT)',
      'SMS/Leads',
      'Dates',
    ]],
    body: campaigns.map((c, idx) => [
      String(idx + 1),
      c.name,
      c.mobileNo || '-',
      c.teamLeader || '-',
      c.boostNo,
      c.campaignType.toUpperCase(),
      c.adType || '-',
      c.billStatus === 'done' ? 'Bill Done' : 'Pending',
      c.boostDone ? 'Yes' : 'No',
      `$${(c.spendUsd || 0).toFixed(2)}`,
      `${((c.spendUsd || 0) * rate).toFixed(0)}`,
      String(c.smsLeads || c.leads || 0),
      `${formatDateShort(c.startDate, 'en')} - ${c.hasNoEndDate ? 'Open' : formatDateShort(c.endDate, 'en')}`,
    ]),
    theme: 'striped',
    headStyles: { fillColor: [16, 61, 43], fontSize: 7.5 },
    bodyStyles: { fontSize: 7 },
    margin: { left: 32, right: 32 },
  });

  doc.save(`gsh-report-${day}.pdf`);
}

// Native Canvas 2D PNG renderer (immune to Tailwind v4 oklch() incompatibilities)
export function exportPngSnapshot(params: {
  campaigns: Campaign[];
  settings: FinancialSettings;
  teamLeaders: TeamLeader[];
  title?: string;
}): void {
  const { campaigns, settings, teamLeaders, title = 'GSH Management System — Live Summary' } = params;
  const rate = settings.usdToBdtRate || 145;
  const day = getLocalTodayIso();
  const displayDay = formatDateShort(day, 'en');

  const width = 1280;
  const rowsToShow = campaigns.slice(0, 22);
  const rowH = 32;
  const headerH = 260;
  const footerH = 56;
  const height = headerH + 44 + rowsToShow.length * rowH + footerH;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is unavailable on this browser.');

  // Background
  ctx.fillStyle = '#F5F7F6';
  ctx.fillRect(0, 0, width, height);

  // Top Header Banner
  ctx.fillStyle = '#103D2B';
  ctx.fillRect(0, 0, width, 110);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 28px Arial, sans-serif';
  ctx.fillText(title, 40, 50);
  ctx.fillStyle = '#A7F3D0';
  ctx.font = '15px Arial, sans-serif';
  ctx.fillText(
    `Date: ${displayDay}   •   USD Rate: ৳${rate.toFixed(2)}   •   Campaigns: ${campaigns.length}   •   Team Leaders: ${teamLeaders.length}`,
    40,
    82
  );

  // KPI Cards
  const totalSpendUsd = campaigns.reduce((s, c) => s + (c.spendUsd || 0), 0);
  const doneList = campaigns.filter((c) => c.billStatus === 'done');
  const pendingList = campaigns.filter((c) => c.billStatus !== 'done');
  const doneUsd = doneList.reduce((s, c) => s + (c.spendUsd || 0), 0);
  const pendingUsd = pendingList.reduce((s, c) => s + (c.spendUsd || 0), 0);
  const boostDoneCount = campaigns.filter((c) => Boolean(c.boostDone)).length;
  const totalLeads = campaigns.reduce((s, c) => s + (c.smsLeads || c.leads || 0), 0);

  const cards = [
    { label: 'TOTAL SPEND', value: `$${totalSpendUsd.toFixed(2)}`, sub: `৳${(totalSpendUsd * rate).toFixed(0)}`, color: '#103D2B' },
    { label: `BILL DONE (${doneList.length})`, value: `$${doneUsd.toFixed(2)}`, sub: `৳${(doneUsd * rate).toFixed(0)}`, color: '#16804A' },
    { label: `PENDING (${pendingList.length})`, value: `$${pendingUsd.toFixed(2)}`, sub: `৳${(pendingUsd * rate).toFixed(0)}`, color: '#D92332' },
    { label: 'BOOST DONE / LEADS', value: `${boostDoneCount} / ${campaigns.length}`, sub: `${totalLeads} SMS/Leads`, color: '#1E40AF' },
  ];

  const cardW = 285;
  cards.forEach((card, i) => {
    const x = 40 + i * (cardW + 20);
    const y = 132;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(x, y, cardW, 102);
    ctx.fillStyle = card.color;
    ctx.fillRect(x, y, cardW, 5);
    ctx.fillStyle = '#5B6F67';
    ctx.font = 'bold 12px Arial, sans-serif';
    ctx.fillText(card.label, x + 18, y + 32);
    ctx.fillStyle = card.color;
    ctx.font = 'bold 26px Arial, sans-serif';
    ctx.fillText(card.value, x + 18, y + 66);
    ctx.fillStyle = '#6B7F77';
    ctx.font = '13px Arial, sans-serif';
    ctx.fillText(card.sub, x + 18, y + 88);
  });

  // Table Header
  const tableX = 40;
  const tableW = width - 80;
  let y = headerH;
  ctx.fillStyle = '#103D2B';
  ctx.fillRect(tableX, y, tableW, 38);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 13px Arial, sans-serif';
  const cols = [
    { x: 52, t: 'SL' },
    { x: 92, t: 'Campaign Name' },
    { x: 340, t: 'Mobile' },
    { x: 485, t: 'Team Leader' },
    { x: 700, t: 'Boost' },
    { x: 800, t: 'Bill Status' },
    { x: 920, t: 'Spend ($)' },
    { x: 1030, t: 'Spend (৳)' },
    { x: 1145, t: 'Leads' },
  ];
  cols.forEach((col) => ctx.fillText(col.t, col.x, y + 24));
  y += 38;

  // Table Rows
  rowsToShow.forEach((c, idx) => {
    const isDone = c.billStatus === 'done';
    ctx.fillStyle = isDone ? '#EBF7F0' : idx % 2 === 0 ? '#FFFFFF' : '#F8FAF9';
    ctx.fillRect(tableX, y, tableW, rowH);
    ctx.strokeStyle = '#E5EBE8';
    ctx.beginPath();
    ctx.moveTo(tableX, y + rowH);
    ctx.lineTo(tableX + tableW, y + rowH);
    ctx.stroke();

    ctx.fillStyle = '#172B24';
    ctx.font = '12.5px Arial, sans-serif';
    ctx.fillText(String(idx + 1), 52, y + 21);
    ctx.fillText(c.name.slice(0, 28), 92, y + 21);
    ctx.fillText((c.mobileNo || '-').slice(0, 16), 340, y + 21);
    ctx.fillText((c.teamLeader || '-').slice(0, 24), 485, y + 21);
    ctx.fillText(c.boostNo.slice(0, 12), 700, y + 21);

    ctx.fillStyle = isDone ? '#16804A' : '#B57B0E';
    ctx.font = 'bold 12px Arial, sans-serif';
    ctx.fillText(isDone ? 'Bill Done' : 'Pending', 800, y + 21);

    ctx.fillStyle = '#172B24';
    ctx.font = 'bold 12.5px Arial, sans-serif';
    ctx.fillText(`$${(c.spendUsd || 0).toFixed(2)}`, 920, y + 21);
    ctx.font = '12.5px Arial, sans-serif';
    ctx.fillText(`৳${((c.spendUsd || 0) * rate).toFixed(0)}`, 1030, y + 21);
    ctx.fillText(String(c.smsLeads || c.leads || 0), 1145, y + 21);

    y += rowH;
  });

  // Footer
  ctx.fillStyle = '#5B6F67';
  ctx.font = '12px Arial, sans-serif';
  const moreNote =
    campaigns.length > rowsToShow.length
      ? `Showing first ${rowsToShow.length} of ${campaigns.length} campaigns. Export Excel/PDF for complete list.`
      : `All ${campaigns.length} campaigns included.`;
  ctx.fillText(`Gonoshastho Homeo (GSH Management System)  •  ${moreNote}`, 40, y + 32);

  const dataUrl = canvas.toDataURL('image/png');
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = `gsh-snapshot-${day}.png`;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export function downloadBillDoneReceiptPdf(
  campaign: Campaign,
  settings: FinancialSettings,
  payment?: Payment | null
): void {
  const rate = payment?.exchangeRate || settings.usdToBdtRate || 145;
  const spendUsd = Number(campaign.spendUsd || 0);
  const totalBdt = spendUsd * rate;
  const receiptNo = payment?.invoiceNo || `RCP-${campaign.code || campaign.id.slice(0, 6).toUpperCase()}`;
  const paidDate = payment?.paidDate || getLocalTodayIso();
  const paidDateDisplay = formatDateShort(paidDate, 'en');

  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a5' });
  const w = doc.internal.pageSize.getWidth();
  const h = doc.internal.pageSize.getHeight();

  // Header Banner
  doc.setFillColor(16, 61, 43);
  doc.rect(0, 0, w, 92, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(16);
  doc.text('Gonoshastho Homeo', 28, 36);
  doc.setFontSize(9.5);
  doc.setTextColor(167, 243, 208);
  doc.text('OFFICIAL BILL DONE RECEIPT', 28, 54);
  doc.setFontSize(8.5);
  doc.setTextColor(235, 245, 240);
  doc.text(`Receipt No: ${receiptNo}`, 28, 74);
  doc.text(`Date: ${paidDateDisplay}`, w - 28, 74, { align: 'right' });

  // Verified Badge
  doc.setFillColor(235, 247, 240);
  doc.roundedRect(28, 108, w - 56, 36, 6, 6, 'F');
  doc.setTextColor(22, 128, 74);
  doc.setFontSize(12);
  doc.text('STATUS: BILL DONE / PAID', 42, 130);
  doc.setFontSize(10);
  doc.text(`BDT ${totalBdt.toFixed(2)}  ($${spendUsd.toFixed(2)})`, w - 42, 130, { align: 'right' });

  // Client & Campaign Details
  autoTable(doc, {
    startY: 160,
    head: [['Campaign / Billing Detail', 'Value']],
    body: [
      ['Client / Campaign Name', campaign.name],
      ['Campaign Code', campaign.code || '-'],
      ['Mobile Number', campaign.mobileNo || '-'],
      ['Email', campaign.email || '-'],
      ['Team Leader', campaign.teamLeader || '-'],
      ['Boost No.', campaign.boostNo || '-'],
      ['Ad Type', campaign.adType || 'SMS / Messages'],
      ['Campaign Period', `${formatDateShort(campaign.startDate, 'en')} to ${campaign.hasNoEndDate ? 'No end date' : formatDateShort(campaign.endDate, 'en')}`],
      ['SMS / Leads Delivered', String(campaign.smsLeads || campaign.leads || 0)],
      ['Payment Method', payment?.method || 'Confirmed by Admin'],
      ['Reference', payment?.reference || '-'],
    ],
    theme: 'grid',
    headStyles: { fillColor: [16, 61, 43], fontSize: 9 },
    bodyStyles: { fontSize: 8.5, textColor: [23, 43, 36] },
    columnStyles: { 0: { fontStyle: 'bold', cellWidth: 140 } },
    margin: { left: 28, right: 28 },
  });

  const lastY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 380;

  // Amount Summary Box
  autoTable(doc, {
    startY: lastY + 12,
    head: [['Spend (USD)', 'Exchange Rate', 'Total Bill (BDT)', 'Budget Cap']],
    body: [[
      `$${spendUsd.toFixed(2)}`,
      `BDT ${rate.toFixed(2)}`,
      `BDT ${totalBdt.toFixed(2)}`,
      `$${Number(campaign.budgetCapUsd || settings.defaultBudgetCapUsd || 21).toFixed(2)}`,
    ]],
    theme: 'grid',
    headStyles: { fillColor: [22, 128, 74], fontSize: 8.5 },
    bodyStyles: { fontSize: 10, fontStyle: 'bold', halign: 'center' },
    margin: { left: 28, right: 28 },
  });

  // Footer
  doc.setDrawColor(210, 220, 215);
  doc.line(28, h - 62, 170, h - 62);
  doc.setTextColor(91, 111, 103);
  doc.setFontSize(8);
  doc.text('Authorized Signature (GSH Admin)', 28, h - 48);
  doc.text('Generated by GSH Management System', w - 28, h - 48, { align: 'right' });
  doc.text(settings.headOffice || 'Dhaka, Bangladesh', w / 2, h - 26, { align: 'center' });

  const safeSlug = campaign.name.replace(/[^a-zA-Z0-9_-]+/g, '-').slice(0, 28) || 'client';
  doc.save(`GSH-Bill-Done-Receipt-${safeSlug}-${paidDate}.pdf`);
}

export function downloadBillDoneReceiptPng(
  campaign: Campaign,
  settings: FinancialSettings,
  payment?: Payment | null
): void {
  const rate = payment?.exchangeRate || settings.usdToBdtRate || 145;
  const spendUsd = Number(campaign.spendUsd || 0);
  const totalBdt = spendUsd * rate;
  const receiptNo = payment?.invoiceNo || `RCP-${campaign.code || campaign.id.slice(0, 6).toUpperCase()}`;
  const paidDate = payment?.paidDate || getLocalTodayIso();
  const paidDateDisplay = formatDateShort(paidDate, 'en');

  const width = 820;
  const height = 980;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is unavailable.');

  // Background card
  ctx.fillStyle = '#F5F7F6';
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(28, 28, width - 56, height - 56);
  ctx.strokeStyle = '#D7E0DC';
  ctx.lineWidth = 2;
  ctx.strokeRect(28, 28, width - 56, height - 56);

  // Header
  ctx.fillStyle = '#103D2B';
  ctx.fillRect(28, 28, width - 56, 150);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 34px Arial, sans-serif';
  ctx.fillText('Gonoshastho Homeo', 64, 90);
  ctx.fillStyle = '#A7F3D0';
  ctx.font = 'bold 17px Arial, sans-serif';
  ctx.fillText('OFFICIAL BILL DONE RECEIPT', 64, 122);
  ctx.fillStyle = '#E6F2EC';
  ctx.font = '15px Arial, sans-serif';
  ctx.fillText(`Receipt No: ${receiptNo}`, 64, 154);
  ctx.textAlign = 'right';
  ctx.fillText(`Date: ${paidDateDisplay}`, width - 64, 154);
  ctx.textAlign = 'left';

  // Status banner
  ctx.fillStyle = '#EBF7F0';
  ctx.fillRect(64, 204, width - 128, 76);
  ctx.fillStyle = '#16804A';
  ctx.fillRect(64, 204, 8, 76);
  ctx.font = 'bold 24px Arial, sans-serif';
  ctx.fillText('✓ BILL DONE / PAID', 92, 250);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#103D2B';
  ctx.font = 'bold 26px Arial, sans-serif';
  ctx.fillText(`৳${totalBdt.toFixed(2)}`, width - 84, 244);
  ctx.fillStyle = '#5B6F67';
  ctx.font = '15px Arial, sans-serif';
  ctx.fillText(`$${spendUsd.toFixed(2)} @ ৳${rate.toFixed(2)}`, width - 84, 268);
  ctx.textAlign = 'left';

  // Detail rows
  const rows: Array<[string, string]> = [
    ['Client / Campaign', campaign.name],
    ['Code', campaign.code || '-'],
    ['Mobile Number', campaign.mobileNo || '-'],
    ['Email', campaign.email || '-'],
    ['Team Leader', campaign.teamLeader || '-'],
    ['Boost No.', campaign.boostNo || '-'],
    ['Ad Type', campaign.adType || 'SMS / Messages'],
    ['Campaign Dates', `${formatDateShort(campaign.startDate, 'en')} to ${campaign.hasNoEndDate ? 'No end date' : formatDateShort(campaign.endDate, 'en')}`],
    ['SMS / Leads', String(campaign.smsLeads || campaign.leads || 0)],
    ['Payment Method', payment?.method || 'Confirmed by Admin'],
    ['Reference', payment?.reference || '-'],
  ];

  let y = 318;
  rows.forEach(([label, value], i) => {
    ctx.fillStyle = i % 2 === 0 ? '#F8FAF9' : '#FFFFFF';
    ctx.fillRect(64, y, width - 128, 44);
    ctx.strokeStyle = '#E6ECE9';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(64, y + 44);
    ctx.lineTo(width - 64, y + 44);
    ctx.stroke();

    ctx.fillStyle = '#5B6F67';
    ctx.font = 'bold 15px Arial, sans-serif';
    ctx.fillText(label, 82, y + 28);
    ctx.fillStyle = '#172B24';
    ctx.font = '15px Arial, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(String(value).slice(0, 42), width - 82, y + 28);
    ctx.textAlign = 'left';
    y += 44;
  });

  // Footer
  ctx.strokeStyle = '#C9D5CF';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(64, 862);
  ctx.lineTo(310, 862);
  ctx.stroke();
  ctx.fillStyle = '#5B6F67';
  ctx.font = '14px Arial, sans-serif';
  ctx.fillText('Authorized Signature (GSH Admin)', 64, 886);
  ctx.textAlign = 'right';
  ctx.fillText('GSH Management System', width - 64, 886);
  ctx.textAlign = 'center';
  ctx.font = '13px Arial, sans-serif';
  ctx.fillText(settings.headOffice || 'Dhaka, Bangladesh', width / 2, 922);

  const safeSlug = campaign.name.replace(/[^a-zA-Z0-9_-]+/g, '-').slice(0, 28) || 'client';
  const a = document.createElement('a');
  a.href = canvas.toDataURL('image/png');
  a.download = `GSH-Bill-Done-Receipt-${safeSlug}-${paidDate}.png`;
  document.body.appendChild(a);
  a.click();
  a.remove();
}
