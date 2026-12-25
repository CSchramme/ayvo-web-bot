import Link from 'next/link';
import { SearchX } from 'lucide-react';
import { Empty } from '@/components/ui';
export default function NotFound() {
  return <div className="card"><Empty icon={SearchX} title="Nicht gefunden">Das gibt es nicht mehr, oder deine Rolle hat hier keinen Zugriff. <Link href="/" className="textlink">Zur Übersicht</Link></Empty></div>;
}
