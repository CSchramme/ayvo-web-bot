import { permanentRedirect } from 'next/navigation';
export default async function PaymentAlias({ params }: { params: Promise<{ id: string }> }) {
  permanentRedirect(`/transactions/${encodeURIComponent((await params).id)}`);
}
