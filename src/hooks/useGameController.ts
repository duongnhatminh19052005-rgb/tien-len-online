import { useCallback, useEffect, useRef, useState } from 'react';
import { chooseBotMove } from '../ai/botEngine';
import { GameEngine, TURN_DURATION_MS } from '../engine/gameEngine';
import type {
  EmoteId,
  GameBanner,
  GameRules,
  SanitizedRoomState,
  SeatIndex,
} from '../engine/types';
import { MqttRoomManager } from '../network/mqttRoomManager';
import {
  composeSanitizedRoomState,
  type ConnectionStatus,
  type MqttPrivateHandPayload,
  type MqttRoomStatePayload,
  type RoomEmoteSnapshot,
  type RoomTauntSnapshot,
} from '../network/protocol';
import { soundEngine } from '../utils/sound';
import {
  generateRoomCode,
  getActiveGuestRoom,
  getOrCreatePlayerProfile,
  getUrlRoomCode,
  normalizeRoomCodeInput,
  savePlayerProfile,
  setActiveGuestRoom,
  setUrlRoomCode,
  type PlayerProfile,
} from '../utils/storage';
import {
  applyTableTheme,
  getStoredTheme,
  type TableThemeId,
} from '../utils/theme';
import { voiceEngine } from '../utils/voice';

export interface ActiveEmote {
  id: string;
  emote: EmoteId;
}

export interface ActiveTaunt {
  id: string;
  text: string;
}

export function useGameController() {
  const [profile, setProfile] = useState<PlayerProfile>(() =>
    getOrCreatePlayerProfile(),
  );
  const [roomState, setRoomState] = useState<SanitizedRoomState | null>(null);
  const [connectionStatus, setConnectionStatus] =
    useState<ConnectionStatus>('idle');
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [activeEmotes, setActiveEmotes] = useState<
    Partial<Record<SeatIndex, ActiveEmote>>
  >({});
  const [activeTaunts, setActiveTaunts] = useState<
    Partial<Record<SeatIndex, ActiveTaunt>>
  >({});
  const [activeBanner, setActiveBanner] = useState<GameBanner | null>(null);
  const [soundMuted, setSoundMuted] = useState<boolean>(() =>
    soundEngine.isMuted(),
  );
  const [voiceEnabled, setVoiceEnabled] = useState<boolean>(() =>
    voiceEngine.isEnabled(),
  );
  const [tableTheme, setTableThemeState] = useState<TableThemeId>(() =>
    getStoredTheme(),
  );

  const engineRef = useRef<GameEngine | null>(null);
  const transportRef = useRef<MqttRoomManager | null>(null);
  const isHostRef = useRef(false);
  const hostPlayerIdRef = useRef<string>(profile.playerId);

  // Host MQTT sync state
  const stateSeqRef = useRef(0);
  const lastPublishedEmoteRef = useRef<RoomEmoteSnapshot | null>(null);
  const lastPublishedTauntRef = useRef<RoomTauntSnapshot | null>(null);
  const lastHandPayloadsRef = useRef<Map<string, string>>(new Map());

  // Guest MQTT sync state
  const guestPublicStateRef = useRef<MqttRoomStatePayload | null>(null);
  const guestPrivateHandRef = useRef<Extract<
    MqttPrivateHandPayload,
    { status: 'ACCEPTED' }
  > | null>(null);
  const guestSeenEmoteIdRef = useRef<string | null>(null);
  const guestSeenTauntIdRef = useRef<string | null>(null);
  const guestInitializedSnapshotRef = useRef(false);

  const turnTimerRef = useRef<number | null>(null);
  const botTimerRef = useRef<number | null>(null);
  const outOfTurnBotTimerRef = useRef<number | null>(null);
  const playSoundTimerRef = useRef<number | null>(null);
  const hostStartTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const bannerTimerRef = useRef<number | null>(null);
  const emoteTimersRef = useRef<Partial<Record<SeatIndex, number>>>({});
  const tauntTimersRef = useRef<Partial<Record<SeatIndex, number>>>({});

  const prevRoundRef = useRef(0);
  const prevTurnSeqRef = useRef(0);
  const prevPhaseRef = useRef<string | null>(null);
  const prevPlayIdRef = useRef<string | null>(null);
  const prevBannerIdRef = useRef<string | null>(null);
  const prevLastActionsRef = useRef<Record<number, string | null>>({});

  const clearTimers = useCallback(() => {
    if (turnTimerRef.current !== null) {
      window.clearTimeout(turnTimerRef.current);
      turnTimerRef.current = null;
    }
    if (botTimerRef.current !== null) {
      window.clearTimeout(botTimerRef.current);
      botTimerRef.current = null;
    }
    if (outOfTurnBotTimerRef.current !== null) {
      window.clearTimeout(outOfTurnBotTimerRef.current);
      outOfTurnBotTimerRef.current = null;
    }
    if (playSoundTimerRef.current !== null) {
      window.clearTimeout(playSoundTimerRef.current);
      playSoundTimerRef.current = null;
    }
    if (hostStartTimerRef.current !== null) {
      window.clearTimeout(hostStartTimerRef.current);
      hostStartTimerRef.current = null;
    }
  }, []);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
    }, 2800);
  }, []);

  const triggerEmote = useCallback(
    (seatIndex: SeatIndex, emote: EmoteId, id: string) => {
      soundEngine.playEmotePop();
      setActiveEmotes((prev) => ({
        ...prev,
        [seatIndex]: { id, emote },
      }));
      const oldTimer = emoteTimersRef.current[seatIndex];
      if (oldTimer !== undefined) {
        window.clearTimeout(oldTimer);
      }
      emoteTimersRef.current[seatIndex] = window.setTimeout(() => {
        setActiveEmotes((prev) => {
          const next = { ...prev };
          delete next[seatIndex];
          return next;
        });
      }, 2600);
    },
    [],
  );

  const triggerTaunt = useCallback(
    (seatIndex: SeatIndex, text: string, id: string) => {
      soundEngine.playEmotePop();
      setActiveTaunts((prev) => ({
        ...prev,
        [seatIndex]: { id, text },
      }));
      const oldTimer = tauntTimersRef.current[seatIndex];
      if (oldTimer !== undefined) {
        window.clearTimeout(oldTimer);
      }
      tauntTimersRef.current[seatIndex] = window.setTimeout(() => {
        setActiveTaunts((prev) => {
          const next = { ...prev };
          delete next[seatIndex];
          return next;
        });
      }, 3200);
    },
    [],
  );

  const triggerBanner = useCallback((banner: GameBanner) => {
    if (prevBannerIdRef.current === banner.id) return;
    prevBannerIdRef.current = banner.id;
    setActiveBanner(banner);
    if (bannerTimerRef.current !== null) {
      window.clearTimeout(bannerTimerRef.current);
    }
    bannerTimerRef.current = window.setTimeout(() => {
      setActiveBanner(null);
    }, 2800);
  }, []);

  const applyStateWithEffects = useCallback(
    (nextState: SanitizedRoomState) => {
      // Deal sound on new round start
      if (
        nextState.roundNumber > prevRoundRef.current &&
        nextState.phase === 'PLAYING'
      ) {
        soundEngine.playCardDeal();
      }
      prevRoundRef.current = nextState.roundNumber;

      // Play sound synced with card fly-in arrival on the center pile
      const lastEntry =
        nextState.tablePlayHistory[nextState.tablePlayHistory.length - 1] ??
        null;
      if (lastEntry && lastEntry.id !== prevPlayIdRef.current) {
        prevPlayIdRef.current = lastEntry.id;
        if (playSoundTimerRef.current !== null) {
          window.clearTimeout(playSoundTimerRef.current);
        }
        const entrySnapshot = lastEntry;
        playSoundTimerRef.current = window.setTimeout(() => {
          playSoundTimerRef.current = null;
          if (entrySnapshot.isChop) {
            soundEngine.playChopImpact();
          } else if (
            entrySnapshot.combo.type === 'FOUR_OF_A_KIND' ||
            entrySnapshot.combo.type === 'THREE_CONSECUTIVE_PAIRS' ||
            entrySnapshot.combo.type === 'FOUR_CONSECUTIVE_PAIRS'
          ) {
            soundEngine.playSpecialCombo();
          } else {
            soundEngine.playCardSlap(entrySnapshot.combo.length);
          }
        }, 140);
      } else if (!lastEntry) {
        prevPlayIdRef.current = null;
      }

      // Pass sound when a seat transitions to "Bỏ lượt"
      for (const seat of nextState.seats) {
        const prevAct = prevLastActionsRef.current[seat.seatIndex];
        if (seat.lastAction === 'Bỏ lượt' && prevAct !== 'Bỏ lượt') {
          soundEngine.playPass();
        }
        prevLastActionsRef.current[seat.seatIndex] = seat.lastAction;
      }

      // Banner display + Vietnamese voice callouts
      let announcedBannerThisTick = false;
      if (
        nextState.lastBanner &&
        nextState.lastBanner.id !== prevBannerIdRef.current
      ) {
        triggerBanner(nextState.lastBanner);
        voiceEngine.announceBanner(nextState.lastBanner.kind);
        announcedBannerThisTick = true;
        if (
          nextState.lastBanner.kind === 'TOI_TRANG' ||
          nextState.lastBanner.kind === 'CONG'
        ) {
          soundEngine.playChopImpact();
        }
      }

      // Turn ding when it becomes local player's turn
      if (
        nextState.phase === 'PLAYING' &&
        nextState.currentTurnSeat === nextState.mySeat &&
        nextState.turnSeq !== prevTurnSeqRef.current
      ) {
        soundEngine.playTurnDing();
      }
      prevTurnSeqRef.current = nextState.turnSeq;

      // Victory / defeat sound + "Nhất rồi!" voice callout on round end
      if (
        nextState.phase === 'ROUND_END' &&
        prevPhaseRef.current !== 'ROUND_END' &&
        nextState.roundResults
      ) {
        const mine = nextState.roundResults.find(
          (r) => r.seatIndex === nextState.mySeat,
        );
        if (mine?.placement === 1) {
          soundEngine.playVictoryFanfare();
          if (!announcedBannerThisTick) {
            voiceEngine.announceFirstPlace();
          }
        } else {
          soundEngine.playDefeatTone();
          if (!announcedBannerThisTick) {
            voiceEngine.announceFirstPlace();
          }
        }
      }
      prevPhaseRef.current = nextState.phase;

      setRoomState(nextState);
    },
    [triggerBanner],
  );

  const publishHostSnapshot = useCallback((forceHandPlayerId?: string) => {
    const engine = engineRef.current;
    const transport = transportRef.current;
    if (!engine || !isHostRef.current || !transport) return;

    const sessionId = transport.getSessionId();
    if (!sessionId) return;

    const now = Date.now();
    stateSeqRef.current += 1;
    const seq = stateSeqRef.current;

    const elapsed =
      engine.phase === 'PLAYING' ? Math.max(0, now - engine.turnStartTimeMs) : 0;
    const turnRemainingMs =
      engine.phase === 'PLAYING'
        ? Math.max(0, engine.turnDurationMs - elapsed)
        : 0;

    // Publish private 13-card hands before state snapshot so guests always have cards on phase transition
    for (const seat of engine.seats) {
      if (seat.seatIndex === 0 || seat.slotType !== 'HUMAN' || !seat.playerId) {
        continue;
      }
      const handSnap = engine.getPrivateHandSnapshot(seat.playerId);
      if (!handSnap) continue;
      const fingerprint = JSON.stringify({
        seatIndex: handSnap.seatIndex,
        roundNumber: engine.roundNumber,
        hand: handSnap.hand,
        mustIncludeCardId: handSnap.mustIncludeCardId,
      });
      if (
        forceHandPlayerId === seat.playerId ||
        lastHandPayloadsRef.current.get(seat.playerId) !== fingerprint
      ) {
        lastHandPayloadsRef.current.set(seat.playerId, fingerprint);
        transport.publishPlayerHand(seat.playerId, {
          status: 'ACCEPTED',
          sessionId,
          roomCode: engine.roomCode,
          playerId: seat.playerId,
          seatIndex: handSnap.seatIndex,
          roundNumber: engine.roundNumber,
          stateSeq: seq,
          hand: handSnap.hand,
          mustIncludeCardId: handSnap.mustIncludeCardId,
          timestamp: now,
        });
      }
    }

    const snapshot: MqttRoomStatePayload = {
      meta: {
        roomCode: engine.roomCode,
        sessionId,
        hostPlayerId: hostPlayerIdRef.current,
        phase: engine.phase,
        rules: { ...engine.rules },
        roundNumber: engine.roundNumber,
        stateSeq: seq,
        updatedAt: now,
        status: 'ACTIVE',
      },
      seats: engine.getPublicSeats(),
      publicState: {
        currentTurnSeat: engine.currentTurnSeat,
        turnSeq: engine.turnSeq,
        turnDurationMs: engine.turnDurationMs,
        turnRemainingMs,
        tableCombo: engine.tableCombo ? { ...engine.tableCombo } : null,
        tablePlayHistory: [...engine.tablePlayHistory],
        playedTwos: [...engine.playedTwos],
        lastPlayedBy: engine.lastPlayedBy,
        lastBanner: engine.lastBanner,
        roundResults: engine.roundResults,
        chopLog: [...engine.chopLog],
        lastEmote: lastPublishedEmoteRef.current,
        lastTaunt: lastPublishedTauntRef.current,
      },
    };
    transport.publishRoomState(snapshot);
  }, []);

  const syncHostAndScheduleRef = useRef<(forceHandPlayerId?: string) => void>(
    () => {},
  );

  const syncHostAndSchedule = useCallback(
    (forceHandPlayerId?: string) => {
      const engine = engineRef.current;
      if (!engine || !isHostRef.current) return;

      const now = Date.now();
      const hostState = engine.getSanitizedStateForPlayer(0, now);
      applyStateWithEffects(hostState);
      publishHostSnapshot(forceHandPlayerId);

      clearTimers();

      if (engine.phase !== 'PLAYING' || engine.currentTurnSeat === null) {
        return;
      }

      const activeTurnSeat = engine.currentTurnSeat;
      const seatObj = engine.seats[activeTurnSeat];
      const isDisconnectedHuman =
        seatObj.slotType === 'HUMAN' && !seatObj.isOnline;

      const timeoutDuration = isDisconnectedHuman ? 6000 : TURN_DURATION_MS;
      turnTimerRef.current = window.setTimeout(() => {
        const currentEngine = engineRef.current;
        if (!currentEngine || currentEngine.phase !== 'PLAYING') return;
        currentEngine.handleTurnTimeout(Date.now());
        syncHostAndScheduleRef.current();
      }, timeoutDuration);

      // Out-of-turn bot check (TLMN 4 Đôi thông chop)
      if (engine.rules.region === 'TLMN' && engine.tableCombo !== null) {
        for (const s of engine.seats) {
          if (
            s.slotType === 'BOT' &&
            s.finishRank === null &&
            !s.isConged &&
            s.seatIndex !== engine.lastPlayedBy &&
            s.seatIndex !== activeTurnSeat
          ) {
            const chopCards = chooseBotMove(
              s.hand,
              engine.tableCombo,
              engine.rules,
              {
                mustIncludeCardId: null,
                opponentCardCounts: engine.seats
                  .filter(
                    (o) =>
                      o.seatIndex !== s.seatIndex &&
                      o.slotType !== 'OPEN' &&
                      o.finishRank === null,
                  )
                  .map((o) => o.hand.length),
                nextOpponentCardCount: 13,
                isOutOfTurn: true,
              },
            );
            if (chopCards && chopCards.length > 0) {
              const targetSeat = s.seatIndex;
              outOfTurnBotTimerRef.current = window.setTimeout(() => {
                const cur = engineRef.current;
                if (!cur || cur.phase !== 'PLAYING') return;
                const res = cur.playCards(
                  targetSeat,
                  chopCards.map((c) => c.id),
                  Date.now(),
                );
                if (res.ok) {
                  syncHostAndScheduleRef.current();
                }
              }, 1500);
              break;
            }
          }
        }
      }

      // Current turn bot AI execution (1,100ms - 1,800ms natural pacing + 900ms deal buffer on round opening)
      if (seatObj.slotType === 'BOT') {
        const isRoundOpening =
          engine.tablePlayHistory.length === 0 &&
          engine.seats.every(
            (s) => s.slotType === 'OPEN' || s.hand.length === 13,
          );
        const delay =
          1100 +
          Math.floor(Math.random() * 701) +
          (isRoundOpening ? 900 : 0);
        botTimerRef.current = window.setTimeout(() => {
          const cur = engineRef.current;
          if (
            !cur ||
            cur.phase !== 'PLAYING' ||
            cur.currentTurnSeat !== activeTurnSeat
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
          syncHostAndScheduleRef.current();
        }, delay);
      }
    },
    [applyStateWithEffects, clearTimers, publishHostSnapshot],
  );

  useEffect(() => {
    syncHostAndScheduleRef.current = syncHostAndSchedule;
  }, [syncHostAndSchedule]);

  const updateProfile = useCallback((next: Partial<PlayerProfile>) => {
    setProfile((prev) => {
      const updated = { ...prev, ...next };
      savePlayerProfile(updated);
      return updated;
    });
  }, []);

  const toggleSoundMuted = useCallback(() => {
    const next = soundEngine.toggleMuted();
    setSoundMuted(next);
  }, []);

  const toggleVoiceEnabled = useCallback(() => {
    const next = voiceEngine.toggleEnabled();
    setVoiceEnabled(next);
  }, []);

  const setTableTheme = useCallback((theme: TableThemeId) => {
    setTableThemeState(theme);
    applyTableTheme(theme);
  }, []);

  useEffect(() => {
    applyTableTheme(tableTheme);
  }, [tableTheme]);

  const leaveRoom = useCallback(() => {
    clearTimers();
    if (transportRef.current) {
      if (!isHostRef.current) {
        transportRef.current.leaveGracefully();
      } else {
        transportRef.current.destroy();
      }
      transportRef.current = null;
    }
    engineRef.current = null;
    isHostRef.current = false;
    stateSeqRef.current = 0;
    lastPublishedEmoteRef.current = null;
    lastPublishedTauntRef.current = null;
    lastHandPayloadsRef.current.clear();
    guestPublicStateRef.current = null;
    guestPrivateHandRef.current = null;
    guestSeenEmoteIdRef.current = null;
    guestSeenTauntIdRef.current = null;
    guestInitializedSnapshotRef.current = false;

    prevRoundRef.current = 0;
    prevTurnSeqRef.current = 0;
    prevPhaseRef.current = null;
    prevPlayIdRef.current = null;
    prevBannerIdRef.current = null;
    prevLastActionsRef.current = {};
    setRoomState(null);
    setActiveBanner(null);
    setActiveEmotes({});
    setActiveTaunts({});
    setConnectionStatus('idle');
    setConnectionError(null);
    setActiveGuestRoom(null);
    setUrlRoomCode(null);
  }, [clearTimers]);

  const startHostTransportRef = useRef<
    (code: string, hostPlayerId: string) => void
  >(() => {});

  const startHostTransport = useCallback(
    (code: string, hostPlayerId: string) => {
      const transport = new MqttRoomManager();
      transportRef.current = transport;
      hostPlayerIdRef.current = hostPlayerId;

      transport.startHost(code, hostPlayerId, {
        onStatusChange: (status, err) => {
          setConnectionStatus(status);
          setConnectionError(err ?? null);
        },
        onConnected: () => {
          lastHandPayloadsRef.current.clear();
          publishHostSnapshot();
        },
        onGuestAction: (action) => {
          const eng = engineRef.current;
          if (!eng) return;

          if (action.type === 'JOIN') {
            const joinRes = eng.joinHuman(
              action.playerId,
              action.payload.nickname,
              action.payload.avatar,
            );
            if (!joinRes.ok || joinRes.seatIndex === undefined) {
              transportRef.current?.publishPlayerHand(
                action.playerId,
                {
                  status: 'REJECTED',
                  sessionId: transportRef.current.getSessionId(),
                  roomCode: eng.roomCode,
                  playerId: action.playerId,
                  reason: joinRes.error || 'Không thể vào phòng.',
                  timestamp: Date.now(),
                },
                { retain: false },
              );
              return;
            }
            syncHostAndScheduleRef.current(action.playerId);
            return;
          }

          const seatIndex = eng.findHumanSeatByPlayerId(action.playerId);
          if (seatIndex === null) return;

          if (action.type === 'TOGGLE_READY') {
            eng.toggleReady(seatIndex);
            syncHostAndScheduleRef.current();
          } else if (action.type === 'PLAY_CARDS') {
            const res = eng.playCards(
              seatIndex,
              action.payload.cardIds,
              Date.now(),
            );
            if (!res.ok) {
              const handSnap = eng.getPrivateHandSnapshot(action.playerId);
              if (handSnap && transportRef.current) {
                transportRef.current.publishPlayerHand(
                  action.playerId,
                  {
                    status: 'ACCEPTED',
                    sessionId: transportRef.current.getSessionId(),
                    roomCode: eng.roomCode,
                    playerId: action.playerId,
                    seatIndex: handSnap.seatIndex,
                    roundNumber: eng.roundNumber,
                    stateSeq: stateSeqRef.current,
                    hand: handSnap.hand,
                    mustIncludeCardId: handSnap.mustIncludeCardId,
                    errorNotice: res.error || 'Nước đi không hợp lệ.',
                    timestamp: Date.now(),
                  },
                  { retain: false },
                );
              }
            } else {
              syncHostAndScheduleRef.current();
            }
          } else if (action.type === 'PASS_TURN') {
            const res = eng.passTurn(seatIndex, Date.now());
            if (!res.ok) {
              const handSnap = eng.getPrivateHandSnapshot(action.playerId);
              if (handSnap && transportRef.current) {
                transportRef.current.publishPlayerHand(
                  action.playerId,
                  {
                    status: 'ACCEPTED',
                    sessionId: transportRef.current.getSessionId(),
                    roomCode: eng.roomCode,
                    playerId: action.playerId,
                    seatIndex: handSnap.seatIndex,
                    roundNumber: eng.roundNumber,
                    stateSeq: stateSeqRef.current,
                    hand: handSnap.hand,
                    mustIncludeCardId: handSnap.mustIncludeCardId,
                    errorNotice: res.error || 'Không thể bỏ lượt lúc này.',
                    timestamp: Date.now(),
                  },
                  { retain: false },
                );
              }
            } else {
              syncHostAndScheduleRef.current();
            }
          } else if (action.type === 'SEND_EMOTE') {
            const id = `em-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
            triggerEmote(seatIndex, action.payload.emote, id);
            lastPublishedEmoteRef.current = {
              id,
              seatIndex,
              emote: action.payload.emote,
              timestamp: Date.now(),
            };
            publishHostSnapshot();
          } else if (action.type === 'SEND_TAUNT') {
            const cleanText = String(action.payload.text).trim().slice(0, 48);
            if (!cleanText) return;
            const id = `tn-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
            triggerTaunt(seatIndex, cleanText, id);
            lastPublishedTauntRef.current = {
              id,
              seatIndex,
              text: cleanText,
              timestamp: Date.now(),
            };
            publishHostSnapshot();
          } else if (action.type === 'LEAVE_ROOM') {
            if (eng.phase !== 'PLAYING') {
              eng.kickHumanSeat(seatIndex);
              lastHandPayloadsRef.current.delete(action.playerId);
            } else {
              eng.setPlayerOnline(seatIndex, false);
            }
            syncHostAndScheduleRef.current();
          }
        },
        onGuestPresence: (playerId, online) => {
          const eng = engineRef.current;
          if (!eng) return;
          const seatIndex = eng.findHumanSeatByPlayerId(playerId);
          if (seatIndex === null) return;
          eng.setPlayerOnline(seatIndex, online);
          syncHostAndScheduleRef.current();
        },
      });
    },
    [publishHostSnapshot, triggerEmote, triggerTaunt],
  );

  useEffect(() => {
    startHostTransportRef.current = startHostTransport;
  }, [startHostTransport]);

  const createRoom = useCallback(
    (overrideProfile?: PlayerProfile, options?: { offlineOnly?: boolean }) => {
      leaveRoom();
      const activeProfile = overrideProfile ?? profile;
      const cleanProfile: PlayerProfile = {
        ...activeProfile,
        nickname: activeProfile.nickname.trim().slice(0, 18) || 'Người chơi',
      };
      savePlayerProfile(cleanProfile);
      setProfile(cleanProfile);
      hostPlayerIdRef.current = cleanProfile.playerId;

      const code = generateRoomCode();
      const engine = new GameEngine(
        code,
        cleanProfile.playerId,
        cleanProfile.nickname,
        cleanProfile.avatar,
      );

      engineRef.current = engine;
      isHostRef.current = true;
      setActiveGuestRoom(null);
      setConnectionError(null);

      if (options?.offlineOnly) {
        setConnectionStatus('offline');
        engine.startRound(Date.now());
        syncHostAndScheduleRef.current();
      } else {
        setUrlRoomCode(code);
        setConnectionStatus('connecting');
        syncHostAndScheduleRef.current();
        hostStartTimerRef.current = window.setTimeout(() => {
          hostStartTimerRef.current = null;
          if (
            !engineRef.current ||
            engineRef.current.roomCode !== code ||
            !isHostRef.current
          ) {
            return;
          }
          try {
            startHostTransportRef.current(code, cleanProfile.playerId);
          } catch {
            setConnectionStatus('offline');
            setConnectionError(
              'Không thể mở kết nối online — bạn đang ở chế độ Offline / Chơi với Bot.',
            );
          }
        }, 0);
      }
    },
    [leaveRoom, profile],
  );

  const retryHostOnline = useCallback(() => {
    const eng = engineRef.current;
    if (!eng || !isHostRef.current) return;
    setConnectionError(null);
    setConnectionStatus('connecting');
    try {
      startHostTransportRef.current(eng.roomCode, hostPlayerIdRef.current);
    } catch {
      setConnectionStatus('offline');
      setConnectionError(
        'Không thể mở kết nối online — bạn đang ở chế độ Offline / Chơi với Bot.',
      );
    }
  }, []);

  const quickPlayOffline = useCallback(
    (overrideProfile?: PlayerProfile) => {
      createRoom(overrideProfile, { offlineOnly: true });
    },
    [createRoom],
  );

  const recomposeGuestState = useCallback(() => {
    const snap = guestPublicStateRef.current;
    const myHand = guestPrivateHandRef.current;
    if (!snap || !myHand || snap.meta.sessionId !== myHand.sessionId) {
      return;
    }
    const composed = composeSanitizedRoomState(snap, myHand);
    applyStateWithEffects(composed);
  }, [applyStateWithEffects]);

  const joinRoom = useCallback(
    (rawCode: string, overrideProfile?: PlayerProfile) => {
      const code = normalizeRoomCodeInput(rawCode);
      if (code.length < 4) {
        showToast('Vui lòng nhập đủ 4 ký tự mã phòng (VD: ABCD).');
        return;
      }

      leaveRoom();
      const activeProfile = overrideProfile ?? profile;
      const cleanProfile: PlayerProfile = {
        ...activeProfile,
        nickname: activeProfile.nickname.trim().slice(0, 18) || 'Người chơi',
      };
      savePlayerProfile(cleanProfile);
      setProfile(cleanProfile);
      isHostRef.current = false;
      setActiveGuestRoom(code);
      setUrlRoomCode(code);
      setConnectionError(null);
      setConnectionStatus('connecting');

      try {
        const transport = new MqttRoomManager();
        transportRef.current = transport;
        transport.joinRoom(
          code,
          cleanProfile.playerId,
          cleanProfile.nickname,
          cleanProfile.avatar,
          {
            onStatusChange: (status, err) => {
              setConnectionStatus(status);
              setConnectionError(err ?? null);
              if (status === 'error') {
                setActiveGuestRoom(null);
                if (err) showToast(err);
              }
            },
            onRoomState: (snapshot) => {
              guestPublicStateRef.current = snapshot;
              if (!guestInitializedSnapshotRef.current) {
                guestInitializedSnapshotRef.current = true;
                guestSeenEmoteIdRef.current =
                  snapshot.publicState.lastEmote?.id ?? null;
                guestSeenTauntIdRef.current =
                  snapshot.publicState.lastTaunt?.id ?? null;
              } else {
                const em = snapshot.publicState.lastEmote;
                if (em && em.id !== guestSeenEmoteIdRef.current) {
                  guestSeenEmoteIdRef.current = em.id;
                  triggerEmote(em.seatIndex, em.emote, em.id);
                }
                const tn = snapshot.publicState.lastTaunt;
                if (tn && tn.id !== guestSeenTauntIdRef.current) {
                  guestSeenTauntIdRef.current = tn.id;
                  triggerTaunt(tn.seatIndex, tn.text, tn.id);
                }
              }
              recomposeGuestState();
            },
            onPrivateHand: (hand) => {
              if (hand.errorNotice) {
                showToast(hand.errorNotice);
              }
              guestPrivateHandRef.current = hand;
              recomposeGuestState();
            },
            onJoinRejected: (reason) => {
              showToast(reason);
              setConnectionError(reason);
              setConnectionStatus('error');
              setActiveGuestRoom(null);
              setUrlRoomCode(null);
            },
            onHostClosing: (reason) => {
              clearTimers();
              transportRef.current = null;
              guestPublicStateRef.current = null;
              guestPrivateHandRef.current = null;
              guestInitializedSnapshotRef.current = false;
              setRoomState(null);
              setActiveBanner(null);
              setActiveEmotes({});
              setActiveTaunts({});
              setActiveGuestRoom(null);
              setUrlRoomCode(null);
              setConnectionStatus('error');
              setConnectionError(reason);
              showToast(reason);
            },
          },
        );
      } catch {
        setConnectionStatus('error');
        const msg = `Không thể kết nối tới phòng "${code}". Vui lòng thử lại.`;
        setConnectionError(msg);
        showToast(msg);
        setActiveGuestRoom(null);
      }
    },
    [
      clearTimers,
      leaveRoom,
      profile,
      recomposeGuestState,
      showToast,
      triggerEmote,
      triggerTaunt,
    ],
  );

  const joinRoomRef = useRef(joinRoom);
  useEffect(() => {
    joinRoomRef.current = joinRoom;
  }, [joinRoom]);

  // Host lobby controls
  const setRules = useCallback(
    (rules: GameRules) => {
      const eng = engineRef.current;
      if (!eng || !isHostRef.current) return;
      const res = eng.setRules(rules);
      if (!res.ok && res.error) {
        showToast(res.error);
        return;
      }
      syncHostAndScheduleRef.current();
    },
    [showToast],
  );

  const toggleSeatSlot = useCallback(
    (seatIndex: SeatIndex) => {
      const eng = engineRef.current;
      if (!eng || !isHostRef.current) return;
      const res = eng.toggleSeatSlot(seatIndex);
      if (!res.ok && res.error) {
        showToast(res.error);
        return;
      }
      syncHostAndScheduleRef.current();
    },
    [showToast],
  );

  const startRound = useCallback(() => {
    const eng = engineRef.current;
    if (!eng || !isHostRef.current) return;
    const res = eng.startRound(Date.now());
    if (!res.ok && res.error) {
      showToast(res.error);
      return;
    }
    syncHostAndScheduleRef.current();
  }, [showToast]);

  const returnToLobby = useCallback(() => {
    const eng = engineRef.current;
    if (!eng || !isHostRef.current) return;
    eng.returnToLobby();
    syncHostAndScheduleRef.current();
  }, []);

  // Player actions (works for both Host and Guest)
  const playCards = useCallback(
    (cardIds: string[]): boolean => {
      if (isHostRef.current && engineRef.current) {
        const res = engineRef.current.playCards(0, cardIds, Date.now());
        if (!res.ok) {
          if (res.error) showToast(res.error);
          return false;
        }
        syncHostAndScheduleRef.current();
        return true;
      }
      if (transportRef.current) {
        transportRef.current.sendGuestAction({
          type: 'PLAY_CARDS',
          payload: { cardIds },
        });
        return true;
      }
      return false;
    },
    [showToast],
  );

  const passTurn = useCallback((): boolean => {
    if (isHostRef.current && engineRef.current) {
      const res = engineRef.current.passTurn(0, Date.now());
      if (!res.ok) {
        if (res.error) showToast(res.error);
        return false;
      }
      syncHostAndScheduleRef.current();
      return true;
    }
    if (transportRef.current) {
      transportRef.current.sendGuestAction({
        type: 'PASS_TURN',
        payload: {},
      });
      return true;
    }
    return false;
  }, [showToast]);

  const toggleReady = useCallback(() => {
    if (isHostRef.current && engineRef.current) {
      engineRef.current.toggleReady(0);
      syncHostAndScheduleRef.current();
      return;
    }
    if (transportRef.current) {
      transportRef.current.sendGuestAction({
        type: 'TOGGLE_READY',
        payload: {},
      });
    }
  }, []);

  const sendEmote = useCallback(
    (emote: EmoteId) => {
      if (isHostRef.current && engineRef.current) {
        const id = `em-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        triggerEmote(0, emote, id);
        lastPublishedEmoteRef.current = {
          id,
          seatIndex: 0,
          emote,
          timestamp: Date.now(),
        };
        publishHostSnapshot();
        return;
      }
      if (transportRef.current) {
        transportRef.current.sendGuestAction({
          type: 'SEND_EMOTE',
          payload: { emote },
        });
      }
    },
    [publishHostSnapshot, triggerEmote],
  );

  const sendTaunt = useCallback(
    (text: string) => {
      const cleanText = text.trim().slice(0, 48);
      if (!cleanText) return;
      if (isHostRef.current && engineRef.current) {
        const id = `tn-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        triggerTaunt(0, cleanText, id);
        lastPublishedTauntRef.current = {
          id,
          seatIndex: 0,
          text: cleanText,
          timestamp: Date.now(),
        };
        publishHostSnapshot();
        return;
      }
      if (transportRef.current) {
        transportRef.current.sendGuestAction({
          type: 'SEND_TAUNT',
          payload: { text: cleanText },
        });
      }
    },
    [publishHostSnapshot, triggerTaunt],
  );

  useEffect(() => {
    const urlCode = getUrlRoomCode();
    const activeGuestCode = getActiveGuestRoom();
    if (!urlCode || !activeGuestCode || urlCode !== activeGuestCode) return;
    const timer = window.setTimeout(() => {
      if (!engineRef.current && !transportRef.current) {
        joinRoomRef.current(urlCode);
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    return () => {
      clearTimers();
      if (transportRef.current) {
        transportRef.current.destroy();
        transportRef.current = null;
      }
    };
  }, [clearTimers]);

  return {
    profile,
    updateProfile,
    initialInviteCode: getUrlRoomCode(),
    roomState,
    connectionStatus,
    connectionError,
    toastMessage,
    activeEmotes,
    activeTaunts,
    activeBanner,
    soundMuted,
    toggleSoundMuted,
    voiceEnabled,
    toggleVoiceEnabled,
    tableTheme,
    setTableTheme,
    createRoom,
    quickPlayOffline,
    joinRoom,
    leaveRoom,
    retryHostOnline,
    setRules,
    toggleSeatSlot,
    startRound,
    returnToLobby,
    playCards,
    passTurn,
    toggleReady,
    sendEmote,
    sendTaunt,
  };
}
