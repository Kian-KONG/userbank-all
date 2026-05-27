const MV_PASTELS = [
  '#E8A87C', '#5BA0B2', '#D4A0A0', '#A8C4A2',
  '#D4A574', '#6B8CAB', '#C4B7A6', '#B8A9C9',
];

export function hashCode(str: string): number {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash |= 0;
  }
  return Math.abs(hash);
}

export function avatarColor(name: string): string {
  return MV_PASTELS[hashCode(name) % MV_PASTELS.length];
}

export function avatarInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }
  return (name.trim()[0] || '?').toUpperCase();
}

export function avatarShapeIndex(name: string): number {
  return hashCode(name) % 6;
}
