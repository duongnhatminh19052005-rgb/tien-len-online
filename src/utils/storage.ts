const PLAYER_ID_KEY = 'tl_player_id';
const NICKNAME_KEY = 'tl_nickname';
const AVATAR_KEY = 'tl_avatar';

const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export interface PlayerProfile {
  playerId: string;
  nickname: string;
  avatar: string;
}

export function generateRoomCode(length = 4): string {
  let code = '';
  for (let i = 0; i < length; i++) {
    code += ROOM_ALPHABET[Math.floor(Math.random() * ROOM_ALPHABET.length)];
  }
  return code;
}

function createUuidLike(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().replace(/-/g, '').slice(0, 14);
  }
  return (
    Math.random().toString(36).slice(2, 9) +
    Math.random().toString(36).slice(2, 9)
  );
}

export function getOrCreatePlayerProfile(): PlayerProfile {
  let playerId = '';
  let nickname = '';
  let avatar = '';

  try {
    playerId = window.sessionStorage.getItem(PLAYER_ID_KEY) || '';
    nickname =
      window.sessionStorage.getItem(NICKNAME_KEY) ||
      window.localStorage.getItem(NICKNAME_KEY) ||
      '';
    avatar =
      window.sessionStorage.getItem(AVATAR_KEY) ||
      window.localStorage.getItem(AVATAR_KEY) ||
      '';
  } catch {
    // ignore storage restriction
  }

  if (!playerId) {
    playerId = `p_${createUuidLike()}`;
  }
  if (!nickname) {
    nickname = `Cao Thủ ${Math.floor(10 + Math.random() * 89)}`;
  }
  if (!avatar) {
    avatar = 'dragon';
  }

  savePlayerProfile({ playerId, nickname, avatar });
  return { playerId, nickname, avatar };
}

export function savePlayerProfile(profile: PlayerProfile): void {
  try {
    window.sessionStorage.setItem(PLAYER_ID_KEY, profile.playerId);
    window.sessionStorage.setItem(NICKNAME_KEY, profile.nickname);
    window.sessionStorage.setItem(AVATAR_KEY, profile.avatar);
    window.localStorage.setItem(NICKNAME_KEY, profile.nickname);
    window.localStorage.setItem(AVATAR_KEY, profile.avatar);
  } catch {
    // ignore storage restriction
  }
}

export function normalizeRoomCodeInput(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const match = trimmed.match(/(?:^|[?&])room=([a-zA-Z0-9]+)/i);
  const candidate = match ? match[1] : trimmed;
  return candidate.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
}

export function getUrlRoomCode(): string | null {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  const raw = params.get('room');
  if (!raw) return null;
  const clean = normalizeRoomCodeInput(raw);
  return clean.length === 4 ? clean : null;
}

const ACTIVE_GUEST_ROOM_KEY = 'tl_active_guest_room';
const ACTIVE_ROOM_SESSION_KEY = 'tl_active_room_session';

export interface ActiveRoomSession {
  roomCode: string;
  role: 'host' | 'guest';
}

export function getActiveRoomSession(): ActiveRoomSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(ACTIVE_ROOM_SESSION_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ActiveRoomSession>;
      if (
        typeof parsed.roomCode === 'string' &&
        parsed.roomCode.length === 4 &&
        (parsed.role === 'host' || parsed.role === 'guest')
      ) {
        return { roomCode: parsed.roomCode, role: parsed.role };
      }
    }
    const legacyGuest = window.sessionStorage.getItem(ACTIVE_GUEST_ROOM_KEY);
    if (legacyGuest && legacyGuest.length === 4) {
      return { roomCode: legacyGuest, role: 'guest' };
    }
    return null;
  } catch {
    return null;
  }
}

export function setActiveRoomSession(session: ActiveRoomSession | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (session) {
      window.sessionStorage.setItem(
        ACTIVE_ROOM_SESSION_KEY,
        JSON.stringify(session),
      );
      if (session.role === 'guest') {
        window.sessionStorage.setItem(ACTIVE_GUEST_ROOM_KEY, session.roomCode);
      } else {
        window.sessionStorage.removeItem(ACTIVE_GUEST_ROOM_KEY);
      }
    } else {
      window.sessionStorage.removeItem(ACTIVE_ROOM_SESSION_KEY);
      window.sessionStorage.removeItem(ACTIVE_GUEST_ROOM_KEY);
    }
  } catch {
    // ignore storage restriction
  }
}

export function getActiveGuestRoom(): string | null {
  const session = getActiveRoomSession();
  return session?.role === 'guest' ? session.roomCode : null;
}

export function setActiveGuestRoom(code: string | null): void {
  setActiveRoomSession(code ? { roomCode: code, role: 'guest' } : null);
}

export function setUrlRoomCode(code: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    const url = new URL(window.location.href);
    if (code) {
      url.searchParams.set('room', code);
    } else {
      url.searchParams.delete('room');
    }
    window.history.replaceState({}, '', url.toString());
  } catch {
    // ignore history failure
  }
}
