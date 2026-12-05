import { NextResponse } from 'next/server';
import { zipSync, strToU8 } from 'fflate';
import { getAdminClient } from '@/lib/supabase/admin';
import { buildExportRows, type ExportKind } from '@/lib/export-data';
import { toCsv } from '@/lib/sheet-parse';
import { weeklyBackupEmail } from '@/lib/owner-emails';
import { isEmailConfigured, sendEmail } from '@/lib/email';
import { pktDateStamp, pktTodayDateStr } from '@/lib/time';
import { appBaseUrl } from '@/lib/app-url';
import { activeShops, cronAuthError, ownerEmails, prettyPktDate } from '@/lib/cron';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

const FILES: { kind: ExportKind; label: string }[] = [
  { kind: 'sales', label: 'Saari sales (har bill ki har cheez)' },
  { kind: 'products', label: 'Stock / products' },
  { kind: 'imeis', label: 'IMEI numbers' },
  { kind: 'customers', label: 'Gahak' },
];
const MAX_ATTACHMENT = 18 * 1024 * 1024; // stay under Gmail's 25 MB with room for encoding

/**
 * Weekly backup to each owner (Sunday morning, vercel.json): sales, stock,
 * IMEIs and customers as CSV files in one zip. Free-plan safety net.
 * ?dry=1 builds the first shop's backup and returns its summary + email HTML.
 */
export async function GET(request: Request) {
  const denied = cronAuthError(request);
  if (denied) return denied;
  const admin = getAdminClient();
  if (!admin) return NextResponse.json({ error: 'Service role key missing' }, { status: 503 });

  const url = new URL(request.url);
  const dry = url.searchParams.get('dry') === '1';
  const shops = await activeShops(admin, url.searchParams.get('shop'));
  if (!dry && !isEmailConfigured()) return NextResponse.json({ ok: false, reason: 'Email is not set up' });
  const today = pktTodayDateStr();

  let sent = 0;
  const failed: string[] = [];
  for (const shop of shops) {
    const to = await ownerEmails(admin, shop.id);
    if (!to.length && !dry) continue;
    const slug = shop.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'shop';
    const zipName = `shopflow-backup-${slug}-${pktDateStamp()}.zip`;
    const entries: Record<string, Uint8Array> = {};
    const files: { name: string; label: string; rows: number }[] = [];
    for (const f of FILES) {
      const rows = (await buildExportRows(admin, shop.id, f.kind)) || [];
      const name = `${f.kind}.csv`;
      entries[name] = strToU8(toCsv(rows));
      files.push({ name, label: f.label, rows: Math.max(0, rows.length - 1) });
    }
    const zip = zipSync(entries, { level: 6 });
    const email = weeklyBackupEmail({ shopName: shop.name, dateLabel: prettyPktDate(today), files, zipName, appUrl: `${appBaseUrl()}/settings` });
    if (dry) return NextResponse.json({ shop: shop.name, to, subject: email.subject, zipBytes: zip.byteLength, files, html: email.html });
    if (zip.byteLength > MAX_ATTACHMENT) {
      failed.push(`${shop.name}: backup too large to email (${Math.round(zip.byteLength / 1048576)} MB)`);
      continue;
    }
    for (const addr of to) {
      const res = await sendEmail({ to: addr, subject: email.subject, html: email.html, attachments: [{ filename: zipName, content: zip, contentType: 'application/zip' }] });
      if (res.status === 'sent') sent++;
      else failed.push(`${shop.name}: ${res.error || res.status}`);
    }
  }
  return NextResponse.json({ ok: true, shops: shops.length, sent, failed: failed.slice(0, 20) });
}
