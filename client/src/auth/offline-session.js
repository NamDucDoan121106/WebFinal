// Local workspace hint only. Never a credential or proof of server authentication.
// Session storage limits recovery to the current tab; the shared marker invalidates
// other tabs on logout/account switch. No token, cookie, email or password is stored.
const TAB = 'webfinal.memberB.offlineTab.v1';
export const OFFLINE_GATE = 'webfinal.memberB.offlineGate.v1';
const MAX_AGE = 24 * 60 * 60 * 1000;
const parse = (storage, key) => JSON.parse(storage.getItem(key) || 'null');
const validId = id => (typeof id === 'number' && Number.isSafeInteger(id) && id > 0) || (typeof id === 'string' && /^[1-9]\d*$/.test(id));
export function rememberOfflineIdentity(user) {
  try {
    if (!validId(user?.id)) { forgetOfflineIdentity(); return; }
    const previous = parse(localStorage, OFFLINE_GATE);
    const marker = previous && String(previous.id) === String(user.id) && typeof previous.nonce === 'string'
      ? previous : { id: user.id, nonce: crypto.randomUUID() };
    localStorage.setItem(OFFLINE_GATE, JSON.stringify(marker));
    sessionStorage.setItem(TAB, JSON.stringify({ ...marker, verifiedAt: Date.now() }));
  } catch { /* Storage disabled: online authentication must still work. */ }
}
export function readOfflineIdentity() {
  try {
    const tab = parse(sessionStorage, TAB);
    const gate = parse(localStorage, OFFLINE_GATE);
    const age = Date.now() - tab?.verifiedAt;
    if (!validId(tab?.id) || !gate || String(tab.id) !== String(gate.id) ||
        typeof tab.nonce !== 'string' || tab.nonce !== gate.nonce ||
        !Number.isFinite(age) || age < 0 || age > MAX_AGE) return null;
    return { id: tab.id };
  } catch { return null; }
}
export function forgetOfflineIdentity() {
  try { sessionStorage.removeItem(TAB); } catch { /* unavailable */ }
  try { localStorage.removeItem(OFFLINE_GATE); } catch { /* unavailable */ }
}
