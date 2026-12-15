import 'server-only';
import { escapeHtml } from '@/lib/email';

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

/** Monthly backup: one Excel workbook with every sheet of the shop's data. */
export function monthlyBackupEmail(d: { shopName: string; dateLabel: string; files: { name: string; label: string; rows: number }[]; fileName: string; appUrl: string }) {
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
    Aap ki dukaan ka poora data is email ke saath ek Excel file mein hai: <b>${escapeHtml(d.fileName)}</b>
  </div>
</td></tr>
<tr><td style="padding:10px 24px 4px;">
  <div style="font-size:15px;font-weight:700;margin-bottom:4px;">Excel file ke andar (har cheez alag sheet mein)</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${list}</table>
</td></tr>
<tr><td style="padding:12px 24px;font-size:14px;line-height:1.6;color:${C.ink};">
  <b>Kholne ka tareeqa:</b> file par click karein, Excel ya Google Sheets mein khul jayegi. Neeche sheets ke naam (Bills, Stock, IMEIs…) par click kar ke har hissa dekhein.<br>
  <b>Har mahine ki 1 tareekh ko</b> naya backup aata hai. Purani emails delete na karein, ye aap ka record hai.<br>
  <b>Is email ko sambhal kar rakhein.</b> Is mein aap ke gahakon ke number aur saari sale hai. Kisi ko forward na karein.
</td></tr>`;
  return {
    subject: `Mahana backup · ${d.shopName} · ${d.dateLabel}`,
    html: shell({
      shopName: d.shopName,
      title: 'Mahana backup',
      subtitle: `${d.dateLabel} tak ka saara data`,
      preheader: 'Aap ki dukaan ka poora data is email ke saath hai.',
      body,
      appUrl: d.appUrl,
    }),
  };
}
