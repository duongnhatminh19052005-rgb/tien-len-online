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
import { PeerManager } from '../network/peerManager';
import type { ConnectionStatus } from '../network/protocol';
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
  const peerRef = useRef<PeerManager | null>(null);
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

  const triggerEmote = useCallback((seatIndex: SeatIndex, emote: EmoteId, id: string) => {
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
  }, []);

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
      if (nextState.lastBanner && nextState.lastBanner.id !== prevBannerIdRef.current) {
        triggerBanner(nextState.lastBanner);
        voiceEngine.announceBanner(nextState.lastBanner.kind);
        announcedBannerThisTick = true;
        if (nextState.lastBanner.kind === 'TOI_TRANG' || nextState.lastBanner.kind === 'CONG') {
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

  const syncHostAndScheduleRef = useRef<() => void>(() => {});

  const syncHostAndSchedule = useCallback(() => {
    const engine = engineRef.current;
    if (!engine || !isHostRef.current) return;

    const now = Date.now();
    const hostState = engine.getSanitizedStateForPlayer(0, now);
    applyStateWithEffects(hostState);

    if (peerRef.current) {
      peerRef.current.broadcastHostStates((seat) =>
        engine.getSanitizedStateForPlayer(seat, now),
      );
    }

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
          const chopCards = chooseBotMove(s.hand, engine.tableCombo, engine.rules, {
            mustIncludeCardId: null,
            opponentCardCounts: engine.seats
              .filter((o) => o.seatIndex !== s.seatIndex && o.slotType !== 'OPEN' && o.finishRank === null)
              .map((o) => o.hand.length),
            nextOpponentCardCount: 13,
            isOutOfTurn: true,
          });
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
  }, [applyStateWithEffects, clearTimers]);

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
    if (peerRef.current) {
      peerRef.current.destroy();
      peerRef.current = null;
    }
    engineRef.current = null;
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
    setConnectionStatus('idle');
    setConnectionError(null);
    setActiveGuestRoom(null);
    setUrlRoomCode(null);
  }, [clearTimers]);

  const startHostPeerRef = useRef<(code: string) => void>(() => {});

  const startHostPeer = useCallback(
    (code: string) => {
      const peer = new PeerManager();
      peerRef.current = peer;

      peer.startHost(code, {
        onStatusChange: (status, err) => {
          setConnectionStatus(status);
          setConnectionError(err ?? null);
        },
        onHostIdTaken: () => {
          const eng = engineRef.current;
          if (!eng) return;
          const freshCode = generateRoomCode();
          eng.roomCode = freshCode;
          setUrlRoomCode(freshCode);
          syncHostAndScheduleRef.current();
          startHostPeerRef.current(freshCode);
        },
        onGuestIntent: (_peerId, boundSeat, intent, reply, bindSeat) => {
          const eng = engineRef.current;
          if (!eng) return;

          if (intent.type === 'JOIN_ROOM') {
            const joinRes = eng.joinHuman(
              intent.playerId,
              intent.nickname,
              intent.avatar,
            );
            if (!joinRes.ok || joinRes.seatIndex === undefined) {
              reply({
                type: 'JOIN_REJECTED',
                reason: joinRes.error || 'Không thể vào phòng.',
              });
              return;
            }
            bindSeat(joinRes.seatIndex);
            reply({
              type: 'JOIN_ACCEPTED',
              seatIndex: joinRes.seatIndex,
              state: eng.getSanitizedStateForPlayer(joinRes.seatIndex, Date.now()),
            });
            syncHostAndScheduleRef.current();
            return;
          }

          if (boundSeat === null) {
            reply({
              type: 'JOIN_REJECTED',
              reason: 'Chưa xác thực ghế ngồi.',
            });
            return;
          }

          if (intent.type === 'TOGGLE_READY') {
            eng.toggleReady(boundSeat);
            syncHostAndScheduleRef.current();
          } else if (intent.type === 'PLAY_CARDS') {
            const res = eng.playCards(boundSeat, intent.cardIds, Date.now());
            if (!res.ok && res.error) {
              reply({ type: 'STATE_SYNC', state: eng.getSanitizedStateForPlayer(boundSeat, Date.now()) });
            } else {
              syncHostAndScheduleRef.current();
            }
          } else if (intent.type === 'PASS_TURN') {
            const res = eng.passTurn(boundSeat, Date.now());
            if (!res.ok) {
              reply({ type: 'STATE_SYNC', state: eng.getSanitizedStateForPlayer(boundSeat, Date.now()) });
            } else {
              syncHostAndScheduleRef.current();
            }
          } else if (intent.type === 'SEND_EMOTE') {
            const id = `em-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
            triggerEmote(boundSeat, intent.emote, id);
            peerRef.current?.broadcastHostMessage({
              type: 'EMOTE_EVENT',
              seatIndex: boundSeat,
              emote: intent.emote,
              id,
            });
          } else if (intent.type === 'SEND_TAUNT') {
            const cleanText = String(intent.text).trim().slice(0, 48);
            if (!cleanText) return;
            const id = `tn-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
            triggerTaunt(boundSeat, cleanText, id);
            peerRef.current?.broadcastHostMessage({
              type: 'TAUNT_EVENT',
              seatIndex: boundSeat,
              text: cleanText,
              id,
            });
          }
        },
        onGuestDisconnected: (seatIndex) => {
          const eng = engineRef.current;
          if (!eng) return;
          eng.setPlayerOnline(seatIndex, false);
          syncHostAndScheduleRef.current();
        },
      });
    },
    [triggerEmote, triggerTaunt],
  );

  useEffect(() => {
    startHostPeerRef.current = startHostPeer;
  }, [startHostPeer]);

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
          if (!engineRef.current || engineRef.current.roomCode !== code || !isHostRef.current) {
            return;
          }
          try {
            startHostPeerRef.current(code);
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
      startHostPeerRef.current(eng.roomCode);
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
        const peer = new PeerManager();
        peerRef.current = peer;
        peer.joinRoom(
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
            onHostMessage: (msg) => {
              if (msg.type === 'JOIN_ACCEPTED' || msg.type === 'STATE_SYNC') {
                applyStateWithEffects(msg.state);
              } else if (msg.type === 'JOIN_REJECTED') {
                showToast(msg.reason);
                setConnectionError(msg.reason);
                setActiveGuestRoom(null);
              } else if (msg.type === 'EMOTE_EVENT') {
                triggerEmote(msg.seatIndex, msg.emote, msg.id);
              } else if (msg.type === 'TAUNT_EVENT') {
                triggerTaunt(msg.seatIndex, msg.text, msg.id);
              } else if (msg.type === 'BANNER_EVENT') {
                triggerBanner(msg.banner);
              } else if (msg.type === 'HOST_CLOSING') {
                showToast(msg.reason);
                setActiveGuestRoom(null);
              }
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
    [applyStateWithEffects, leaveRoom, profile, showToast, triggerBanner, triggerEmote, triggerTaunt],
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
      if (peerRef.current) {
        peerRef.current.sendGuestIntent({ type: 'PLAY_CARDS', cardIds });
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
    if (peerRef.current) {
      peerRef.current.sendGuestIntent({ type: 'PASS_TURN' });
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
    if (peerRef.current) {
      peerRef.current.sendGuestIntent({ type: 'TOGGLE_READY' });
    }
  }, []);

  const sendEmote = useCallback(
    (emote: EmoteId) => {
      if (isHostRef.current && engineRef.current) {
        const id = `em-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        triggerEmote(0, emote, id);
        peerRef.current?.broadcastHostMessage({
          type: 'EMOTE_EVENT',
          seatIndex: 0,
          emote,
          id,
        });
        return;
      }
      if (peerRef.current) {
        peerRef.current.sendGuestIntent({ type: 'SEND_EMOTE', emote });
      }
    },
    [triggerEmote],
  );

  const sendTaunt = useCallback(
    (text: string) => {
      const cleanText = text.trim().slice(0, 48);
      if (!cleanText) return;
      if (isHostRef.current && engineRef.current) {
        const id = `tn-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        triggerTaunt(0, cleanText, id);
        peerRef.current?.broadcastHostMessage({
          type: 'TAUNT_EVENT',
          seatIndex: 0,
          text: cleanText,
          id,
        });
        return;
      }
      if (peerRef.current) {
        peerRef.current.sendGuestIntent({ type: 'SEND_TAUNT', text: cleanText });
      }
    },
    [triggerTaunt],
  );

  useEffect(() => {
    const urlCode = getUrlRoomCode();
    const activeGuestCode = getActiveGuestRoom();
    if (!urlCode || !activeGuestCode || urlCode !== activeGuestCode) return;
    const timer = window.setTimeout(() => {
      if (!engineRef.current && !peerRef.current) {
        joinRoomRef.current(urlCode);
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    return () => {
      clearTimers();
      if (peerRef.current) {
        peerRef.current.destroy();
        peerRef.current = null;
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
