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
export function getHostStorageKey(roomSlug: string): string {
  return `patungan_host:${roomSlug}`;
}
/** ID peserta milik Host yang tersimpan di browser ini (browser pembuat room). */
export function loadRoomHost(roomSlug: string): string | null {
  if (typeof window === "undefined") {
    return null;
  }
  try {
    return window.localStorage.getItem(getHostStorageKey(roomSlug));
  } catch {
    return null;
  }
}
export function saveRoomHost(roomSlug: string, participantId: string): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.localStorage.setItem(getHostStorageKey(roomSlug), participantId);
  } catch {
    // Abaikan bila localStorage diblokir
  }
}
