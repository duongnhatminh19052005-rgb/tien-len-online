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
import type { ConnectionStatus } from '../network/protocol';
import { RoomSocketClient } from '../network/roomSocketClient';
import { soundEngine } from '../utils/sound';
import {
  generateRoomCode,
  getActiveRoomSession,
  getOrCreatePlayerProfile,
  getUrlRoomCode,
  normalizeRoomCodeInput,
  savePlayerProfile,
  setActiveRoomSession,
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

interface StartConnectionArgs {
  mode: 'create' | 'join';
  roomCode: string;
  profile: PlayerProfile;
  initialRules?: GameRules;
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
  const socketRef = useRef<RoomSocketClient | null>(null);
  const authorityRef = useRef<'server' | 'local'>('local');
  const isHostRef = useRef(false);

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
        nextState.tablePlayHistory[nextState.tablePlayHistory.length - 1] ?? null;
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
        } else {
          soundEngine.playDefeatTone();
        }
        if (!announcedBannerThisTick) {
          voiceEngine.announceFirstPlace();
        }
      }
      prevPhaseRef.current = nextState.phase;

      setRoomState(nextState);
    },
    [triggerBanner],
  );

  const syncLocalAndScheduleRef = useRef<() => void>(() => {});
  const startWorkerConnectionRef = useRef<(args: StartConnectionArgs) => void>(
    () => {},
  );
  const joinRoomRef = useRef<
    (rawCode: string, overrideProfile?: PlayerProfile) => void
  >(() => {});

  const syncLocalAndSchedule = useCallback(() => {
    if (authorityRef.current !== 'local') return;
    const engine = engineRef.current;
    if (!engine) return;

    const now = Date.now();
    const hostState = engine.getSanitizedStateForPlayer(0, now);
    applyStateWithEffects(hostState);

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
      if (
        !currentEngine ||
        authorityRef.current !== 'local' ||
        currentEngine.phase !== 'PLAYING'
      ) {
        return;
      }
      currentEngine.handleTurnTimeout(Date.now());
      syncLocalAndScheduleRef.current();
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
          const chopCards = chooseBotMove(s.hand, engine.tableCombo, engine.rules, {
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
          });
          if (chopCards && chopCards.length > 0) {
            const targetSeat = s.seatIndex;
            outOfTurnBotTimerRef.current = window.setTimeout(() => {
              const cur = engineRef.current;
              if (
                !cur ||
                authorityRef.current !== 'local' ||
                cur.phase !== 'PLAYING'
              ) {
                return;
              }
              const res = cur.playCards(
                targetSeat,
                chopCards.map((c) => c.id),
                Date.now(),
              );
              if (res.ok) {
                syncLocalAndScheduleRef.current();
              }
            }, 1500);
            break;
          }
        }
      }
    }

    // Current turn bot AI execution (1,100ms - 1,800ms natural pacing + 900ms deal buffer)
    if (seatObj.slotType === 'BOT') {
      const isRoundOpening =
        engine.tablePlayHistory.length === 0 &&
        engine.seats.every((s) => s.slotType === 'OPEN' || s.hand.length === 13);
      const delay =
        1100 + Math.floor(Math.random() * 701) + (isRoundOpening ? 900 : 0);
      botTimerRef.current = window.setTimeout(() => {
        const cur = engineRef.current;
        if (
          !cur ||
          authorityRef.current !== 'local' ||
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
        syncLocalAndScheduleRef.current();
      }, delay);
    }
  }, [applyStateWithEffects, clearTimers]);

  useEffect(() => {
    syncLocalAndScheduleRef.current = syncLocalAndSchedule;
  }, [syncLocalAndSchedule]);

  const resetLocalState = useCallback(
    (options?: {
      notifyServer?: boolean;
      status?: ConnectionStatus;
      error?: string | null;
    }) => {
      clearTimers();
      if (socketRef.current) {
        if (options?.notifyServer) {
          socketRef.current.leaveAndDestroy();
        } else {
          socketRef.current.destroy();
        }
        socketRef.current = null;
      }
      engineRef.current = null;
      authorityRef.current = 'local';
      isHostRef.current = false;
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
      setConnectionStatus(options?.status ?? 'idle');
      setConnectionError(options?.error ?? null);
      setActiveRoomSession(null);
      setUrlRoomCode(null);
    },
    [clearTimers],
  );

  const leaveRoom = useCallback(() => {
    resetLocalState({ notifyServer: true });
  }, [resetLocalState]);

  const startWorkerConnection = useCallback(
    ({ mode, roomCode, profile: activeProfile, initialRules }: StartConnectionArgs) => {
      if (socketRef.current) {
        socketRef.current.destroy();
        socketRef.current = null;
      }

      const client = new RoomSocketClient();
      socketRef.current = client;

      client.connect({
        mode,
        roomCode,
        playerId: activeProfile.playerId,
        nickname: activeProfile.nickname,
        avatar: activeProfile.avatar,
        initialRules,
        onStatusChange: (status, err) => {
          if (socketRef.current !== client) return;
          setConnectionStatus(status);
          setConnectionError(err ?? null);
          if (status === 'error' && mode === 'join') {
            setActiveRoomSession(null);
            if (err) showToast(err);
          }
        },
        onRoomTaken: () => {
          if (socketRef.current !== client) return;
          const freshCode = generateRoomCode();
          if (engineRef.current) {
            engineRef.current.roomCode = freshCode;
            syncLocalAndScheduleRef.current();
          }
          setUrlRoomCode(freshCode);
          setActiveRoomSession({ roomCode: freshCode, role: 'host' });
          startWorkerConnectionRef.current({
            mode: 'create',
            roomCode: freshCode,
            profile: activeProfile,
            initialRules: engineRef.current?.rules ?? initialRules,
          });
        },
        onMessage: (msg) => {
          if (socketRef.current !== client) return;

          if (msg.type === 'JOIN_ACCEPTED') {
            authorityRef.current = 'server';
            clearTimers();
            engineRef.current = null;
            isHostRef.current = msg.seatIndex === 0;
            setActiveRoomSession({
              roomCode: msg.state.roomCode,
              role: msg.seatIndex === 0 ? 'host' : 'guest',
            });
            setUrlRoomCode(msg.state.roomCode);
            applyStateWithEffects(msg.state);
          } else if (msg.type === 'STATE_SYNC') {
            authorityRef.current = 'server';
            applyStateWithEffects(msg.state);
          } else if (msg.type === 'JOIN_REJECTED') {
            showToast(msg.reason);
            setConnectionError(msg.reason);
            setConnectionStatus('error');
            setActiveRoomSession(null);
          } else if (msg.type === 'ACTION_ERROR') {
            showToast(msg.error);
          } else if (msg.type === 'EMOTE_EVENT') {
            triggerEmote(msg.seatIndex, msg.emote, msg.id);
          } else if (msg.type === 'TAUNT_EVENT') {
            triggerTaunt(msg.seatIndex, msg.text, msg.id);
          } else if (msg.type === 'BANNER_EVENT') {
            triggerBanner(msg.banner);
          } else if (msg.type === 'HOST_CLOSING') {
            resetLocalState({ notifyServer: false });
            showToast(msg.reason);
          }
        },
      });
    },
    [
      applyStateWithEffects,
      clearTimers,
      resetLocalState,
      showToast,
      triggerBanner,
      triggerEmote,
      triggerTaunt,
    ],
  );

  useEffect(() => {
    startWorkerConnectionRef.current = startWorkerConnection;
  }, [startWorkerConnection]);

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

  const openHostRoom = useCallback(
    (
      roomCode: string,
      overrideProfile?: PlayerProfile,
      options?: { offlineOnly?: boolean },
    ) => {
      resetLocalState({ notifyServer: true });
      const activeProfile = overrideProfile ?? profile;
      const cleanProfile: PlayerProfile = {
        ...activeProfile,
        nickname: activeProfile.nickname.trim().slice(0, 18) || 'Người chơi',
      };
      savePlayerProfile(cleanProfile);
      setProfile(cleanProfile);

      const engine = new GameEngine(
        roomCode,
        cleanProfile.playerId,
        cleanProfile.nickname,
        cleanProfile.avatar,
      );

      engineRef.current = engine;
      authorityRef.current = 'local';
      isHostRef.current = true;
      setConnectionError(null);

      if (options?.offlineOnly) {
        setActiveRoomSession(null);
        setConnectionStatus('offline');
        engine.startRound(Date.now());
        syncLocalAndScheduleRef.current();
      } else {
        setUrlRoomCode(roomCode);
        setActiveRoomSession({ roomCode, role: 'host' });
        setConnectionStatus('connecting');
        syncLocalAndScheduleRef.current();
        hostStartTimerRef.current = window.setTimeout(() => {
          hostStartTimerRef.current = null;
          if (
            authorityRef.current !== 'local' ||
            engineRef.current?.roomCode !== roomCode ||
            !isHostRef.current
          ) {
            return;
          }
          startWorkerConnectionRef.current({
            mode: 'create',
            roomCode,
            profile: cleanProfile,
            initialRules: engineRef.current.rules,
          });
        }, 0);
      }
    },
    [profile, resetLocalState],
  );

  const createRoom = useCallback(
    (overrideProfile?: PlayerProfile, options?: { offlineOnly?: boolean }) => {
      openHostRoom(generateRoomCode(), overrideProfile, options);
    },
    [openHostRoom],
  );

  const quickPlayOffline = useCallback(
    (overrideProfile?: PlayerProfile) => {
      createRoom(overrideProfile, { offlineOnly: true });
    },
    [createRoom],
  );

  const retryHostOnline = useCallback(() => {
    const code = engineRef.current?.roomCode ?? roomState?.roomCode;
    const rules = engineRef.current?.rules ?? roomState?.rules;
    const mySeat = roomState?.mySeat ?? 0;
    if (!code || mySeat !== 0) return;

    setConnectionError(null);
    setConnectionStatus('connecting');
    startWorkerConnectionRef.current({
      mode: 'create',
      roomCode: code,
      profile,
      initialRules: rules,
    });
  }, [profile, roomState]);

  const joinRoom = useCallback(
    (rawCode: string, overrideProfile?: PlayerProfile) => {
      const code = normalizeRoomCodeInput(rawCode);
      if (code.length < 4) {
        showToast('Vui lòng nhập đủ 4 ký tự mã phòng (VD: ABCD).');
        return;
      }

      resetLocalState({ notifyServer: true });
      const activeProfile = overrideProfile ?? profile;
      const cleanProfile: PlayerProfile = {
        ...activeProfile,
        nickname: activeProfile.nickname.trim().slice(0, 18) || 'Người chơi',
      };
      savePlayerProfile(cleanProfile);
      setProfile(cleanProfile);
      isHostRef.current = false;
      authorityRef.current = 'server';
      setActiveRoomSession({ roomCode: code, role: 'guest' });
      setUrlRoomCode(code);
      setConnectionError(null);
      setConnectionStatus('connecting');

      startWorkerConnectionRef.current({
        mode: 'join',
        roomCode: code,
        profile: cleanProfile,
      });
    },
    [profile, resetLocalState, showToast],
  );

  useEffect(() => {
    joinRoomRef.current = joinRoom;
  }, [joinRoom]);

  const openHostRoomRef = useRef(openHostRoom);
  useEffect(() => {
    openHostRoomRef.current = openHostRoom;
  }, [openHostRoom]);

  // Host lobby controls
  const setRules = useCallback(
    (rules: GameRules) => {
      if (authorityRef.current === 'server' && socketRef.current) {
        socketRef.current.send({ type: 'SET_RULES', rules });
        return;
      }
      const eng = engineRef.current;
      if (!eng || !isHostRef.current) return;
      const res = eng.setRules(rules);
      if (!res.ok && res.error) {
        showToast(res.error);
        return;
      }
      syncLocalAndScheduleRef.current();
    },
    [showToast],
  );

  const toggleSeatSlot = useCallback(
    (seatIndex: SeatIndex) => {
      if (authorityRef.current === 'server' && socketRef.current) {
        socketRef.current.send({ type: 'TOGGLE_SEAT_SLOT', seatIndex });
        return;
      }
      const eng = engineRef.current;
      if (!eng || !isHostRef.current) return;
      const res = eng.toggleSeatSlot(seatIndex);
      if (!res.ok && res.error) {
        showToast(res.error);
        return;
      }
      syncLocalAndScheduleRef.current();
    },
    [showToast],
  );

  const startRound = useCallback(() => {
    if (authorityRef.current === 'server' && socketRef.current) {
      socketRef.current.send({ type: 'START_ROUND' });
      return;
    }
    const eng = engineRef.current;
    if (!eng || !isHostRef.current) return;
    const res = eng.startRound(Date.now());
    if (!res.ok && res.error) {
      showToast(res.error);
      return;
    }
    syncLocalAndScheduleRef.current();
  }, [showToast]);

  const returnToLobby = useCallback(() => {
    if (authorityRef.current === 'server' && socketRef.current) {
      socketRef.current.send({ type: 'RETURN_TO_LOBBY' });
      return;
    }
    const eng = engineRef.current;
    if (!eng || !isHostRef.current) return;
    eng.returnToLobby();
    syncLocalAndScheduleRef.current();
  }, []);

  // Player actions
  const playCards = useCallback(
    (cardIds: string[]): boolean => {
      if (authorityRef.current === 'server' && socketRef.current) {
        return socketRef.current.send({ type: 'PLAY_CARDS', cardIds });
      }
      if (isHostRef.current && engineRef.current) {
        const res = engineRef.current.playCards(0, cardIds, Date.now());
        if (!res.ok) {
          if (res.error) showToast(res.error);
          return false;
        }
        syncLocalAndScheduleRef.current();
        return true;
      }
      return false;
    },
    [showToast],
  );

  const passTurn = useCallback((): boolean => {
    if (authorityRef.current === 'server' && socketRef.current) {
      return socketRef.current.send({ type: 'PASS_TURN' });
    }
    if (isHostRef.current && engineRef.current) {
      const res = engineRef.current.passTurn(0, Date.now());
      if (!res.ok) {
        if (res.error) showToast(res.error);
        return false;
      }
      syncLocalAndScheduleRef.current();
      return true;
    }
    return false;
  }, [showToast]);

  const toggleReady = useCallback(() => {
    if (authorityRef.current === 'server' && socketRef.current) {
      socketRef.current.send({ type: 'TOGGLE_READY' });
      return;
    }
    if (isHostRef.current && engineRef.current) {
      engineRef.current.toggleReady(0);
      syncLocalAndScheduleRef.current();
    }
  }, []);

  const sendEmote = useCallback(
    (emote: EmoteId) => {
      if (authorityRef.current === 'server' && socketRef.current) {
        socketRef.current.send({ type: 'SEND_EMOTE', emote });
        return;
      }
      if (isHostRef.current && engineRef.current) {
        const id = `em-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        triggerEmote(0, emote, id);
      }
    },
    [triggerEmote],
  );

  const sendTaunt = useCallback(
    (text: string) => {
      const cleanText = text.trim().slice(0, 48);
      if (!cleanText) return;
      if (authorityRef.current === 'server' && socketRef.current) {
        socketRef.current.send({ type: 'SEND_TAUNT', text: cleanText });
        return;
      }
      if (isHostRef.current && engineRef.current) {
        const id = `tn-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        triggerTaunt(0, cleanText, id);
      }
    },
    [triggerTaunt],
  );

  // Recover Host or Guest seat on page reload in the same tab
  useEffect(() => {
    const urlCode = getUrlRoomCode();
    const session = getActiveRoomSession();
    if (!urlCode || !session || urlCode !== session.roomCode) return;

    const timer = window.setTimeout(() => {
      if (engineRef.current || socketRef.current) return;
      if (session.role === 'host') {
        openHostRoomRef.current(urlCode);
      } else {
        joinRoomRef.current(urlCode);
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  // Preserve seat across reloads by calling destroy() instead of leaveAndDestroy()
  useEffect(() => {
    return () => {
      clearTimers();
      if (socketRef.current) {
        socketRef.current.destroy();
        socketRef.current = null;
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
