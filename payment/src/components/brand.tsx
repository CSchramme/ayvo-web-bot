import Link from 'next/link';
export const Mark = ({ size = 30 }: { size?: number }) => <img src="/mark.png" alt="" width={size} height={Math.round((size * 8) / 9)} className="mark" />;
/** Geist-Logo mit Schild, wie in allen Ayvo-Panels */
export function Wordmark() {
  return (
    <span className="inline-flex items-center gap-2.5">
      <img src="/logo-hell.svg" alt="Ayvo" width={75} height={28} className="for-dark" />
      <img src="/logo.svg" alt="Ayvo" width={75} height={28} className="for-light" />
      <span className="shield">Payment</span>
    </span>
  );
}
/** Rahmen für die Anmeldung */
export function AuthFrame({ title, text, children, foot, wide }: { title: string; text?: React.ReactNode; children: React.ReactNode; foot?: React.ReactNode; wide?: boolean }) {
  return (
    <main className="mx-auto grid min-h-dvh w-full max-w-[1120px] content-center gap-10 px-4 py-10 sm:px-8">
      <div className={wide ? 'mx-auto w-full max-w-[560px]' : 'mx-auto w-full max-w-[440px]'}>
        <div className="mb-7 px-1"><Wordmark /></div>
        <div className="card p-6 sm:p-9">
          <h1>{title}</h1>
          {text && <p className="mt-2 text-muted">{text}</p>}
          <div className="mt-6">{children}</div>
        </div>
        {foot && <p className="mt-5 px-1 text-[14.5px] text-muted">{foot}</p>}
      </div>
    </main>
  );
}
export const DocsLink = () => <Link href="/docs" className="textlink">API-Dokumentation</Link>;
