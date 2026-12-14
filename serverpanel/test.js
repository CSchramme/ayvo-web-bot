import assert from 'node:assert/strict';
import { demux, findService, sign, verify } from './lib.js';

const S = 'x'.repeat(32);
const t = sign(S, '123', 1000, 5000);
assert.equal(verify(S, t, 5500), '123', 'gültige Sitzung');
assert.equal(verify(S, t, 6001), null, 'abgelaufen');
assert.equal(verify('y'.repeat(32), t, 5500), null, 'falsches Geheimnis');
assert.equal(verify(S, t.replace('123', '124'), 5500), null, 'manipulierte Id');
assert.equal(verify(S, '', 0), null);

const frame = (n, s) => { const h = Buffer.alloc(8); h[0] = n; h.writeUInt32BE(Buffer.byteLength(s), 4); return Buffer.concat([h, Buffer.from(s)]); };
assert.equal(demux(Buffer.concat([frame(1, 'eins\n'), frame(2, 'zwei\n')])), 'eins\nzwei\n', 'Logs entpackt');
assert.equal(demux(Buffer.from('Klartext mit TTY')), 'Klartext mit TTY');

const svc = [{ container: 'ayvo-bot' }];
assert.ok(findService(svc, 'ayvo-bot'));
assert.equal(findService(svc, 'anderer'), null, 'nur Container aus services.json');
console.log('serverpanel ok');
