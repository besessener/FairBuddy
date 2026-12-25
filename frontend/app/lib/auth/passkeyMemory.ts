/** What this device knows about passkeys. Small, because every page that may offer one asks here first. */
interface Known {
  /** Whose passkey was added or used here last. */
  user: string | null;
  email: string;
  /** Empty when only the device itself knows which one it has. */
  passkeys: { id: string; isHere: boolean }[];
}

const KNOWN_KEY = "fairbuddy.passkey";
const DECLINED_KEY = "fairbuddy.passkey-declined";

function read<V>(key: string): V | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null") as V | null;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage is blocked: then this device remembers nothing.
  }
}

/** The browser knows passkeys, and this site is where they belong to. */
export function canUsePasskeys(): boolean {
  const domain = process.env.NEXT_PUBLIC_PASSKEY_DOMAIN;
  if (!domain || !("PublicKeyCredential" in window)) return false;
  const { hostname } = location;
  return hostname === domain || hostname.endsWith(`.${domain}`);
}

export function knownPasskey(): Known | null {
  const known = read<Known>(KNOWN_KEY);
  return known?.email && Array.isArray(known.passkeys) ? known : null;
}

/** Without `passkey` this device has one, and nobody can tell which. */
export function rememberPasskey(
  user: string | null,
  email: string,
  passkey?: { id: string; isHere: boolean },
): void {
  const known = knownPasskey();
  const others = known?.user === user ? known.passkeys : [];
  write(KNOWN_KEY, {
    user,
    email,
    passkeys: passkey
      ? [...others.filter(({ id }) => id !== passkey.id), passkey]
      : others,
  } satisfies Known);
}

export function forgetPasskeys(): void {
  write(KNOWN_KEY, null);
}

/** One is removed. After the last one used here, the address goes too; one of another device changes nothing. */
export function forgetPasskey(id: string): void {
  const known = knownPasskey();
  if (!known?.passkeys.some((passkey) => passkey.id === id)) return;
  const passkeys = known.passkeys.filter((passkey) => passkey.id !== id);
  write(KNOWN_KEY, passkeys.length > 0 ? { ...known, passkeys } : null);
}

/** The account of this person is gone (null) or has another address. */
export function changeKnownEmail(
  user: string | null,
  email: string | null,
): void {
  const known = knownPasskey();
  if (known?.user !== user) return;
  write(KNOWN_KEY, email && { ...known, email: email.toLowerCase() });
}

/** "Not now", for good. */
export function declinePasskey(): void {
  write(DECLINED_KEY, true);
}

export function hasDeclinedPasskey(): boolean {
  return read(DECLINED_KEY) !== null;
}
