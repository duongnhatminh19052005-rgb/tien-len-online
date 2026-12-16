import { chooseBotMove } from '../../src/ai/botEngine';
import { GameEngine } from '../../src/engine/gameEngine';
import type { SeatIndex } from '../../src/engine/types';
import type { ClientIntent, ServerMessage } from '../../src/network/protocol';

export interface Env {
  GAME_ROOM: DurableObjectNamespace;
}

function getCorsHeaders(request: Request): Record<string, string> {
  const origin = request.headers.get('Origin');
  return {
    'Access-Control-Allow-Origin': origin || '*',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': '*',
    Vary: 'Origin',
  };
}

const IDLE_CLEANUP_MS = 5 * 60_000;

interface SocketSession {
  playerId: string;
  seatIndex: SeatIndex;
}

export class GameRoom implements DurableObject {
  private engine: GameEngine | null = null;
  private roomCode = '';
  private sockets = new Map<WebSocket, SocketSession>();
  private seatSockets = new Map<SeatIndex, WebSocket>();
  private afkSeats = new Set<SeatIndex>();
  private scheduledTurnSeq: number | null = null;

  private turnTimer: ReturnType<typeof setTimeout> | null = null;
  private botTimer: ReturnType<typeof setTimeout> | null = null;
  private outOfTurnBotTimer: ReturnType<typeof setTimeout> | null = null;
  private idleCleanupTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(_state: DurableObjectState, _env: Env) {}

  async fetch(request: Request): Promise<Response> {
    const cors = getCorsHeaders(request);
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: cors });
    }

    const url = new URL(request.url);
    const match = url.pathname.match(/^\/ws\/([a-zA-Z0-9]+)\/?$/);
    if (match?.[1] && !this.roomCode) {
      this.roomCode = match[1].toUpperCase();
    }

    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return new Response('Expected Upgrade: websocket', {
        status: 426,
        headers: cors,
      });
    }

    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    server.accept();

    server.addEventListener('message', (event) => {
      this.handleMessage(server, event.data);
    });
    server.addEventListener('close', () => {
      this.handleDisconnect(server);
    });
    server.addEventListener('error', () => {
      this.handleDisconnect(server);
    });

    return new Response(null, {
      status: 101,
      webSocket: client,
    });
  }

  private safeSend(ws: WebSocket, msg: ServerMessage): void {
    try {
      ws.send(JSON.stringify(msg));
    } catch {
      // socket closed or broken; cleanup runs on close/error
    }
  }

  private clearPlayTimers(): void {
    this.scheduledTurnSeq = null;
    if (this.turnTimer !== null) {
      clearTimeout(this.turnTimer);
      this.turnTimer = null;
    }
    if (this.botTimer !== null) {
      clearTimeout(this.botTimer);
      this.botTimer = null;
    }
    if (this.outOfTurnBotTimer !== null) {
      clearTimeout(this.outOfTurnBotTimer);
      this.outOfTurnBotTimer = null;
    }
  }

  private markHumanActive(seatIndex: SeatIndex): boolean {
    this.afkSeats.delete(seatIndex);
    const eng = this.engine;
    if (!eng) return false;
    const seat = eng.seats[seatIndex];
    if (seat.slotType === 'HUMAN' && !seat.isOnline) {
      eng.setPlayerOnline(seatIndex, true);
      return true;
    }
    return false;
  }

  private clearIdleCleanupTimer(): void {
    if (this.idleCleanupTimer !== null) {
      clearTimeout(this.idleCleanupTimer);
      this.idleCleanupTimer = null;
    }
  }

  private scheduleIdleCleanupIfEmpty(): void {
    if (this.sockets.size > 0 || !this.engine) return;
    this.clearIdleCleanupTimer();
    this.idleCleanupTimer = setTimeout(() => {
      this.idleCleanupTimer = null;
      if (this.sockets.size === 0) {
        this.clearPlayTimers();
        this.afkSeats.clear();
        this.engine = null;
      }
    }, IDLE_CLEANUP_MS);
  }

  private bindSession(ws: WebSocket, playerId: string, seatIndex: SeatIndex): void {
    this.clearIdleCleanupTimer();
    this.afkSeats.delete(seatIndex);
    const prev = this.seatSockets.get(seatIndex);
    if (prev && prev !== ws) {
      this.sockets.delete(prev);
      this.seatSockets.delete(seatIndex);
      try {
        prev.close(4009, 'Replaced by new session');
      } catch {
        // ignore close error on replaced socket
      }
    }
    this.sockets.set(ws, { playerId, seatIndex });
    this.seatSockets.set(seatIndex, ws);
  }

  private broadcastState(nowMs: number, excludeWs?: WebSocket): void {
    const eng = this.engine;
    if (!eng) return;
    for (const [sock, sess] of this.sockets) {
      if (excludeWs && sock === excludeWs) continue;
      this.safeSend(sock, {
        type: 'STATE_SYNC',
        state: eng.getSanitizedStateForPlayer(sess.seatIndex, nowMs),
      });
    }
  }

  private broadcastToAll(msg: ServerMessage): void {
    for (const sock of this.sockets.keys()) {
      this.safeSend(sock, msg);
    }
  }

  private syncAndSchedule(excludeWsFromSync?: WebSocket): void {
    this.broadcastState(Date.now(), excludeWsFromSync);
    this.scheduleTimers();
  }

  private scheduleTimers(): void {
    const eng = this.engine;
    if (!eng || eng.phase !== 'PLAYING' || eng.currentTurnSeat === null) {
      this.clearPlayTimers();
      return;
    }

    if (this.scheduledTurnSeq === eng.turnSeq && this.turnTimer !== null) {
      return;
    }

    this.clearPlayTimers();
    this.scheduledTurnSeq = eng.turnSeq;

    const activeTurnSeat = eng.currentTurnSeat;
    const expectedTurnSeq = eng.turnSeq;
    const seatObj = eng.seats[activeTurnSeat];
    const elapsed = Math.max(0, Date.now() - eng.turnStartTimeMs);
    const remainingMs = Math.max(1_000, eng.turnDurationMs - elapsed);

    this.turnTimer = setTimeout(() => {
      const cur = this.engine;
      if (
        !cur ||
        cur.phase !== 'PLAYING' ||
        cur.turnSeq !== expectedTurnSeq
      ) {
        return;
      }
      const actualElapsed = Date.now() - cur.turnStartTimeMs;
      if (actualElapsed < cur.turnDurationMs - 250) {
        this.scheduledTurnSeq = null;
        this.scheduleTimers();
        return;
      }
      if (cur.seats[activeTurnSeat].slotType === 'HUMAN') {
        this.afkSeats.add(activeTurnSeat);
      }
      cur.handleTurnTimeout(Date.now());
      this.syncAndSchedule();
    }, remainingMs);

    // Out-of-turn bot chop check (TLMN 4 Đôi thông chop) — strictly BOT seats only
    if (eng.rules.region === 'TLMN' && eng.tableCombo !== null) {
      for (const s of eng.seats) {
        if (
          s.slotType === 'BOT' &&
          s.finishRank === null &&
          !s.isConged &&
          s.seatIndex !== eng.lastPlayedBy &&
          s.seatIndex !== activeTurnSeat
        ) {
          const chopCards = chooseBotMove(s.hand, eng.tableCombo, eng.rules, {
            mustIncludeCardId: null,
            opponentCardCounts: eng.seats
              .filter(
                (o) =>
                  o.seatIndex !== s.seatIndex &&
                  o.slotType !== 'OPEN' &&
                  o.finishRank === null,
              )
              .map((o) => o.hand.length),
            nextOpponentCardCount: 13,
            isOutOfTurn: true,
          });
          if (chopCards && chopCards.length > 0) {
            const targetSeat = s.seatIndex;
            this.outOfTurnBotTimer = setTimeout(() => {
              const cur = this.engine;
              if (
                !cur ||
                cur.phase !== 'PLAYING' ||
                cur.turnSeq !== expectedTurnSeq ||
                cur.tableCombo === null ||
                cur.seats[targetSeat].slotType !== 'BOT'
              ) {
                return;
              }
              const res = cur.playCards(
                targetSeat,
                chopCards.map((c) => c.id),
                Date.now(),
              );
              if (res.ok) {
                this.syncAndSchedule();
              }
            }, 1500);
            break;
          }
        }
      }
    }

    // Active turn bot AI execution — strictly BOT seats only
    if (seatObj.slotType === 'BOT') {
      const isRoundOpening =
        eng.tablePlayHistory.length === 0 &&
        eng.seats.every((s) => s.slotType === 'OPEN' || s.hand.length === 13);
      const delay =
        1100 + Math.floor(Math.random() * 701) + (isRoundOpening ? 900 : 0);

      this.botTimer = setTimeout(() => {
        const cur = this.engine;
        if (
          !cur ||
          cur.phase !== 'PLAYING' ||
          cur.currentTurnSeat !== activeTurnSeat ||
          cur.turnSeq !== expectedTurnSeq ||
          cur.seats[activeTurnSeat].slotType !== 'BOT'
        ) {
          return;
        }

        const botSeat = cur.seats[activeTurnSeat];
        const nextIdx = ((activeTurnSeat + 1) % 4) as SeatIndex;
        const move = chooseBotMove(botSeat.hand, cur.tableCombo, cur.rules, {
          mustIncludeCardId: cur.mustIncludeCardId,
          opponentCardCounts: cur.seats
            .filter(
              (o) =>
                o.seatIndex !== activeTurnSeat &&
                o.slotType !== 'OPEN' &&
                o.finishRank === null &&
                !o.isConged,
            )
            .map((o) => o.hand.length),
          nextOpponentCardCount: cur.seats[nextIdx].hand.length,
        });

        if (move && move.length > 0) {
          const res = cur.playCards(
            activeTurnSeat,
            move.map((c) => c.id),
            Date.now(),
          );
          if (!res.ok) {
            cur.handleTurnTimeout(Date.now());
          }
        } else {
          const passRes = cur.passTurn(activeTurnSeat, Date.now());
          if (!passRes.ok) {
            cur.handleTurnTimeout(Date.now());
          }
        }
        this.syncAndSchedule();
      }, delay);
    }
  }

  private closeSoon(ws: WebSocket, code: number, reason: string): void {
    setTimeout(() => {
      try {
        ws.close(code, reason);
      } catch {
        // socket already closed
      }
    }, 50);
  }

  private handleMessage(ws: WebSocket, raw: string | ArrayBuffer): void {
    if (typeof raw !== 'string') return;
    let intent: ClientIntent;
    try {
      intent = JSON.parse(raw) as ClientIntent;
    } catch {
      return;
    }
    if (!intent || typeof intent.type !== 'string') return;

    if (intent.type === 'PING') {
      const sess = this.sockets.get(ws);
      if (sess && this.markHumanActive(sess.seatIndex)) {
        this.broadcastState(Date.now());
      }
      this.safeSend(ws, { type: 'PONG', ts: intent.ts });
      return;
    }

    const code = this.roomCode || 'ROOM';

    if (intent.type === 'CREATE_ROOM') {
      const now = Date.now();
      if (!this.engine) {
        this.engine = new GameEngine(
          code,
          intent.playerId,
          intent.nickname,
          intent.avatar,
        );
        if (intent.initialRules) {
          this.engine.setRules(intent.initialRules);
        }
        this.afkSeats.clear();
        this.bindSession(ws, intent.playerId, 0);
        this.safeSend(ws, {
          type: 'JOIN_ACCEPTED',
          seatIndex: 0,
          state: this.engine.getSanitizedStateForPlayer(0, now),
        });
        this.syncAndSchedule(ws);
        return;
      }

      if (this.engine.seats[0].playerId === intent.playerId) {
        const res = this.engine.joinHuman(
          intent.playerId,
          intent.nickname,
          intent.avatar,
        );
        if (!res.ok || res.seatIndex === undefined) {
          this.safeSend(ws, {
            type: 'JOIN_REJECTED',
            reason: res.error || 'Không thể khôi phục ghế chủ phòng.',
          });
          this.closeSoon(ws, 4003, 'Host rejoin rejected');
          return;
        }
        this.bindSession(ws, intent.playerId, res.seatIndex);
        this.safeSend(ws, {
          type: 'JOIN_ACCEPTED',
          seatIndex: res.seatIndex,
          state: this.engine.getSanitizedStateForPlayer(res.seatIndex, now),
        });
        this.syncAndSchedule(ws);
        return;
      }

      this.safeSend(ws, {
        type: 'ROOM_TAKEN',
        reason: 'Mã phòng đã được sử dụng.',
      });
      this.closeSoon(ws, 4008, 'Room code already taken');
      return;
    }

    if (intent.type === 'JOIN_ROOM') {
      if (!this.engine) {
        this.safeSend(ws, {
          type: 'JOIN_REJECTED',
          reason: `Không tìm thấy phòng "${code}". Kiểm tra lại mã phòng hoặc bảo chủ phòng tạo phòng trước.`,
        });
        this.closeSoon(ws, 4004, 'Room not found');
        return;
      }

      const res = this.engine.joinHuman(
        intent.playerId,
        intent.nickname,
        intent.avatar,
      );
      if (!res.ok || res.seatIndex === undefined) {
        this.safeSend(ws, {
          type: 'JOIN_REJECTED',
          reason: res.error || 'Không thể vào phòng.',
        });
        this.closeSoon(ws, 4003, 'Join rejected');
        return;
      }

      const now = Date.now();
      this.bindSession(ws, intent.playerId, res.seatIndex);
      this.safeSend(ws, {
        type: 'JOIN_ACCEPTED',
        seatIndex: res.seatIndex,
        state: this.engine.getSanitizedStateForPlayer(res.seatIndex, now),
      });
      this.syncAndSchedule(ws);
      return;
    }

    const session = this.sockets.get(ws);
    const eng = this.engine;
    if (!session || !eng) {
      this.safeSend(ws, {
        type: 'ACTION_ERROR',
        error: 'Phiên kết nối chưa sẵn sàng, vui lòng thử lại.',
      });
      return;
    }

    if (intent.type === 'LEAVE_ROOM') {
      this.sockets.delete(ws);
      this.afkSeats.delete(session.seatIndex);
      if (this.seatSockets.get(session.seatIndex) === ws) {
        this.seatSockets.delete(session.seatIndex);
      }
      try {
        ws.close(1000, 'Left room');
      } catch {
        // ignore
      }

      if (session.seatIndex === 0) {
        const remaining = [...this.sockets.keys()];
        this.sockets.clear();
        this.seatSockets.clear();
        this.afkSeats.clear();
        this.clearPlayTimers();
        this.clearIdleCleanupTimer();
        this.engine = null;
        for (const sock of remaining) {
          this.safeSend(sock, {
            type: 'HOST_CLOSING',
            reason: 'Chủ phòng đã đóng phòng.',
          });
          try {
            sock.close(1000, 'Host closed room');
          } catch {
            // ignore
          }
        }
        return;
      }

      if (eng.phase !== 'PLAYING') {
        eng.kickHumanSeat(session.seatIndex);
        this.syncAndSchedule();
      } else {
        eng.setPlayerOnline(session.seatIndex, false);
        this.broadcastState(Date.now());
      }
      this.scheduleIdleCleanupIfEmpty();
      return;
    }

    const reactivated = this.markHumanActive(session.seatIndex);

    if (intent.type === 'SELECT_CARDS') {
      if (reactivated) {
        this.broadcastState(Date.now());
      }
      return;
    }

    if (intent.type === 'SET_RULES') {
      if (session.seatIndex !== 0) {
        this.safeSend(ws, {
          type: 'ACTION_ERROR',
          error: 'Chỉ chủ phòng mới có thể thay đổi luật chơi.',
        });
        return;
      }
      const res = eng.setRules(intent.rules);
      if (!res.ok) {
        this.safeSend(ws, {
          type: 'ACTION_ERROR',
          error: res.error || 'Không thể cập nhật luật chơi.',
        });
        return;
      }
      this.syncAndSchedule();
      return;
    }

    if (intent.type === 'TOGGLE_SEAT_SLOT') {
      if (session.seatIndex !== 0) {
        this.safeSend(ws, {
          type: 'ACTION_ERROR',
          error: 'Chỉ chủ phòng mới có thể điều chỉnh ghế ngồi.',
        });
        return;
      }
      const res = eng.toggleSeatSlot(intent.seatIndex);
      if (!res.ok) {
        this.safeSend(ws, {
          type: 'ACTION_ERROR',
          error: res.error || 'Không thể đổi trạng thái ghế.',
        });
        return;
      }
      this.syncAndSchedule();
      return;
    }

    if (intent.type === 'START_ROUND') {
      if (session.seatIndex !== 0) {
        this.safeSend(ws, {
          type: 'ACTION_ERROR',
          error: 'Chỉ chủ phòng mới có thể bắt đầu ván đấu.',
        });
        return;
      }
      this.afkSeats.clear();
      this.scheduledTurnSeq = null;
      const res = eng.startRound(Date.now());
      if (!res.ok) {
        this.safeSend(ws, {
          type: 'ACTION_ERROR',
          error: res.error || 'Không thể bắt đầu ván đấu.',
        });
        return;
      }
      this.syncAndSchedule();
      return;
    }

    if (intent.type === 'RETURN_TO_LOBBY') {
      if (session.seatIndex !== 0) {
        this.safeSend(ws, {
          type: 'ACTION_ERROR',
          error: 'Chỉ chủ phòng mới có thể quay về phòng chờ.',
        });
        return;
      }
      this.afkSeats.clear();
      this.scheduledTurnSeq = null;
      eng.returnToLobby();
      this.syncAndSchedule();
      return;
    }

    if (intent.type === 'TOGGLE_READY') {
      eng.toggleReady(session.seatIndex);
      this.syncAndSchedule();
      return;
    }

    if (intent.type === 'PLAY_CARDS') {
      const now = Date.now();
      const res = eng.playCards(session.seatIndex, intent.cardIds, now);
      if (!res.ok) {
        if (res.error) {
          this.safeSend(ws, { type: 'ACTION_ERROR', error: res.error });
        }
        this.safeSend(ws, {
          type: 'STATE_SYNC',
          state: eng.getSanitizedStateForPlayer(session.seatIndex, now),
        });
        if (reactivated) {
          this.broadcastState(now, ws);
        }
        return;
      }
      this.syncAndSchedule();
      return;
    }

    if (intent.type === 'PASS_TURN') {
      const now = Date.now();
      const res = eng.passTurn(session.seatIndex, now);
      if (!res.ok) {
        if (res.error) {
          this.safeSend(ws, { type: 'ACTION_ERROR', error: res.error });
        }
        this.safeSend(ws, {
          type: 'STATE_SYNC',
          state: eng.getSanitizedStateForPlayer(session.seatIndex, now),
        });
        if (reactivated) {
          this.broadcastState(now, ws);
        }
        return;
      }
      this.syncAndSchedule();
      return;
    }

    if (intent.type === 'SEND_EMOTE') {
      if (reactivated) {
        this.broadcastState(Date.now());
      }
      const id = `em-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      this.broadcastToAll({
        type: 'EMOTE_EVENT',
        seatIndex: session.seatIndex,
        emote: intent.emote,
        id,
      });
      return;
    }

    if (intent.type === 'SEND_TAUNT') {
      if (reactivated) {
        this.broadcastState(Date.now());
      }
      const cleanText = String(intent.text).trim().slice(0, 48);
      if (!cleanText) return;
      const id = `tn-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      this.broadcastToAll({
        type: 'TAUNT_EVENT',
        seatIndex: session.seatIndex,
        text: cleanText,
        id,
      });
    }
  }

  private handleDisconnect(ws: WebSocket): void {
    const session = this.sockets.get(ws);
    if (!session) return;
    this.sockets.delete(ws);

    if (this.seatSockets.get(session.seatIndex) === ws) {
      this.seatSockets.delete(session.seatIndex);
      if (this.engine) {
        this.engine.setPlayerOnline(session.seatIndex, false);
        this.broadcastState(Date.now());
      }
    }

    this.scheduleIdleCleanupIfEmpty();
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const cors = getCorsHeaders(request);
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: cors });
    }

    const url = new URL(request.url);
    if (url.pathname === '/' || url.pathname === '/health') {
      return Response.json(
        { ok: true, service: 'tien-len-worker' },
        { headers: cors },
      );
    }

    const wsMatch = url.pathname.match(/^\/ws\/([a-zA-Z0-9]+)\/?$/);
    if (!wsMatch) {
      return Response.json(
        { ok: false, error: 'Not found' },
        { status: 404, headers: cors },
      );
    }

    const roomCode = wsMatch[1].toUpperCase();
    if (!/^[A-Z0-9]{4}$/.test(roomCode)) {
      return Response.json(
        { ok: false, error: 'Mã phòng phải gồm đúng 4 ký tự chữ/số.' },
        { status: 400, headers: cors },
      );
    }

    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return new Response('Expected Upgrade: websocket', {
        status: 426,
        headers: cors,
      });
    }

    const id = env.GAME_ROOM.idFromName(roomCode);
    const stub = env.GAME_ROOM.get(id);
    return stub.fetch(request);
  },
};
