'use client';
import { saveProviderKey } from '@/app/_actions/technik';
import { ActionForm, Submit, TextField } from './form';
export function ProviderKeyForm() {
  return (
    <ActionForm action={saveProviderKey} resetOnDone>
      <TextField label="Schlüssel eintragen oder ersetzen" name="key" type="password" autoComplete="off" spellCheck={false} placeholder="test_… oder live_…" hint="Im Mollie-Dashboard unter Entwickler, API-Schlüssel. Er wird geprüft, verschlüsselt gespeichert und nie wieder ganz angezeigt. Ein Live-Schlüssel allein schaltet nichts frei." />
      <div className="flex justify-end"><Submit>Prüfen und speichern</Submit></div>
    </ActionForm>
  );
}
