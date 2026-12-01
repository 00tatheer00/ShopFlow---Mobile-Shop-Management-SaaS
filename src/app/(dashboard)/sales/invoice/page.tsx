import { redirect } from 'next/navigation';

// The Invoice Form is now the New Sale screen.
export default function InvoiceFormRedirect() {
  redirect('/sales/new');
}
