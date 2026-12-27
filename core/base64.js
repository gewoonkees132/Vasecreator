// Bytes as text: base64, and the form of it that a web address takes.

/** @param {Uint8Array} bytes @returns {string} */
export function toBase64(bytes) {
  // In slices, so a large picture never spreads into one huge argument list.
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

/** @param {string} text @returns {Uint8Array} @throws when it is not base64 */
export function fromBase64(text) {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** For a web address: - and _ in place of + and /, and no = at the end. */
export const toBase64Url = (bytes) => toBase64(bytes).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
