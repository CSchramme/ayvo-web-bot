// Ersatz für die laufende Anfrage (next/headers)
export const request = { headers: new Headers({ origin: 'http://localhost:3200', host: 'localhost:3200', 'x-forwarded-for': '203.0.113.7' }), cookies: new Map<string, string>(), lastCookie: null as null | { name: string; options: Record<string, unknown> } };
