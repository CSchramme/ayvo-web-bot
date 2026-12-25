'use client';
import './globals.css';
import { Failure } from '@/components/failure';
export default function GlobalError(props: { error: unknown; retry: () => void }) {
  return <html lang="de" data-theme="dark"><body><main className="mx-auto grid min-h-dvh max-w-xl content-center p-4"><Failure {...props} /></main></body></html>;
}
