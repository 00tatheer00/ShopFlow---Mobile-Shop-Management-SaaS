import type { Metadata } from 'next';
import { requireRole } from '@/lib/auth';
import { ImportClient } from './import-client';

export const metadata: Metadata = { title: 'Import from Excel' };

export default async function ImportPage() {
  await requireRole(['shop_owner', 'manager']);
  return <ImportClient />;
}
