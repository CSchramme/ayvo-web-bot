'use client';
import { Failure } from '@/components/failure';
export default function RootError(props: { error: unknown; retry: () => void }) {
  return <main className="mx-auto grid min-h-dvh max-w-xl content-center p-4"><Failure {...props} /></main>;
}
