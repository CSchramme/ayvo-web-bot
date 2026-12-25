'use client';
import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { useToast } from './toast';

export function CopyButton({ value, label = 'Kopieren', done = 'Kopiert', className = 'btn', iconOnly }: { value: string; label?: string; done?: string; className?: string; iconOnly?: boolean }) {
  const [ok, setOk] = useState(false);
  const toast = useToast();
  return (
    <button
      type="button"
      className={className}
      aria-label={iconOnly ? label : undefined}
      title={iconOnly ? label : undefined}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setOk(true);
          if (iconOnly) toast(done);
          setTimeout(() => setOk(false), 2000);
        } catch {
          toast('Der Browser erlaubt das Kopieren hier nicht. Markier den Text und kopier ihn selbst.', true);
        }
      }}
    >
      {ok ? <Check className="ic" aria-hidden /> : <Copy className="ic" aria-hidden />}
      {!iconOnly && <span aria-live="polite">{ok ? done : label}</span>}
    </button>
  );
}
