import { redirect } from 'next/navigation';

// Udhaar (credit) has been switched off. Old links and bookmarks land on Home.
// Past udhaar records are kept in the database, untouched.
export default function UdhaarPage() {
  redirect('/dashboard');
}
