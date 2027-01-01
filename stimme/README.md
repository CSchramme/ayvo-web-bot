# Ayvo Stimme

Spricht Texte mit eigenen Stimmen, auf dem eigenen Server und ohne Kosten pro Zeichen. Grundlage ist [Pocket TTS von Kyutai](https://github.com/kyutai-labs/pocket-tts) (Programm MIT, Modell [CC BY 4.0](https://huggingface.co/kyutai/pocket-tts), Kyutai muss genannt werden). Es läuft auf dem Prozessor, eine Grafikkarte ist nicht nötig.

- `server.mjs` ist ein kleiner Dienst davor, ohne Pakete. Nur der Bot erreicht ihn (Docker-Netz `stimme`), nach außen ist nichts offen.
- Wer sprechen darf, wer zugestimmt hat und welche Stimme wo spricht, verwaltet der Bot (`src/stimmen.js`, `src/speech.js`).
- Daten liegen im Docker-Volume `stimme_data`: das Modell (rund 450 MB, lädt beim ersten Start) und je Stimme eine Datei von etwa 7 MB. Aufnahmen werden nach der Übernahme gelöscht.

## Einrichten

`bash /opt/ayvo/aktualisieren.sh` baut und startet den Container mit. Die vier fertigen Stimmen Jürgen, Anna, Vera und Marius gehen sofort.

Für Stimmen aus dem Team braucht es einmalig ein kostenloses Konto bei Hugging Face:

1. Auf <https://huggingface.co/kyutai/pocket-tts> anmelden und die Bedingungen annehmen.
2. Mit demselben Konto unter <https://huggingface.co/settings/tokens> einen Token vom Typ „Read“ anlegen (nicht „Fine-grained“).
3. Auf dem Server in `/opt/ayvo/.env` die Zeile `HF_TOKEN=hf_…` eintragen.
4. `cd /opt/ayvo && docker compose up -d stimme`

Der Dienst prüft den Token beim Start und danach alle zehn Minuten, bis er passt, und lädt das Modell vor. Klappt etwas nicht, steht die Ursache auf `/stimme` und in der Verwaltung.

Danach nimmt jede Person ihre Stimme selbst auf: `https://team.ayvo-home.eu/stimme`. Das Management wählt sie in der Verwaltung unter KI-Hub, Sprachausgabe.

## Grenzen

- Höchstens 1.000 Zeichen auf einmal, es wird immer nur ein Text gleichzeitig gesprochen, höchstens sechs warten.
- Nur Deutsch. Eine andere Sprache braucht ein anderes Modell (`LANG` in `server.mjs`), vorhandene Stimmen müssten dann neu aufgenommen werden.

Protokoll: `docker logs --tail 50 ayvo-stimme`
