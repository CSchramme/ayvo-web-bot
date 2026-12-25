import 'server-only';
import { customers, products, projects } from '@/server';
import type { Actor, Env, ProductRow } from '@/server/contract';
import { money } from './money';
import { interval } from './format';
/** Auswahllisten für Formulare: nur aktive Projekte und Produkte */
export const projectOptions = async (a: Actor, env: Env) => (await projects.list(a, env)).filter((p) => p.active).map((p) => ({ value: p.id, label: p.name }));
export type ProductOption = { value: string; label: string; projectId: string };
export async function productOptions(a: Actor, type: ProductRow['type']): Promise<ProductOption[]> {
  if (!a.permissions.includes('products.read')) return [];
  const { items } = await products.list(a, { page: 1, pageSize: 100 });
  return items.filter((p) => p.active && p.type === type).map((p) => ({ value: p.id, projectId: p.project.id, label: `${p.name}, ${money(p.amountMinor, p.currency)}${p.interval ? ` ${interval(p.interval)}` : ''}` }));
}
export async function customerOptions(a: Actor, env: Env): Promise<ProductOption[]> {
  const { items } = await customers.list(a, env, { page: 1, pageSize: 100 });
  return items.filter((c) => !c.deleted).map((c) => ({ value: c.id, projectId: c.project.id, label: c.name ? `${c.name}, ${c.email}` : c.email }));
}
