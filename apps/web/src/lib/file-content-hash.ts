export async function sha256HexFromBuffer(buffer: ArrayBuffer): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', buffer);
  return [...new Uint8Array(hash)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

export async function sha256HexFromFile(file: File): Promise<string> {
  return sha256HexFromBuffer(await file.arrayBuffer());
}
