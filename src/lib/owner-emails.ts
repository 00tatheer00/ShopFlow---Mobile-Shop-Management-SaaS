import 'server-only';
import { escapeHtml } from '@/lib/email';
import type { DayReport } from '@/lib/day-summary';

/*
 * Owner emails (Roman Urdu). Built with tables and inline styles so they look
 * the same in Gmail, Outlook and phone mail apps. Plain colours, one accent.
 */

const C = {
  bg: '#f2f2f7',
  card: '#ffffff',
  ink: '#111827',
  quiet: '#6b7280',
  line: '#e5e7eb',
  dark: '#0f172a',
  gold: '#f59e0b',
  good: '#059669',
  bad: '#dc2626',
  warn: '#d97706',
  blue: '#2563eb',
};
const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const rs = (p: number) => `Rs ${Math.round(p / 100).toLocaleString('en-PK')}`;

function shell(opts: { shopName: string; title: string; subtitle: string; body: string; appUrl: string; preheader: string }) {
  const shop = escapeHtml(opts.shopName);
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(opts.title)}</title></head>
<body style="margin:0;padding:0;background:${C.bg};font-family:${FONT};color:${C.ink};">
<span style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(opts.preheader)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.bg};padding:24px 12px;">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:${C.card};border-radius:14px;overflow:hidden;border:1px solid ${C.line};">
<tr><td style="background:${C.dark};padding:22px 24px;">
  <div style="font-size:13px;color:#cbd5e1;letter-spacing:.4px;">SHOPFLOW</div>
  <div style="font-size:22px;font-weight:700;color:${C.gold};margin-top:4px;">${shop}</div>
</td></tr>
<tr><td style="padding:22px 24px 6px;">
  <div style="font-size:20px;font-weight:700;color:${C.ink};">${escapeHtml(opts.title)}</div>
  <div style="font-size:14px;color:${C.quiet};margin-top:4px;">${escapeHtml(opts.subtitle)}</div>
</td></tr>
${opts.body}
<tr><td style="padding:8px 24px 24px;" align="center">
  <a href="${escapeHtml(opts.appUrl)}" style="display:inline-block;background:${C.blue};color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;padding:12px 26px;border-radius:10px;">ShopFlow kholen</a>
</td></tr>
<tr><td style="border-top:1px solid ${C.line};padding:14px 24px;font-size:12px;color:${C.quiet};text-align:center;">
  Ye email ShopFlow ne khud bheji hai. Sawal ho to WhatsApp karein: 0314-3176526<br>Software by Tech4Edges · 03275792600
</td></tr>
</table>
</td></tr></table></body></html>`;
}

function tile(label: string, value: string, color: string, note = '') {
  return `<td width="50%" style="padding:6px;" valign="top">
  <div style="border:1px solid ${C.line};border-radius:12px;padding:14px;">
    <div style="font-size:12px;color:${C.quiet};font-weight:600;">${label}</div>
    <div style="font-size:21px;font-weight:700;color:${color};margin-top:4px;white-space:nowrap;">${value}</div>
    ${note ? `<div style="font-size:12px;color:${C.quiet};margin-top:2px;">${note}</div>` : ''}
  </div></td>`;
}

/** Nightly summary: today's sale, money, profit, galla, best sellers. */
export function dailySummaryEmail(d: { shopName: string; dateLabel: string; report: DayReport; appUrl: string }) {
  const r = d.report;
  const noSale = r.bills === 0;
  const galla = r.closing
    ? r.closing.difference === 0
      ? { bg: '#ecfdf5', fg: C.good, text: `Galla theek tha ✓ — ${rs(r.closing.counted)} gine gaye, bilkul utne jitne hone chahiye the.` }
      : r.closing.difference < 0
        ? { bg: '#fef2f2', fg: C.bad, text: `Galle mein ${rs(-r.closing.difference)} KAM nikle. Hone chahiye the ${rs(r.closing.expected)}, gine gaye ${rs(r.closing.counted)}.` }
        : { bg: '#fffbeb', fg: C.warn, text: `Galle mein ${rs(r.closing.difference)} zyada nikle. Hone chahiye the ${rs(r.closing.expected)}, gine gaye ${rs(r.closing.counted)}.` }
    : { bg: '#fffbeb', fg: C.warn, text: 'Aaj din band (Day Closing) nahi hua. Kal subah galla gin kar app mein darj karein.' };

  const top = r.topItems.length
    ? r.topItems
        .map(
          (t, i) => `<tr><td style="padding:9px 0;border-bottom:1px solid ${C.line};font-size:14px;">${i + 1}. ${escapeHtml(t.name)}</td>
          <td style="padding:9px 0;border-bottom:1px solid ${C.line};font-size:13px;color:${C.quiet};text-align:center;">${t.qty} piece</td>
          <td style="padding:9px 0;border-bottom:1px solid ${C.line};font-size:14px;font-weight:600;text-align:right;">${rs(t.amount)}</td></tr>`
        )
        .join('')
    : '';

  const body = `
<tr><td style="padding:10px 18px 4px;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
    <tr>${tile('Aaj ki sale', rs(r.totalSales), C.ink, `${r.bills} bill`)}${tile(r.profit < 0 ? 'Nuqsan' : 'Munafa', rs(Math.abs(r.profit)), r.profit < 0 ? C.bad : C.good, 'Maal ki qeemat aur kharcha nikaal kar')}</tr>
    <tr>${tile('Cash aaya', rs(r.cashReceived), C.ink)}${tile('Online aaya', rs(r.onlineReceived), C.blue, 'EasyPaisa · JazzCash · Bank')}</tr>
    <tr>${tile('Kharcha', rs(r.cashExpenses + r.otherExpenses), C.ink)}${tile('Wapsi (return)', rs(r.refunds), r.refunds ? C.warn : C.ink, 'Gahak ko wapas diye')}</tr>
  </table>
</td></tr>
<tr><td style="padding:10px 24px;">
  <div style="background:${galla.bg};color:${galla.fg};border-radius:12px;padding:14px 16px;font-size:14px;font-weight:600;line-height:1.5;">${galla.text}</div>
</td></tr>
${
  top
    ? `<tr><td style="padding:10px 24px 4px;"><div style="font-size:15px;font-weight:700;margin-bottom:4px;">Aaj sab se zyada bika</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${top}</table></td></tr>`
    : ''
}
${
  r.lowStock
    ? `<tr><td style="padding:10px 24px;"><div style="border:1px solid ${C.line};border-radius:12px;padding:12px 16px;font-size:14px;">⚠️ <b>${r.lowStock} cheezen</b> khatam hone wali hain. Naya maal mangwa lein.</div></td></tr>`
    : ''
}`;

  return {
    subject: noSale
      ? `Aaj ka hisaab · ${d.shopName} · ${d.dateLabel}: aaj koi sale nahi hui`
      : `Aaj ka hisaab · ${d.shopName} · ${d.dateLabel}: sale ${rs(r.totalSales)}, ${r.profit < 0 ? 'nuqsan' : 'munafa'} ${rs(Math.abs(r.profit))}`,
    html: shell({
      shopName: d.shopName,
      title: 'Aaj ka hisaab',
      subtitle: `${d.dateLabel} · raat ki report`,
      preheader: noSale ? 'Aaj koi sale nahi hui.' : `Sale ${rs(r.totalSales)} · ${r.profit < 0 ? 'nuqsan' : 'munafa'} ${rs(Math.abs(r.profit))} · ${r.bills} bill`,
      body,
      appUrl: d.appUrl,
    }),
  };
}

/** Weekly backup: a zip with the shop's data as Excel (CSV) files. */
export function weeklyBackupEmail(d: { shopName: string; dateLabel: string; files: { name: string; label: string; rows: number }[]; zipName: string; appUrl: string }) {
  const list = d.files
    .map(
      (f) => `<tr><td style="padding:9px 0;border-bottom:1px solid ${C.line};font-size:14px;">${escapeHtml(f.label)}</td>
      <td style="padding:9px 0;border-bottom:1px solid ${C.line};font-size:13px;color:${C.quiet};">${escapeHtml(f.name)}</td>
      <td style="padding:9px 0;border-bottom:1px solid ${C.line};font-size:14px;font-weight:600;text-align:right;">${f.rows.toLocaleString('en-PK')} line</td></tr>`
    )
    .join('');
  const body = `
<tr><td style="padding:10px 24px;">
  <div style="background:#ecfdf5;color:${C.good};border-radius:12px;padding:14px 16px;font-size:14px;font-weight:600;line-height:1.5;">
    Aap ki dukaan ka poora data is email ke saath ek zip file mein hai: <b>${escapeHtml(d.zipName)}</b>
  </div>
</td></tr>
<tr><td style="padding:10px 24px 4px;">
  <div style="font-size:15px;font-weight:700;margin-bottom:4px;">Zip ke andar</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${list}</table>
</td></tr>
<tr><td style="padding:12px 24px;font-size:14px;line-height:1.6;color:${C.ink};">
  <b>Kholne ka tareeqa:</b> zip file par click karein, phir koi bhi file Excel ya Google Sheets mein kholen.<br>
  <b>Is email ko sambhal kar rakhein.</b> Is mein aap ke gahakon ke number aur saari sale hai. Kisi ko forward na karein.
</td></tr>`;
  return {
    subject: `Hafta war backup · ${d.shopName} · ${d.dateLabel}`,
    html: shell({
      shopName: d.shopName,
      title: 'Hafta war backup',
      subtitle: `${d.dateLabel} tak ka saara data`,
      preheader: 'Aap ki dukaan ka poora data is email ke saath hai.',
      body,
      appUrl: d.appUrl,
    }),
  };
}
