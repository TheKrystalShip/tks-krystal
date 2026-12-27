// Bytes and base64, which the protocol carries them as.

const BLOB = 0x8000;

/** Bytes as base64. */
export const encoded = (bytes) => {
  let text = "";
  for (let at = 0; at < bytes.length; at += BLOB) text += String.fromCharCode(...bytes.subarray(at, at + BLOB));
  return btoa(text);
};

export const bytesOf = (base64) => Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
