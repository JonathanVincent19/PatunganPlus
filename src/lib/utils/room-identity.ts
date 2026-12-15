export function getIdentityStorageKey(roomSlug: string): string {
  return `patungan_identity:${roomSlug}`;
}

export function loadRoomIdentity(roomSlug: string): string | null {
  if (typeof window === "undefined") {
    return null;
  }

  const key = getIdentityStorageKey(roomSlug);

  try {
    const fromLocal = window.localStorage.getItem(key);
    if (fromLocal) {
      return fromLocal;
    }
  } catch {
    // Abaikan bila localStorage diblokir
  }

  try {
    const fromSession = window.sessionStorage.getItem(key);
    if (fromSession) {
      return fromSession;
    }
  } catch {
    // Abaikan bila sessionStorage diblokir
  }

  return null;
}

export function saveRoomIdentity(roomSlug: string, participantId: string): void {
  if (typeof window === "undefined") {
    return;
  }

  const key = getIdentityStorageKey(roomSlug);

  try {
    window.localStorage.setItem(key, participantId);
  } catch {
    // Abaikan bila localStorage diblokir
  }

  try {
    window.sessionStorage.setItem(key, participantId);
  } catch {
    // Abaikan bila sessionStorage diblokir
  }
}
