import type { Tx } from './db';
import { APP_PERMISSIONS, ROLE_LABELS, ROLE_PERMISSIONS } from './permissions';

/** Rollen und Rechte in die Datenbank spiegeln. Quelle ist permissions.ts, zurückgenommene Rechte verschwinden. */
export async function syncRoles(tx: Tx) {
  await tx.permission.createMany({ data: APP_PERMISSIONS.map((key) => ({ key })), skipDuplicates: true });
  await tx.permission.deleteMany({ where: { key: { notIn: [...APP_PERMISSIONS] } } });
  const perms = new Map((await tx.permission.findMany()).map((p) => [p.key, p.id]));
  for (const key of Object.keys(ROLE_PERMISSIONS) as (keyof typeof ROLE_PERMISSIONS)[]) {
    const role = await tx.role.upsert({ where: { key }, create: { key, name: ROLE_LABELS[key] }, update: { name: ROLE_LABELS[key] } });
    const ids = ROLE_PERMISSIONS[key].map((p) => perms.get(p)!);
    await tx.rolePermission.deleteMany({ where: { roleId: role.id, permissionId: { notIn: ids } } });
    await tx.rolePermission.createMany({ data: ids.map((permissionId) => ({ roleId: role.id, permissionId })), skipDuplicates: true });
  }
}
