const nope = () => Response.json({ success: false, error: { code: 'not_found', message: 'Diesen Endpunkt gibt es nicht.' } }, { status: 404, headers: { 'cache-control': 'no-store' } });
export { nope as GET, nope as POST, nope as PUT, nope as PATCH, nope as DELETE };
