import type { Sample } from '@/components/code';
/** Beispiel „Zahlung anlegen“ in allen Sprachen. key ist nur ein Platzhalter. */
export function createSamples(base: string, project = 'online-shop', key = 'ayvo_demo_DEIN_SCHLUESSEL'): Sample[] {
  return [
    { lang: 'curl', label: 'cURL', code: `curl ${base}/payments \\
  -H "Authorization: Bearer ${key}" \\
  -H "Idempotency-Key: bestellung-1001" \\
  -H "Content-Type: application/json" \\
  -d '{
    "projectId": "${project}",
    "orderId": "ORDER-1001",
    "amount": { "currency": "EUR", "value": "4.99" },
    "description": "Premium-Mitgliedschaft",
    "customer": { "email": "kunde@example.com" },
    "returnUrl": "https://example.com/danke"
  }'` },
    { lang: 'js', label: 'JavaScript', code: `// Nur auf dem Server ausführen, nie im Browser: der Schlüssel ist geheim.
const res = await fetch('${base}/payments', {
  method: 'POST',
  headers: {
    Authorization: \`Bearer \${process.env.AYVO_API_KEY}\`,
    'Idempotency-Key': 'bestellung-1001',
    'Content-Type': 'application/json',
  },
  body: JSON.stringify({
    projectId: '${project}',
    orderId: 'ORDER-1001',
    amount: { currency: 'EUR', value: '4.99' },
    description: 'Premium-Mitgliedschaft',
    customer: { email: 'kunde@example.com' },
    returnUrl: 'https://example.com/danke',
  }),
});
const payment = await res.json();
if (!payment.success) throw new Error(payment.error.message);
console.log(payment.checkoutUrl); // dorthin weiterleiten` },
    { lang: 'ts', label: 'TypeScript', code: `type Created = {
  success: true;
  environment: 'demo' | 'test' | 'live';
  paymentId: string;
  status: string;
  checkoutUrl: string | null;
};
type Failed = { success: false; error: { code: string; message: string } };

export async function createPayment(orderId: string, value: string): Promise<Created> {
  const res = await fetch('${base}/payments', {
    method: 'POST',
    headers: {
      Authorization: \`Bearer \${process.env.AYVO_API_KEY}\`,
      'Idempotency-Key': orderId,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      projectId: '${project}',
      orderId,
      amount: { currency: 'EUR', value },
      description: \`Bestellung \${orderId}\`,
      returnUrl: 'https://example.com/danke',
    }),
  });
  const data = (await res.json()) as Created | Failed;
  if (!data.success) throw new Error(\`\${data.error.code}: \${data.error.message}\`);
  return data;
}` },
    { lang: 'node', label: 'Node.js', code: `import express from 'express';

const app = express();

app.post('/kaufen', async (req, res) => {
  const r = await fetch('${base}/payments', {
    method: 'POST',
    headers: {
      Authorization: \`Bearer \${process.env.AYVO_API_KEY}\`,
      'Idempotency-Key': 'bestellung-1001', // deine Bestellnummer
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      projectId: '${project}',
      orderId: 'ORDER-1001',
      amount: { currency: 'EUR', value: '4.99' }, // Preis aus deiner Datenbank
      description: 'Premium-Mitgliedschaft',
      returnUrl: 'https://example.com/danke',
    }),
  });
  const payment = await r.json();
  if (!payment.success) return res.status(502).send('Bezahlen ist gerade nicht möglich.');
  res.redirect(303, payment.checkoutUrl);
});

app.listen(3000);` },
    { lang: 'python', label: 'Python', code: `import os
import requests

r = requests.post(
    "${base}/payments",
    headers={
        "Authorization": f"Bearer {os.environ['AYVO_API_KEY']}",
        "Idempotency-Key": "bestellung-1001",
    },
    json={
        "projectId": "${project}",
        "orderId": "ORDER-1001",
        "amount": {"currency": "EUR", "value": "4.99"},
        "description": "Premium-Mitgliedschaft",
        "customer": {"email": "kunde@example.com"},
        "returnUrl": "https://example.com/danke",
    },
    timeout=15,
)
payment = r.json()
if not payment["success"]:
    raise RuntimeError(payment["error"]["message"])
print(payment["checkoutUrl"])  # dorthin weiterleiten` },
    { lang: 'php', label: 'PHP', code: `<?php
$ch = curl_init('${base}/payments');
curl_setopt_array($ch, [
    CURLOPT_POST => true,
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_TIMEOUT => 15,
    CURLOPT_HTTPHEADER => [
        'Authorization: Bearer ' . getenv('AYVO_API_KEY'),
        'Idempotency-Key: bestellung-1001',
        'Content-Type: application/json',
    ],
    CURLOPT_POSTFIELDS => json_encode([
        'projectId' => '${project}',
        'orderId' => 'ORDER-1001',
        'amount' => ['currency' => 'EUR', 'value' => '4.99'],
        'description' => 'Premium-Mitgliedschaft',
        'customer' => ['email' => 'kunde@example.com'],
        'returnUrl' => 'https://example.com/danke',
    ]),
]);
$payment = json_decode(curl_exec($ch), true);
if (empty($payment['success'])) {
    throw new RuntimeException($payment['error']['message'] ?? 'Keine Antwort');
}
header('Location: ' . $payment['checkoutUrl'], true, 303);` },
  ];
}

export const verifySamples: Sample[] = [
  { lang: 'node', label: 'Node.js', code: `import { createHmac, timingSafeEqual } from 'node:crypto';
import express from 'express';

const app = express();

function isFromAyvo(rawBody, header, secret) {
  const parts = Object.fromEntries((header ?? '').split(',').map((p) => p.split('=')));
  const age = Math.abs(Date.now() / 1000 - Number(parts.t));
  if (!parts.v1 || !(age < 300)) return false; // älter als 5 Minuten: ablehnen
  const expected = createHmac('sha256', secret).update(\`\${parts.t}.\${rawBody}\`).digest();
  const given = Buffer.from(parts.v1, 'hex');
  return given.length === expected.length && timingSafeEqual(given, expected);
}

// Wichtig: den unveränderten Text prüfen, nicht das geparste JSON.
app.post('/webhooks/ayvo', express.raw({ type: 'application/json' }), async (req, res) => {
  const body = req.body.toString('utf8');
  if (!isFromAyvo(body, req.get('Ayvo-Signature'), process.env.AYVO_WEBHOOK_SECRET)) return res.sendStatus(400);
  const event = JSON.parse(body);
  if (await alreadyHandled(event.id)) return res.sendStatus(200); // Wiederholung
  if (event.type === 'payment.paid' && event.livemode) await unlockOrder(event.data.payment.orderId);
  res.sendStatus(200);
});` },
  { lang: 'ts', label: 'TypeScript', code: `import { createHmac, timingSafeEqual } from 'node:crypto';

export function isFromAyvo(rawBody: string, header: string | null, secret: string): boolean {
  const parts = Object.fromEntries((header ?? '').split(',').map((p) => p.split('=') as [string, string]));
  const age = Math.abs(Date.now() / 1000 - Number(parts.t));
  if (!parts.v1 || !(age < 300)) return false;
  const expected = createHmac('sha256', secret).update(\`\${parts.t}.\${rawBody}\`).digest();
  const given = Buffer.from(parts.v1, 'hex');
  return given.length === expected.length && timingSafeEqual(given, expected);
}

// Next.js: app/webhooks/ayvo/route.ts
export async function POST(request: Request) {
  const body = await request.text();
  if (!isFromAyvo(body, request.headers.get('Ayvo-Signature'), process.env.AYVO_WEBHOOK_SECRET!)) {
    return new Response(null, { status: 400 });
  }
  const event = JSON.parse(body);
  // event.id merken und Wiederholungen überspringen
  return new Response(null, { status: 200 });
}` },
  { lang: 'python', label: 'Python', code: `import hashlib, hmac, os, time
from flask import Flask, request

app = Flask(__name__)

def is_from_ayvo(raw: bytes, header: str, secret: str) -> bool:
    parts = dict(p.split("=", 1) for p in header.split(",") if "=" in p)
    if abs(time.time() - int(parts.get("t", 0))) > 300:
        return False
    expected = hmac.new(secret.encode(), parts["t"].encode() + b"." + raw, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, parts.get("v1", ""))

@app.post("/webhooks/ayvo")
def ayvo():
    if not is_from_ayvo(request.get_data(), request.headers.get("Ayvo-Signature", ""), os.environ["AYVO_WEBHOOK_SECRET"]):
        return "", 400
    event = request.get_json()
    # event["id"] merken und Wiederholungen überspringen
    return "", 200` },
  { lang: 'php', label: 'PHP', code: `<?php
$body = file_get_contents('php://input');
$parts = [];
foreach (explode(',', $_SERVER['HTTP_AYVO_SIGNATURE'] ?? '') as $p) {
    [$k, $v] = array_pad(explode('=', $p, 2), 2, '');
    $parts[$k] = $v;
}
$expected = hash_hmac('sha256', ($parts['t'] ?? '') . '.' . $body, getenv('AYVO_WEBHOOK_SECRET'));
if (abs(time() - (int) ($parts['t'] ?? 0)) > 300 || !hash_equals($expected, $parts['v1'] ?? '')) {
    http_response_code(400);
    exit;
}
$event = json_decode($body, true);
// $event['id'] merken und Wiederholungen überspringen
http_response_code(200);` },
];

export function statusSamples(base: string): Sample[] {
  const js = `const res = await fetch(\`${base}/payments/\${encodeURIComponent(paymentId)}\`, {
  headers: { Authorization: \`Bearer \${process.env.AYVO_API_KEY}\` },
});
const payment = await res.json();
if (payment.success && payment.status === 'paid') {
  // bezahlt
}`;
  return [
    { lang: 'curl', label: 'cURL', code: `curl ${base}/payments/ayvo_demo_NUMMER \\
  -H "Authorization: Bearer ayvo_demo_DEIN_SCHLUESSEL"` },
    { lang: 'js', label: 'JavaScript', code: js },
    { lang: 'ts', label: 'TypeScript', code: `type Status = 'pending' | 'authorized' | 'paid' | 'failed' | 'canceled' | 'expired' | 'partially_refunded' | 'refunded';

export async function paymentStatus(paymentId: string): Promise<Status> {
  const res = await fetch(\`${base}/payments/\${encodeURIComponent(paymentId)}\`, {
    headers: { Authorization: \`Bearer \${process.env.AYVO_API_KEY}\` },
  });
  const data = await res.json();
  if (!data.success) throw new Error(data.error.message);
  return data.status;
}` },
    { lang: 'node', label: 'Node.js', code: `app.get('/danke', async (req, res) => {
  const paymentId = String(req.query.paymentId ?? '');
${js.replace(/^const res /m, 'const r ').replace('await res.json()', 'await r.json()').split('\n').map((l) => `  ${l}`).join('\n').replace(/ {2}if \([\s\S]*$/, `  const paid = payment.success && payment.status === 'paid';
  res.send(paid ? 'Danke für deine Bestellung.' : 'Wir warten noch auf die Zahlung.');`)}
});` },
    { lang: 'python', label: 'Python', code: `r = requests.get(
    f"${base}/payments/{payment_id}",
    headers={"Authorization": f"Bearer {os.environ['AYVO_API_KEY']}"},
    timeout=15,
)
payment = r.json()
paid = payment["success"] and payment["status"] == "paid"` },
    { lang: 'php', label: 'PHP', code: `$ch = curl_init('${base}/payments/' . rawurlencode($paymentId));
curl_setopt_array($ch, [
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_TIMEOUT => 15,
    CURLOPT_HTTPHEADER => ['Authorization: Bearer ' . getenv('AYVO_API_KEY')],
]);
$payment = json_decode(curl_exec($ch), true);
$paid = !empty($payment['success']) && $payment['status'] === 'paid';` },
  ];
}
export function refundSamples(base: string): Sample[] {
  const js = (indent = '') => `const res = await fetch(\`${base}/payments/\${encodeURIComponent(paymentId)}/refund\`, {
  method: 'POST',
  headers: {
    Authorization: \`Bearer \${process.env.AYVO_API_KEY}\`,
    'Idempotency-Key': \`erstattung-\${paymentId}-1\`,
    'Content-Type': 'application/json',
  },
  body: JSON.stringify({
    amount: { currency: 'EUR', value: '2.00' },
    reason: 'Teil der Bestellung storniert',
  }),
});`.split('\n').map((l) => indent + l).join('\n');
  return [
    { lang: 'curl', label: 'cURL', code: `curl ${base}/payments/ayvo_demo_NUMMER/refund \\
  -H "Authorization: Bearer ayvo_demo_DEIN_SCHLUESSEL" \\
  -H "Idempotency-Key: erstattung-1001-1" \\
  -H "Content-Type: application/json" \\
  -d '{ "amount": { "currency": "EUR", "value": "2.00" }, "reason": "Teil der Bestellung storniert" }'` },
    { lang: 'js', label: 'JavaScript', code: `${js()}
const refund = await res.json();
if (!refund.success) throw new Error(refund.error.message);` },
    { lang: 'ts', label: 'TypeScript', code: `export async function refundPart(paymentId: string): Promise<string> {
${js('  ')}
  const refund = (await res.json()) as { success: true; refundId: string } | { success: false; error: { message: string } };
  if (!refund.success) throw new Error(refund.error.message);
  return refund.refundId;
}` },
    { lang: 'node', label: 'Node.js', code: `// Node.js 22 bringt fetch mit, ein Paket brauchst du nicht.
export async function refundPart(paymentId) {
${js('  ')}
  const refund = await res.json();
  if (!refund.success) throw new Error(refund.error.message);
  return refund;
}` },
    { lang: 'python', label: 'Python', code: `r = requests.post(
    f"${base}/payments/{payment_id}/refund",
    headers={
        "Authorization": f"Bearer {os.environ['AYVO_API_KEY']}",
        "Idempotency-Key": f"erstattung-{payment_id}-1",
    },
    json={"amount": {"currency": "EUR", "value": "2.00"}, "reason": "Teil der Bestellung storniert"},
    timeout=15,
)
refund = r.json()
if not refund["success"]:
    raise RuntimeError(refund["error"]["message"])` },
    { lang: 'php', label: 'PHP', code: `$ch = curl_init('${base}/payments/' . rawurlencode($paymentId) . '/refund');
curl_setopt_array($ch, [
    CURLOPT_POST => true,
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_TIMEOUT => 15,
    CURLOPT_HTTPHEADER => [
        'Authorization: Bearer ' . getenv('AYVO_API_KEY'),
        'Idempotency-Key: erstattung-' . $paymentId . '-1',
        'Content-Type: application/json',
    ],
    CURLOPT_POSTFIELDS => json_encode(['amount' => ['currency' => 'EUR', 'value' => '2.00'], 'reason' => 'Teil der Bestellung storniert']),
]);
$refund = json_decode(curl_exec($ch), true);
if (empty($refund['success'])) {
    throw new RuntimeException($refund['error']['message'] ?? 'Keine Antwort');
}` },
  ];
}
