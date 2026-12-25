import { cx } from '@/lib/cx';
import { safeUrl } from '@/lib/format';
/** Logo des Projekts, sonst der Anfangsbuchstabe */
export function ProjectLogo({ name, url, className }: { name: string; url: string | null; className?: string }) {
  const src = safeUrl(url);
  return src?.startsWith('https://')
    ? <img src={src} alt="" width={48} height={48} className={cx('size-12 flex-none rounded-[15px] bg-white object-contain', className)} referrerPolicy="no-referrer" />
    : <span aria-hidden className={cx('grid size-12 flex-none place-items-center rounded-[15px] text-[20px] font-bold', className ?? 'bg-blue text-ink')}>{name.trim().charAt(0).toUpperCase() || '?'}</span>;
}
