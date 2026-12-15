'use client';

import { useErrorToast } from '@/hooks/use-error-toast';
import { useState } from 'react';
import Link from 'next/link';
import { Upload, Download, FileSpreadsheet, CheckCircle2, AlertTriangle, Loader2 } from 'lucide-react';
import { PageHeader } from '@/components/ui/kit';
import { readSheet, toCsv } from '@/lib/sheet-parse';
import { importProducts, importCustomers, type ProductImportRow } from './actions';

type Kind = 'products' | 'customers';

const PRODUCT_COLUMNS = ['Name', 'Type', 'Brand', 'Category', 'Model', 'Storage', 'RAM', 'Colour', 'PTA', 'Condition', 'Warranty', 'Sale Price', 'Cost Price', 'Quantity', 'IMEI'];
const PRODUCT_EXAMPLE = [
  ['Galaxy A15 8/256', 'Phone', 'Samsung', 'Smartphones', 'SM-A155F', '256GB', '8GB', 'Black', 'PTA', 'New', '1 year', '52999', '48000', '', '356938031000011'],
  ['Galaxy A15 8/256', 'Phone', 'Samsung', 'Smartphones', 'SM-A155F', '256GB', '8GB', 'Black', 'PTA', 'New', '1 year', '52999', '48000', '', '356938031000029'],
  ['20W USB-C Charger', 'Accessory', 'Samsung', 'Chargers', '', '', '', 'White', '', 'New', '7 days check', '2500', '1800', '25', ''],
];
const CUSTOMER_COLUMNS = ['Name', 'Phone', 'Address'];
const CUSTOMER_EXAMPLE = [['Ali Khan', '03001234567', 'Saddar, Peshawar']];

/** Header text -> field, with common spellings people use in Excel. */
const ALIASES: Record<string, string> = {
  name: 'name', 'product name': 'name', item: 'name', 'item name': 'name', product: 'name',
  type: 'type', brand: 'brand', company: 'brand', category: 'category', model: 'model',
  storage: 'storage', rom: 'storage', memory: 'storage', ram: 'ram', colour: 'color', color: 'color',
  pta: 'pta', 'pta status': 'pta', condition: 'condition', warranty: 'warranty',
  'sale price': 'sale_price', price: 'sale_price', 'selling price': 'sale_price', 'sale': 'sale_price',
  'cost price': 'cost_price', cost: 'cost_price', 'purchase price': 'cost_price',
  quantity: 'quantity', qty: 'quantity', stock: 'quantity', imei: 'imei', 'imei number': 'imei', imei1: 'imei',
  phone: 'phone', mobile: 'phone', 'phone number': 'phone', 'mobile number': 'phone', address: 'address',
};

function download(name: string, rows: string[][]) {
  const blob = new Blob([toCsv(rows)], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

export function ImportClient() {
  const [kind, setKind] = useState<Kind>('products');
  const [fileName, setFileName] = useState('');
  const [rows, setRows] = useState<Record<string, string>[]>([]);
  const [headers, setHeaders] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  useErrorToast(error);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ title: string; problems: { row: number; reason: string }[]; problemCount: number } | null>(null);

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    setError(null);
    setResult(null);
    setRows([]);
    if (!file) return;
    try {
      const sheet = await readSheet(file);
      if (sheet.length < 2) throw new Error('The file needs a header row and at least one data row.');
      const head = sheet[0].map((h) => ALIASES[h.trim().toLowerCase()] || '');
      if (!head.includes('name')) throw new Error('First row must have a "Name" column. Download the template to see the columns.');
      if (kind === 'customers' && !head.includes('phone')) throw new Error('Customers need a "Phone" column.');
      setHeaders(head);
      setRows(
        sheet.slice(1).map((r, i) => {
          const o: Record<string, string> = { __row: String(i + 2) };
          head.forEach((h, j) => { if (h) o[h] = r[j] ?? ''; });
          return o;
        })
      );
      setFileName(file.name);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read this file.');
    }
  }

  async function runImport() {
    setBusy(true);
    setError(null);
    try {
      if (kind === 'products') {
        const res = await importProducts(rows.map((r) => ({ ...(r as unknown as ProductImportRow), row: Number(r.__row) })));
        if (res.error) setError(res.error);
        else setResult({ title: `${res.created} new products, ${res.updated} updated, ${res.imeis} IMEIs added`, problems: res.problems || [], problemCount: res.problemCount || 0 });
      } else {
        const res = await importCustomers(rows.map((r) => ({ row: Number(r.__row), name: r.name || '', phone: r.phone || '', address: r.address })));
        if (res.error) setError(res.error);
        else setResult({ title: `${res.added} customers added`, problems: res.problems || [], problemCount: res.problemCount || 0 });
      }
      setRows([]);
    } catch {
      setError('Internet problem — try again. Rows already saved will not be added twice for phones (IMEI) or customers (phone).');
    } finally {
      setBusy(false);
    }
  }

  const shown = headers.filter(Boolean);

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <PageHeader title="Import from Excel" ur="ایکسل سے مال اور گاہک" icon={FileSpreadsheet} tone="emerald" description={<>Bring your stock and customers from your old software or Excel in one go.</>} />

      <div className="inline-flex rounded-lg bg-muted p-1">
        {(['products', 'customers'] as const).map((k) => (
          <button key={k} type="button" onClick={() => { setKind(k); setRows([]); setResult(null); setError(null); }} className={`h-9 rounded-md px-4 text-sm font-semibold ${kind === k ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground'}`}>
            {k === 'products' ? 'Stock / Products' : 'Customers'}
          </button>
        ))}
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Step n={1} title="Download the template">
          <p className="text-sm text-muted-foreground">
            {kind === 'products' ? 'One row per phone with its IMEI, or one row per accessory with quantity.' : 'Name and phone are required.'}
          </p>
          <button type="button" onClick={() => kind === 'products' ? download('shopflow-stock-template.csv', [PRODUCT_COLUMNS, ...PRODUCT_EXAMPLE]) : download('shopflow-customers-template.csv', [CUSTOMER_COLUMNS, ...CUSTOMER_EXAMPLE])} className="btn btn-outline mt-3 w-full">
            <Download className="h-4 w-4" /> Template
          </button>
        </Step>
        <Step n={2} title="Fill it in Excel">
          <p className="text-sm text-muted-foreground">Keep the first row as is. Save as Excel (.xlsx) or CSV. IMEI cells should be text so Excel does not round them.</p>
        </Step>
        <Step n={3} title="Upload the file">
          <label className="btn btn-primary mt-1 w-full cursor-pointer">
            <Upload className="h-4 w-4" /> Choose file
            <input type="file" accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="sr-only" onChange={onFile} />
          </label>
          {fileName && <p className="mt-2 truncate text-xs text-muted-foreground">{fileName}</p>}
        </Step>
      </div>

      {error && <p role="alert" className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm font-semibold text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300"><AlertTriangle className="h-4 w-4" /> {error}</p>}

      {rows.length > 0 && (
        <div className="panel overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-4">
            <p className="text-sm font-semibold text-foreground">{rows.length} rows ready · showing first 8</p>
            <button type="button" onClick={runImport} disabled={busy} className="btn btn-primary">
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />} Import {rows.length} rows
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="sf-table">
              <thead><tr><th>Row</th>{shown.map((h) => <th key={h}>{h.replace('_', ' ')}</th>)}</tr></thead>
              <tbody>
                {rows.slice(0, 8).map((r) => (
                  <tr key={r.__row}><td className="text-muted-foreground">{r.__row}</td>{shown.map((h) => <td key={h} className="max-w-[180px] truncate">{r[h]}</td>)}</tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {result && (
        <div className="panel p-4">
          <p className="flex items-center gap-2 text-base font-semibold text-emerald-700 dark:text-emerald-400"><CheckCircle2 className="h-5 w-5" /> {result.title}</p>
          {result.problemCount > 0 && (
            <div className="mt-3">
              <p className="text-sm font-semibold text-amber-700 dark:text-amber-400">{result.problemCount} rows were skipped:</p>
              <ul className="mt-1 max-h-64 space-y-0.5 overflow-auto text-sm text-muted-foreground">
                {result.problems.map((p, i) => <li key={i}>Row {p.row}: {p.reason}</li>)}
              </ul>
            </div>
          )}
          <Link href={kind === 'products' ? '/products' : '/customers'} className="btn btn-outline mt-3">Open {kind === 'products' ? 'stock' : 'customers'}</Link>
        </div>
      )}
    </div>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <div className="panel p-4">
      <p className="flex items-center gap-2 text-sm font-bold text-foreground">
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary text-xs text-white">{n}</span> {title}
      </p>
      <div className="mt-2">{children}</div>
    </div>
  );
}
