import { NextResponse } from 'next/server';
import { getAuthUser } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { buildExportRows } from '@/lib/export-data';
import { toCsv } from '@/lib/sheet-parse';
import { pktDateStamp } from '@/lib/time';

export const dynamic = 'force-dynamic';


/** Owner / manager download of the shop's own data as CSV (opens in Excel). RLS keeps it to this shop. */
export async function GET(_req: Request, ctx: { params: Promise<{ kind: string }> }) {
  const user = await getAuthUser();
  if (!user.shop_id || (user.role !== 'shop_owner' && user.role !== 'manager')) {
    return NextResponse.json({ error: 'Not allowed' }, { status: 403 });
  }
  const { kind } = await ctx.params;
  const supabase = await createClient();
  const shopId = user.shop_id;
  const rows = await buildExportRows(supabase, shopId, kind);
  if (!rows) return NextResponse.json({ error: 'Unknown export' }, { status: 404 });

  return new NextResponse(toCsv(rows), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="shopflow-${kind}-${pktDateStamp()}.csv"`,
      'Cache-Control': 'no-store',
    },
  });
}
