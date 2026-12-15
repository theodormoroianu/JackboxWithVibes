const KEY = "partybox.identity";

export interface Identity {
  playerId: string | null;
  name: string;
}

export function loadIdentity(storage: Storage = localStorage): Identity {
  try {
    const raw = storage.getItem(KEY);
    if (raw) {
      const data = JSON.parse(raw) as Partial<Identity>;
      return { playerId: data.playerId ?? null, name: data.name ?? "" };
    }
  } catch {
    /* ignore corrupt storage */
  }
  return { playerId: null, name: "" };
}

export function saveIdentity(
  identity: Identity,
  storage: Storage = localStorage,
): void {
  storage.setItem(KEY, JSON.stringify(identity));
}
