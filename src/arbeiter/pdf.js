// Liest ein ausgefülltes Ayvo-Formular: Nummer aus dem Titel, Felder mit ihrer Beschriftung. Läuft in einem eigenen Thread (arbeiter.js).
import { readFile } from 'node:fs/promises';
import { parentPort, workerData } from 'node:worker_threads';
import { PDFDocument, PDFHexString, PDFName, PDFString, PDFTextField } from 'pdf-lib';

try {
  const doc = await PDFDocument.load(await readFile(new URL(workerData.url)), { updateMetadata: false });
  const felder = doc.getForm().getFields().filter((f) => f instanceof PDFTextField).slice(0, 80).map((f) => {
    const tu = f.acroField.dict.lookup(PDFName.of('TU'));
    const label = tu instanceof PDFHexString || tu instanceof PDFString ? tu.decodeText() : f.getName();
    return { feld: f.getName(), label: label.slice(0, 200), wert: (f.getText() ?? '').replace(/\r\n?/g, '\n').trim().slice(0, 6000) };
  });
  parentPort.postMessage({ nr: Number(String(doc.getTitle() ?? '').match(/^Formular (\d{3}):/)?.[1]) || null, seiten: doc.getPageCount(), felder });
} catch (e) {
  parentPort.postMessage({ fehler: /encrypted/i.test(e.message) ? 'Die PDF ist mit einem Passwort geschützt.' : 'Die PDF ist beschädigt und lässt sich nicht lesen.' });
}
