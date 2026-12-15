// Demo-Modus: Solange das Produkt nicht erhältlich ist, nimmt der Shop keine Bestellungen an und zeigt einen Hinweis.
// Standard ist AN. Das Team schaltet ihn in der Verwaltung aus (state.site.demo = false).
import { save, state } from './ui.js';

state.site ??= {};
export const demoOn = () => state.site.demo !== false;
export function setDemo(on) { state.site.demo = !!on; save(); }
export const DEMO_TEXT = 'Ayvo ist noch nicht erhältlich. Der Shop ist ein Entwurf, Bestellungen sind noch nicht möglich. Trag dich auf die Warteliste ein, dann erfährst du, wann es losgeht.';
