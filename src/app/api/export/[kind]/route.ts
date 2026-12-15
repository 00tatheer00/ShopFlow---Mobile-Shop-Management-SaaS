import { NextResponse } from 'next/server';
import { getAuthUser } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { buildAllTables, buildExportTable, summaryTable } from '@/lib/export-data';
import { buildXlsx, XLSX_MIME } from '@/lib/xlsx-write';
import { pktDateStamp } from '@/lib/time';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** Owner / manager download of the shop's own data as a styled Excel file. RLS keeps it to this shop. */
export async function GET(_req: Request, ctx: { params: Promise<{ kind: string }> }) {
  const user = await getAuthUser();
  if (!user.shop_id || (user.role !== 'shop_owner' && user.role !== 'manager')) {
    return NextResponse.json({ error: 'Not allowed' }, { status: 403 });
  }
  const { kind } = await ctx.params;
  const supabase = await createClient();
  const shopId = user.shop_id;
  const { data: shop } = await supabase.from('shops').select('name').eq('id', shopId).maybeSingle();
  const shopName = (shop?.name as string) || 'Shop';

  let tables;
  if (kind === 'all') {
    const list = await buildAllTables(supabase, shopId);
    tables = [summaryTable(shopName, list), ...list];
  } else {
    const t = await buildExportTable(supabase, shopId, kind).catch(() => null);
    if (!t) return NextResponse.json({ error: 'This data is not available yet.' }, { status: 404 });
    tables = [t];
  }

  const stamp = new Date().toLocaleString('en-GB', { timeZone: 'Asia/Karachi', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true });
  const file = buildXlsx(tables, `${shopName} · Downloaded ${stamp} · Amounts in Rs`);
  const slug = shopName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'shop';
  return new NextResponse(file as unknown as BodyInit, {
    headers: {
      'Content-Type': XLSX_MIME,
      'Content-Disposition': `attachment; filename="shopflow-${slug}-${kind === 'all' ? 'all-data' : kind}-${pktDateStamp()}.xlsx"`,
      'Cache-Control': 'no-store',
    },
  });
}
