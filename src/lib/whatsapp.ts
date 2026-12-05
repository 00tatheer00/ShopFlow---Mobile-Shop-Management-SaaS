/** WhatsApp click-to-chat link. A Pakistani number (03XX…) is turned into 923XX…; no number opens contact picker. */
export function waLink(text: string, phone?: string | null): string {
  const d = (phone || '').replace(/\D/g, '');
  const intl = d.startsWith('92') ? d : d.startsWith('0') ? `92${d.slice(1)}` : d.length === 10 ? `92${d}` : '';
  return `https://wa.me/${intl.length >= 11 ? intl : ''}?text=${encodeURIComponent(text)}`;
}
