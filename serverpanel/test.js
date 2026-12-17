import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { canUse, parseBranch, parseRepo, demux, findService, hookTargets, sign, verify, verifyHook } from './lib.js';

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
const body = Buffer.from('{"ref":"refs/heads/main"}');
const goodSig = `sha256=${createHmac('sha256', 'geheim').update(body).digest('hex')}`;
assert.ok(verifyHook('geheim', body, goodSig), 'Webhook-Signatur gültig');
assert.ok(!verifyHook('anders', body, goodSig), 'falsches Geheimnis');
assert.ok(!verifyHook('geheim', body, undefined), 'ohne Signatur');
assert.ok(!verifyHook('geheim', Buffer.from('{"ref":"x"}'), goodSig), 'veränderter Body');
const gs = [{ container: 'a', update: 'x', github: { repo: 'Org/Repo', branch: 'main' } }, { container: 'b', github: { repo: 'Org/Repo' } }, { container: 'c', update: 'x', github: { repo: 'Org/Repo', branch: 'dev' } }];
assert.deepEqual(hookTargets(gs, 'org/repo', 'refs/heads/main').map((s) => s.container), ['a'], 'nur passender Zweig mit Update');
assert.deepEqual(hookTargets(gs, 'andere/repo', 'refs/heads/main'), []);
const adm = new Set(['1']), shop = { container: 's', users: ['2'] };
assert.ok(canUse(adm, '1', shop) && canUse(adm, '2', shop), 'Leitung und freigegebene Person');
assert.ok(!canUse(adm, '3', shop) && !canUse(adm, '2', { container: 'x' }) && !canUse(adm, '2', { container: 'x', users: ['9'] }), 'alle anderen nicht, auch nicht bei fremden Containern');
assert.equal(parseRepo('ayvohome/ayvo-shop'), 'ayvohome/ayvo-shop');
assert.equal(parseRepo('https://github.com/CSchramme/ayvo-web-bot.git'), 'CSchramme/ayvo-web-bot');
assert.equal(parseRepo('github.com/x/y/tree/main'), 'x/y');
for (const bad of ['../x', 'a/b;rm -rf /', 'nur-name', 'a/b c', '', 'a/..']) assert.equal(parseRepo(bad), null, `kein Repository: ${bad}`);
assert.equal(parseBranch('feature/x-1'), 'feature/x-1');
for (const bad of ['-x', 'a..b', 'a b', '', 'a;b']) assert.equal(parseBranch(bad), null, `kein Branch: ${bad}`);
console.log('serverpanel ok');
