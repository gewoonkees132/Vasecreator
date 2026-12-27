// What this browser remembers of the page (localStorage). With storage off
// nothing is kept, and a read gives null.

export function localGet(name) {
  try { return localStorage.getItem(name); } catch { return null; }
}

export function localSet(name, value) {
  try { localStorage.setItem(name, value); } catch { /* storage off */ }
}
