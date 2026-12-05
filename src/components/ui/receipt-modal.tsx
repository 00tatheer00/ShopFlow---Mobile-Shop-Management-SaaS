'use client';

import React, { useState, useEffect } from 'react';
import { Printer, X, ReceiptText } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';

export interface ReceiptItem {
  id: string;
  name: string;
  quantity: number;
  unit_price: number; // in paisas
  total_price: number; // in paisas
  imei?: string | null;
  /** e.g. "128GB · Black · PTA" */
  details?: string | null;
}

export interface ReceiptData {
  shopName: string;
  shopLogoUrl?: string | null;
  shopPhone?: string | null;
  /** Extra numbers printed in the header, e.g. "Fawad 0313-9300009, Nadeem 0347-3837457" */
  shopPhones?: string | null;
  shopAddress?: string | null;
  shopCity?: string | null;
  /** Bill & Printing → header line, e.g. "Urgent Software & Repairing Available" */
  headerNote?: string | null;
  /** Bill & Printing → footer / terms, e.g. "7 din check warranty..." */
  footerNote?: string | null;
  invoiceNumber: string;
  date: string;
  customerName?: string | null;
  customerPhone?: string | null;
  customerCnic?: string | null;
  items: ReceiptItem[];
  subtotal: number; // in paisas
  discount: number; // in paisas
  totalAmount: number; // in paisas
  amountPaid: number; // in paisas
  amountDue: number; // in paisas
  paymentMethod: string;
  /** Exact split when known (paisas); otherwise derived from paymentMethod. */
  cashPaid?: number;
  onlinePaid?: number;
  cashTendered?: number; // in paisas
  cashChange?: number; // in paisas
  /** Which bill opens first (Settings → Bill & Printing). */
  defaultStyle?: 'shop' | 'tax';
  /** The shop's real tax numbers; printed on the tax-style bill only when set. */
  taxNtn?: string | null;
  taxStrn?: string | null;
}

interface ReceiptModalProps {
  open: boolean;
  onClose: () => void;
  data: ReceiptData | null;
}

const rs = (paisas: number) => `Rs ${Math.round(paisas / 100).toLocaleString('en-PK')}`;

/** 03001234567 -> 923001234567 for a WhatsApp QR. */
function waNumber(phone?: string | null): string | null {
  const d = (phone || '').replace(/\D/g, '');
  const intl = d.startsWith('92') ? d : d.startsWith('0') ? `92${d.slice(1)}` : d.length === 10 ? `92${d}` : '';
  return intl.length === 12 ? intl : null;
}

export function ReceiptModal({ open, onClose, data }: ReceiptModalProps) {
  const [format, setFormat] = useState<'80mm' | '58mm' | 'a4'>('80mm');
  const [style, setStyle] = useState<'shop' | 'tax' | null>(null);

  useEffect(() => {
    if (!open) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open || !data) return null;

  const isOnline = !/^cash$/i.test(data.paymentMethod);
  const cashPaid = data.cashPaid ?? (isOnline ? 0 : data.amountPaid);
  const onlinePaid = data.onlinePaid ?? (isOnline ? data.amountPaid : 0);
  const onlineLabel = data.paymentMethod.replace(/^Cash \+ /i, '');
  const wa = waNumber(data.shopPhone);
  const billStyle = style ?? data.defaultStyle ?? 'shop';
  // Shop bill = A4 page only; Tax / POS slip = thermal 80mm or 58mm only.
  const paper: '80mm' | '58mm' | 'a4' = billStyle === 'shop' ? 'a4' : format === 'a4' ? '80mm' : format;
  const small = paper === '58mm';
  const wide = paper === 'a4';

  return (
    <div
      className="receipt-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-2 backdrop-blur-xs animate-in fade-in duration-150 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`receipt-modal-container flex max-h-[92vh] w-full flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl animate-in zoom-in-95 duration-150 ${
          small ? 'max-w-xs' : wide ? 'max-w-2xl' : 'max-w-md'
        }`}
      >
        {/* Controls (not printed) */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/50 px-4 py-3 print:hidden">
          <div className="flex items-center gap-2 text-sm font-bold text-foreground">
            <ReceiptText className="h-4 w-4 text-emerald-600" />
            <span>Bill / Invoice</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-lg border border-border bg-background p-0.5 text-[11px] font-semibold" role="radiogroup" aria-label="Bill style">
              {(
                [
                  ['shop', 'Shop bill'],
                  ['tax', 'Tax / POS'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={billStyle === id}
                  onClick={() => setStyle(id)}
                  className={`rounded px-2 py-0.5 transition-colors ${billStyle === id ? 'bg-emerald-600 text-white' : 'text-muted-foreground hover:text-foreground'}`}
                >
                  {label}
                </button>
              ))}
            </div>
            {billStyle === 'shop' ? (
              <span className="rounded-lg border border-border bg-background px-2 py-1 text-[11px] font-semibold text-muted-foreground">A4 page</span>
            ) : (
            <div className="flex rounded-lg border border-border bg-background p-0.5 text-[11px] font-semibold" role="radiogroup" aria-label="Paper size">
              {(
                [
                  ['80mm', '80mm'],
                  ['58mm', '58mm'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={paper === id}
                  onClick={() => setFormat(id)}
                  className={`rounded px-2 py-0.5 transition-colors ${paper === id ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'}`}
                >
                  {label}
                </button>
              ))}
            </div>
            )}
            <button onClick={onClose} className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground" aria-label="Close">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* ================= Printable bill ================= */}
        {billStyle === 'tax' ? (
          <TaxBill data={data} format={paper} cashPaid={cashPaid} onlinePaid={onlinePaid} onlineLabel={onlineLabel} />
        ) : (
        <div id="fbr-invoice" className={`format-${paper} overflow-y-auto bg-white p-4 font-sans text-black ${small ? 'text-[10px]' : 'text-xs'}`}>
          {/* Header */}
          <div className={`flex items-center gap-3 border-b-2 border-black pb-2.5 ${wide ? '' : 'flex-col text-center'}`}>
            {data.shopLogoUrl && (
              // eslint-disable-next-line @next/next/no-img-element -- shop logo from Supabase Storage
              <img src={data.shopLogoUrl} alt="" className={`${wide ? 'h-20 w-20' : 'h-14 w-auto max-w-[55%]'} shrink-0 object-contain`} />
            )}
            <div className={`min-w-0 ${wide ? 'flex-1' : ''}`}>
              <h1 className={`font-extrabold uppercase leading-tight tracking-wide ${wide ? 'text-2xl' : small ? 'text-sm' : 'text-lg'}`}>{data.shopName}</h1>
              {data.headerNote && <p className="mt-0.5 whitespace-pre-line font-semibold" dir="auto">{data.headerNote}</p>}
              {data.shopAddress && (
                <p className="mt-0.5 text-gray-700">
                  {data.shopAddress}
                  {data.shopCity && !data.shopAddress.toLowerCase().includes(data.shopCity.toLowerCase()) ? `, ${data.shopCity}` : ''}
                </p>
              )}
              {(data.shopPhone || data.shopPhones) && (
                <p className="mt-0.5 font-semibold">{[data.shopPhone, data.shopPhones].filter(Boolean).join('  •  ')}</p>
              )}
            </div>
          </div>

          {/* Invoice no / date / customer */}
          <div className="mt-2.5 flex items-start justify-between gap-3">
            <div className="min-w-0 space-y-0.5">
              <p>
                <span className="text-gray-600">Customer Name: </span>
                <span className="font-semibold">{data.customerName || 'Walk-in Customer'}</span>
              </p>
              {data.customerPhone && (
                <p>
                  <span className="text-gray-600">Customer Mobile No: </span>
                  <span className="font-semibold">{data.customerPhone}</span>
                </p>
              )}
            </div>
            <div className="shrink-0 text-right">
              <p className={`font-extrabold tracking-widest ${small ? 'text-xs' : 'text-sm'}`}>INVOICE</p>
              <p>
                No. <span className="font-bold">{data.invoiceNumber}</span>
              </p>
              <p className="text-gray-700">{data.date}</p>
            </div>
          </div>

          {/* Items */}
          <table className="mt-2.5 w-full border-collapse border border-black">
            <thead>
              <tr className="bg-gray-100 text-left">
                <th className="border border-black px-1.5 py-1 font-bold uppercase">Description</th>
                <th className="w-[12%] border border-black px-1 py-1 text-center font-bold uppercase">{small ? 'Qty' : 'Quantity'}</th>
                {!small && <th className="w-[20%] border border-black px-1.5 py-1 text-right font-bold uppercase">Price</th>}
                <th className="w-[22%] border border-black px-1.5 py-1 text-right font-bold uppercase">Amount</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((item) => (
                <tr key={item.id} className="align-top">
                  <td className="border border-black px-1.5 py-1">
                    <p className="font-semibold">{item.name}</p>
                    {item.details && <p className="font-semibold">{item.details}</p>}
                    {item.imei && <p className="font-mono">IMEI: {item.imei}</p>}
                  </td>
                  <td className="border border-black px-1 py-1 text-center">{item.quantity}</td>
                  {!small && <td className="border border-black px-1.5 py-1 text-right">{rs(item.unit_price)}</td>}
                  <td className="border border-black px-1.5 py-1 text-right font-semibold">{rs(item.total_price)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* Totals + QR/signature */}
          <div className={`mt-2.5 flex gap-3 ${wide ? 'items-start' : 'flex-col-reverse'}`}>
            <div className={`flex items-end gap-3 ${wide ? 'flex-1' : 'justify-between'}`}>
              {wa && (
                <div className="text-center">
                  <QRCodeSVG value={`https://wa.me/${wa}`} size={small ? 56 : 68} level="M" includeMargin={false} />
                  <p className="mt-0.5 text-[9px]">WhatsApp</p>
                </div>
              )}
              <div className="flex-1 pb-1 text-center">
                <div className="mx-auto w-4/5 border-t border-black" />
                <p className="mt-0.5 text-[10px] text-gray-700">Signature</p>
              </div>
            </div>
            <table className={`border-collapse border border-black ${wide ? 'w-[46%]' : 'w-full'}`}>
              <tbody>
                {data.discount > 0 && (
                  <>
                    <TotalRow label="SUBTOTAL" value={rs(data.subtotal)} />
                    <TotalRow label="DISCOUNT" value={`- ${rs(data.discount)}`} />
                  </>
                )}
                <TotalRow label="TOTAL" value={rs(data.totalAmount)} strong />
                <TotalRow label="CASH PAYMENT" value={cashPaid > 0 ? rs(cashPaid) : '—'} />
                <TotalRow label={onlinePaid > 0 ? `ONLINE (${onlineLabel})` : 'ONLINE PAYMENT'} value={onlinePaid > 0 ? rs(onlinePaid) : '—'} />
                {data.cashChange ? <TotalRow label="CHANGE GIVEN" value={rs(data.cashChange)} /> : null}
                <TotalRow label="BALANCE" value={rs(data.amountDue)} strong />
              </tbody>
            </table>
          </div>

          {/* Footer */}
          <div className="mt-3 border-t-2 border-black pt-2 text-center">
            <p className={`font-extrabold ${small ? 'text-xs' : 'text-base'}`}>Thank You! <span className="font-semibold">For your trust</span></p>
            <p className="mt-1.5 text-[8px] text-gray-400">Software by Tech For Edge · 0327-5792600</p>
            {data.footerNote && (
              <p className="mt-1 whitespace-pre-line font-urdu leading-relaxed" dir="auto">
                {data.footerNote}
              </p>
            )}
          </div>
        </div>
        )}

        {/* Actions (not printed) */}
        <div className="flex gap-2 border-t border-border bg-muted/30 p-3 print:hidden">
          <button type="button" onClick={() => printBill(paper)} className="btn btn-primary h-11 flex-1 justify-center">
            <Printer className="h-4 w-4" /> Print bill
          </button>
          <button type="button" onClick={onClose} className="btn btn-outline h-11">
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * Print only the bill, on exactly the chosen paper. The bill is copied into a
 * hidden iframe with its own @page size, so the app's layout (fixed popups,
 * scroll areas, full-screen frame) can never cut or shrink it.
 *  A4   → A4 page, 10 mm margins, 190 mm wide
 *  80mm → 80 mm roll, 72 mm printable width (standard thermal head)
 *  58mm → 58 mm roll, 48 mm printable width
 */
function printBill(paper: '80mm' | '58mm' | 'a4') {
  const bill = document.getElementById('fbr-invoice');
  if (!bill) return;
  const width = paper === 'a4' ? '190mm' : paper === '80mm' ? '72mm' : '48mm';
  // Thermal rolls: the page height is measured from the bill after it renders
  // (CSS has no valid "80mm auto"; browsers silently fall back to Letter).
  const page = paper === 'a4' ? 'size: A4 portrait; margin: 10mm;' : `size: ${paper} 200mm; margin: 0;`;
  // Inline every CSS rule the app has loaded, so the print frame needs no network
  // and can never print an unstyled bill.
  const css = Array.from(document.styleSheets)
    .map((sheet) => {
      try {
        return Array.from(sheet.cssRules)
          .map((rule) => rule.cssText)
          .join('\n');
      } catch {
        return '';
      }
    })
    .join('\n')
    .replace(/<\/style/gi, '<\\/style');
  const styles = `<style>${css}</style>`;
  const htmlClass = document.documentElement.className.replace(/\bdark\b/g, '');
  const html = `<!doctype html><html class="${htmlClass}"><head><meta charset="utf-8"><title>Bill</title>${styles}
<style>
@page { ${page} }
html, body { margin: 0 !important; padding: 0 !important; background: #fff !important; height: auto !important; overflow: visible !important; }
body { -webkit-print-color-adjust: exact; print-color-adjust: exact; color: #000; }
html body #fbr-invoice[class] {
  display: block !important; visibility: visible !important; position: static !important;
  width: ${width} !important; max-width: ${width} !important; min-width: 0 !important;
  margin: ${paper === 'a4' ? '0 auto' : '0 auto'} !important; padding: ${paper === 'a4' ? '0' : '2mm 0'} !important;
  max-height: none !important; overflow: visible !important; box-shadow: none !important; border: 0 !important;
  font-size: ${paper === 'a4' ? '12px' : paper === '80mm' ? '11px' : '9.5px'} !important;
}
html body #fbr-invoice[class] * { visibility: visible !important; }
#fbr-invoice table { page-break-inside: auto; }
#fbr-invoice tr { page-break-inside: avoid; }
#fbr-invoice img { max-width: 100%; }
</style></head><body>${bill.outerHTML}</body></html>`;

  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  // Off-screen but full size: some browsers print a blank page from a 0x0 or hidden frame.
  frame.style.cssText = 'position:fixed;left:-10000px;top:0;width:900px;height:1200px;border:0;opacity:0;pointer-events:none;';
  document.body.appendChild(frame);
  let printed = false;
  frame.onload = () => {
    if (printed) return;
    printed = true;
    const w = frame.contentWindow;
    if (!w) return;
    // Wait for fonts and the logo so nothing prints half-loaded
    const imgs = Array.from(w.document.images).map((img) =>
      img.complete ? Promise.resolve() : new Promise((r) => { img.onload = img.onerror = () => r(null); })
    );
    Promise.all([...imgs, w.document.fonts?.ready ?? Promise.resolve()]).then(() => {
      if (paper !== 'a4') {
        const el = w.document.getElementById('fbr-invoice');
        const mm = Math.ceil(((el?.getBoundingClientRect().height || 700) * 25.4) / 96) + 6;
        const st = w.document.createElement('style');
        st.textContent = `@page { size: ${paper} ${mm}mm; margin: 0; }`;
        w.document.head.appendChild(st);
      }
      const done = () => frame.remove();
      w.addEventListener('afterprint', () => setTimeout(done, 300), { once: true });
      setTimeout(done, 60_000);
      w.focus();
      w.print();
    });
  };
  frame.srcdoc = html;
}

function TotalRow({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <tr>
      <th className={`w-1/2 border border-black bg-gray-100 px-1.5 py-1 text-left ${strong ? 'font-extrabold' : 'font-bold'}`}>{label}</th>
      <td className={`border border-black px-1.5 py-1 text-right ${strong ? 'text-sm font-extrabold' : 'font-semibold'}`}>{value}</td>
    </tr>
  );
}

/** Classic POS / tax-invoice slip. Tax lines appear only with the shop's own NTN/STRN. */
function TaxBill({
  data,
  format,
  cashPaid,
  onlinePaid,
  onlineLabel,
}: {
  data: ReceiptData;
  format: '80mm' | '58mm' | 'a4';
  cashPaid: number;
  onlinePaid: number;
  onlineLabel: string;
}) {
  const small = format === '58mm';
  const n = (paisas: number) => Math.round(paisas / 100).toLocaleString('en-PK');
  const registered = Boolean(data.taxStrn);
  const total = Math.round(data.totalAmount / 100);
  const tax = registered ? Math.round((total * 18) / 118) : 0;
  const qr = [`INV:${data.invoiceNumber}`, `DATE:${data.date}`, `TOTAL:${total}`, data.taxNtn ? `NTN:${data.taxNtn}` : '']
    .filter(Boolean)
    .join('|');
  return (
    <div id="fbr-invoice" className={`format-${format} space-y-3 overflow-y-auto bg-white p-5 font-mono text-xs text-black`}>
      <div className="space-y-1 border-b-2 border-black pb-2.5 text-center">
        <div className="mb-1 inline-flex items-center justify-center rounded border border-black px-2 py-0.5 font-sans text-[10px] font-bold uppercase tracking-wider">
          ★ {registered ? 'Sales Tax Invoice' : 'Sales Invoice'} ★
        </div>
        {data.shopLogoUrl && (
          // eslint-disable-next-line @next/next/no-img-element -- shop logo from Supabase Storage
          <img src={data.shopLogoUrl} alt="" className="mx-auto h-14 w-auto max-w-[60%] object-contain grayscale" />
        )}
        <h1 className={`font-sans font-bold uppercase leading-tight tracking-wider ${small ? 'text-sm' : 'text-lg'}`}>{data.shopName}</h1>
        {data.headerNote && <p className="font-sans text-[10px] font-semibold">{data.headerNote}</p>}
        {data.shopAddress && <p className="font-sans text-[10px] text-gray-700">{data.shopAddress}</p>}
        {(data.shopPhone || data.shopPhones) && (
          <p className="font-sans text-[10px] text-gray-700">{[data.shopPhone, data.shopPhones].filter(Boolean).join(' • ')}</p>
        )}
        {(data.taxNtn || data.taxStrn) && (
          <div className="flex justify-between px-1 pt-1 text-[9.5px] text-gray-800">
            {data.taxNtn && <span>NTN: <strong>{data.taxNtn}</strong></span>}
            {data.taxStrn && <span>STRN: <strong>{data.taxStrn}</strong></span>}
          </div>
        )}
      </div>

      <div className="space-y-1 border-b border-dashed border-gray-400 pb-2 text-[10.5px]">
        <Line label="Invoice #:" value={<span className="font-bold">{data.invoiceNumber}</span>} />
        <Line label="Date & Time:" value={data.date} />
        <Line label="Customer:" value={<span className="font-semibold">{data.customerName || 'Walk-in Customer'}</span>} />
        {data.customerPhone && <Line label="Contact #:" value={data.customerPhone} />}
      </div>

      <div className="space-y-1.5 border-b border-black pb-2.5">
        <div className="flex justify-between border-b border-black pb-1 text-[10.5px] font-bold">
          <span className="flex-1">Description</span>
          <span className="w-10 text-center">Qty</span>
          {!small && <span className="w-16 text-right">Rate</span>}
          <span className="w-20 text-right">Total (Rs)</span>
        </div>
        {data.items.map((item) => (
          <div key={item.id} className="border-b border-dotted border-gray-300 py-1 text-[10.5px]">
            <div className="flex items-start justify-between">
              <div className="flex-1 pr-2">
                <span className="block font-bold">{item.name}</span>
                {item.details && <span className="block text-[9.5px] font-semibold">{item.details}</span>}
                {item.imei && <span className="block text-[9.5px] font-semibold text-gray-700">IMEI: <span className="underline">{item.imei}</span></span>}
              </div>
              <span className="w-10 text-center">{item.quantity}</span>
              {!small && <span className="w-16 text-right">{n(item.unit_price)}</span>}
              <span className="w-20 text-right font-bold">{n(item.total_price)}</span>
            </div>
          </div>
        ))}
      </div>

      <div className="space-y-1 border-b-2 border-black pb-2.5 text-[11px]">
        {registered && (
          <>
            <Line label="Value excl. sales tax:" value={`Rs. ${(total - tax).toLocaleString('en-PK')}`} muted />
            <Line label="Sales tax (18%):" value={`Rs. ${tax.toLocaleString('en-PK')}`} muted />
          </>
        )}
        {data.discount > 0 && <Line label="Discount:" value={`- Rs. ${n(data.discount)}`} />}
        <div className="flex justify-between border-t border-black pt-1 text-sm font-bold">
          <span>NET PAYABLE:</span>
          <span>Rs. {total.toLocaleString('en-PK')}</span>
        </div>
        {cashPaid > 0 && <Line label="Paid (Cash):" value={<span className="font-bold">Rs. {n(cashPaid)}</span>} />}
        {onlinePaid > 0 && <Line label={`Paid (${onlineLabel}):`} value={<span className="font-bold">Rs. {n(onlinePaid)}</span>} />}
        {data.cashChange ? <Line label="Change returned:" value={<span className="font-bold">Rs. {n(data.cashChange)}</span>} /> : null}
        <Line label="Balance:" value={<span className="font-bold">Rs. {n(data.amountDue)}</span>} />
      </div>

      <div className="flex flex-col items-center space-y-1 border-b border-dashed border-gray-400 pb-2.5 pt-1 text-center">
        <div className="inline-block rounded border border-black bg-white p-1">
          <QRCodeSVG value={qr} size={small ? 72 : 90} level="M" includeMargin={false} />
        </div>
        <p className="text-[9px] text-gray-600">Invoice {data.invoiceNumber}</p>
      </div>

      <div className="space-y-1 text-center font-sans">
        <p className="text-[11px] font-bold">Thank you for shopping with us!</p>
        <p className="text-[8px] text-gray-400">Software by Tech For Edge · 0327-5792600</p>
        {data.footerNote && (
          <p className="whitespace-pre-line font-urdu text-[10px] leading-relaxed" dir="auto">
            {data.footerNote}
          </p>
        )}
      </div>
    </div>
  );
}

function Line({ label, value, muted = false }: { label: string; value: React.ReactNode; muted?: boolean }) {
  return (
    <div className={`flex justify-between gap-2 ${muted ? 'text-gray-700' : ''}`}>
      <span className="text-gray-600">{label}</span>
      <span className="text-right">{value}</span>
    </div>
  );
}
