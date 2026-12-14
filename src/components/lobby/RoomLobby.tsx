import { motion } from 'framer-motion';
import {
  ArrowLeft,
  BookOpen,
  Bot,
  Check,
  Copy,
  Crown,
  Loader2,
  Play,
  RefreshCw,
  SlidersHorizontal,
  UserPlus,
  Wifi,
  WifiOff,
} from 'lucide-react';
import React, { useState } from 'react';
import type { GameRules, SanitizedRoomState, SeatIndex } from '../../engine/types';
import type { ConnectionStatus } from '../../network/protocol';
import { AvatarIcon } from '../../utils/avatars';
import { RulesModal } from '../table/RulesModal';

interface RoomLobbyProps {
  roomState: SanitizedRoomState;
  connectionStatus: ConnectionStatus;
  connectionError: string | null;
  toastMessage: string | null;
  onLeave: () => void;
  onRetryOnline: () => void;
  onSetRules: (rules: GameRules) => void;
  onToggleSeatSlot: (seat: SeatIndex) => void;
  onToggleReady: () => void;
  onStartRound: () => void;
}

export function RoomLobby({
  roomState,
  connectionStatus,
  connectionError,
  toastMessage,
  onLeave,
  onRetryOnline,
  onSetRules,
  onToggleSeatSlot,
  onToggleReady,
  onStartRound,
}: RoomLobbyProps): React.ReactElement {
  const [copied, setCopied] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);

  const isHost = roomState.mySeat === 0;
  const mySeatObj = roomState.seats[roomState.mySeat];
  const activeSeats = roomState.seats.filter((s) => s.slotType !== 'OPEN');
  const unreadyGuest = activeSeats.find(
    (s) => s.slotType === 'HUMAN' && !s.isHost && !s.isReady,
  );
  const canStart = activeSeats.length >= 2 && !unreadyGuest;

  const handleCopyInvite = async () => {
    const url = `${window.location.origin}${window.location.pathname}?room=${roomState.roomCode}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      // Fallback copy via temporary input
      const input = document.createElement('input');
      input.value = url;
      document.body.appendChild(input);
      input.select();
      document.execCommand('copy');
      document.body.removeChild(input);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    }
  };

  return (
    <div className="felt-table flex min-h-[100dvh] w-full flex-col items-center px-3 py-4 sm:px-6 sm:py-6">
      <div className="pointer-events-auto relative z-20 flex w-full max-w-4xl flex-1 flex-col gap-4">
        {/* Top Bar */}
        <header className="hud-panel flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onLeave}
              className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-semibold text-emerald-100 transition hover:bg-white/10 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Rời phòng</span>
            </button>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs text-emerald-200/70">Mã phòng:</span>
                <span className="font-mono-code rounded-lg bg-amber-400/15 px-2.5 py-0.5 text-base font-bold tracking-widest text-amber-300 border border-amber-400/30">
                  {roomState.roomCode}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Non-blocking Connection Badge */}
            <span
              id="lobby-connection-badge"
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold border ${
                connectionStatus === 'online'
                  ? 'border-emerald-400/35 bg-emerald-500/15 text-emerald-200'
                  : connectionStatus === 'connecting' || connectionStatus === 'reconnecting'
                    ? 'border-amber-400/35 bg-amber-500/15 text-amber-200'
                    : 'border-white/15 bg-white/5 text-emerald-100/80'
              }`}
            >
              {connectionStatus === 'online' ? (
                <Wifi className="h-3.5 w-3.5 text-emerald-300" />
              ) : connectionStatus === 'connecting' || connectionStatus === 'reconnecting' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-300" />
              ) : (
                <WifiOff className="h-3.5 w-3.5 text-emerald-200/75" />
              )}
              <span>
                {connectionStatus === 'online'
                  ? 'Sẵn sàng mời bạn (Online)'
                  : connectionStatus === 'connecting'
                    ? 'Đang mở kết nối online...'
                    : connectionStatus === 'reconnecting'
                      ? 'Đang kết nối lại...'
                      : 'Chế độ Offline / Chơi với Bot'}
              </span>
            </span>

            {isHost &&
              (connectionStatus === 'offline' ||
                connectionStatus === 'error' ||
                connectionStatus === 'idle') && (
                <button
                  type="button"
                  id="btn-retry-online"
                  onClick={onRetryOnline}
                  className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-white/10 px-2.5 py-1.5 text-xs font-bold text-emerald-100 transition hover:bg-white/20 cursor-pointer"
                  title="Thử kết nối online lại"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Thử online</span>
                </button>
              )}

            <button
              type="button"
              id="btn-copy-invite"
              onClick={handleCopyInvite}
              className="flex items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-400/15 px-3 py-2 text-xs font-bold text-amber-200 transition hover:bg-amber-400/25 cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-300" />
                  <span className="text-emerald-200">Đã chép link!</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span>Copy Link Mời Bạn</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setRulesOpen(true)}
              className="rounded-xl border border-white/10 bg-white/5 p-2 text-emerald-100/80 transition hover:bg-white/10 hover:text-white cursor-pointer"
              aria-label="Luật chơi"
              title="Luật chơi"
            >
              <BookOpen className="h-4 w-4" />
            </button>
          </div>
        </header>

        {(toastMessage || connectionError) && (
          <div className="rounded-xl border border-amber-400/35 bg-amber-500/15 px-4 py-2.5 text-xs font-medium text-amber-100 sm:text-sm">
            {toastMessage || connectionError}
          </div>
        )}

        {/* Rule Configuration Panel */}
        <section className="hud-panel rounded-2xl p-4 sm:p-5">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="h-4 w-4 text-amber-300" />
              <h2 className="text-sm font-bold text-white sm:text-base">
                Thiết Lập Luật Chơi
              </h2>
            </div>
            {!isHost && (
              <span className="text-xs text-emerald-200/70">
                Chủ phòng chọn luật
              </span>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <button
              type="button"
              disabled={!isHost}
              onClick={() =>
                onSetRules({ ...roomState.rules, region: 'TLMN' })
              }
              className={`rounded-2xl border p-3.5 text-left transition ${
                roomState.rules.region === 'TLMN'
                  ? 'border-amber-400 bg-amber-400/15'
                  : 'border-white/10 bg-black/20 hover:bg-white/5'
              } ${isHost ? 'cursor-pointer' : 'cursor-default opacity-90'}`}
            >
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold text-white">
                  Tiến Lên Miền Nam (TLMN)
                </span>
                {roomState.rules.region === 'TLMN' && (
                  <span className="rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-extrabold text-amber-950">
                    ĐANG CHỌN
                  </span>
                )}
              </div>
              <p className="mt-1 text-xs text-emerald-100/75">
                Không bắt đồng chất · 4 Đôi thông chặt không cần vòng · Tới Trắng &amp; Thối.
              </p>
            </button>

            <button
              type="button"
              disabled={!isHost}
              onClick={() =>
                onSetRules({ ...roomState.rules, region: 'TLMT' })
              }
              className={`rounded-2xl border p-3.5 text-left transition ${
                roomState.rules.region === 'TLMT'
                  ? 'border-amber-400 bg-amber-400/15'
                  : 'border-white/10 bg-black/20 hover:bg-white/5'
              } ${isHost ? 'cursor-pointer' : 'cursor-default opacity-90'}`}
            >
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold text-white">
                  Tiến Lên Miền Trung (TLMT)
                </span>
                {roomState.rules.region === 'TLMT' && (
                  <span className="rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-extrabold text-amber-950">
                    ĐANG CHỌN
                  </span>
                )}
              </div>
              <p className="mt-1 text-xs text-emerald-100/75">
                Đè bài theo chất/màu · Chặt Hàng đúng vòng · Xử Cóng / Cháy.
              </p>
            </button>
          </div>

          {/* TLMT Sub-Rule Toggle */}
          {roomState.rules.region === 'TLMT' && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/25 bg-black/25 px-3.5 py-2.5"
            >
              <span className="text-xs font-semibold text-amber-200">
                Kiểu đè bài Miền Trung:
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={!isHost}
                  onClick={() =>
                    onSetRules({
                      ...roomState.rules,
                      tlmtSubRule: 'SAME_SUIT',
                    })
                  }
                  className={`rounded-lg px-3 py-1 text-xs font-bold transition ${
                    roomState.rules.tlmtSubRule === 'SAME_SUIT'
                      ? 'bg-amber-400 text-amber-950'
                      : 'bg-white/10 text-emerald-100 hover:bg-white/15'
                  } ${isHost ? 'cursor-pointer' : 'cursor-default'}`}
                >
                  Đồng Chất (♠ ♣ ♦ ♥)
                </button>
                <button
                  type="button"
                  disabled={!isHost}
                  onClick={() =>
                    onSetRules({
                      ...roomState.rules,
                      tlmtSubRule: 'SAME_COLOR',
                    })
                  }
                  className={`rounded-lg px-3 py-1 text-xs font-bold transition ${
                    roomState.rules.tlmtSubRule === 'SAME_COLOR'
                      ? 'bg-amber-400 text-amber-950'
                      : 'bg-white/10 text-emerald-100 hover:bg-white/15'
                  } ${isHost ? 'cursor-pointer' : 'cursor-default'}`}
                >
                  Đồng Màu (Đỏ / Đen)
                </button>
              </div>
            </motion.div>
          )}
        </section>

        {/* 4-Seat Bento Grid */}
        <section className="grid gap-3 sm:grid-cols-2">
          {roomState.seats.map((seat) => {
            const isMine = seat.seatIndex === roomState.mySeat;
            const isOpen = seat.slotType === 'OPEN';
            const isBot = seat.slotType === 'BOT';

            return (
              <div
                key={seat.seatIndex}
                className={`hud-panel flex items-center justify-between gap-3 rounded-2xl p-4 transition ${
                  isMine ? 'ring-1 ring-amber-400/50' : ''
                } ${isOpen ? 'border-dashed border-white/15 opacity-80' : ''}`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  {isOpen ? (
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-dashed border-white/25 bg-white/5 text-emerald-200/50">
                      <UserPlus className="h-5 w-5" />
                    </div>
                  ) : (
                    <AvatarIcon id={seat.avatar} size={48} />
                  )}

                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-sm font-bold text-white sm:text-base">
                        {seat.nickname}
                      </span>
                      {seat.isHost && (
                        <Crown className="h-4 w-4 shrink-0 text-amber-300" />
                      )}
                      {isMine && (
                        <span className="rounded bg-amber-400/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-200">
                          Bạn
                        </span>
                      )}
                    </div>

                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                      {isBot ? (
                        <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/15 px-2 py-0.5 font-semibold text-emerald-300">
                          <Bot className="h-3 w-3" />
                          Bot Thông Minh
                        </span>
                      ) : isOpen ? (
                        <span className="text-emerald-100/55">
                          Đang chờ bạn bè vào...
                        </span>
                      ) : (
                        <span
                          className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-semibold ${
                            seat.isReady
                              ? 'bg-emerald-500/20 text-emerald-200'
                              : 'bg-amber-500/15 text-amber-200'
                          }`}
                        >
                          {seat.isHost
                            ? 'Chủ phòng'
                            : seat.isReady
                              ? 'Đã sẵn sàng'
                              : 'Chưa sẵn sàng'}
                        </span>
                      )}

                      {roomState.roundNumber > 0 && !isOpen && (
                        <span className="font-mono-code text-amber-200/90">
                          {seat.score >= 0 ? `+${seat.score}` : seat.score}đ
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Host Seat Slot Toggle */}
                {isHost && seat.seatIndex !== 0 && seat.slotType !== 'HUMAN' && (
                  <button
                    type="button"
                    onClick={() => onToggleSeatSlot(seat.seatIndex)}
                    className={`shrink-0 rounded-xl border px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                      isBot
                        ? 'border-white/15 bg-white/10 text-emerald-100 hover:bg-white/15'
                        : 'border-emerald-400/35 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
                    }`}
                  >
                    {isBot ? 'Mở cho bạn' : 'Thêm Bot'}
                  </button>
                )}
              </div>
            );
          })}
        </section>

        {/* Bottom Start / Ready Action */}
        <footer className="hud-panel mt-auto flex flex-col items-center justify-between gap-3 rounded-2xl p-4 sm:flex-row">
          <div className="text-center text-xs text-emerald-100/75 sm:text-left sm:text-sm">
            {isHost ? (
              canStart ? (
                <span>
                  Bàn <strong>{activeSeats.length} người</strong> đã sẵn sàng xuất phát!
                </span>
              ) : (
                <span className="text-amber-200">
                  {activeSeats.length < 2
                    ? 'Cần ít nhất 2 người chơi hoặc Bot để chia bài.'
                    : `Đang đợi ${unreadyGuest?.nickname} nhấn Sẵn sàng...`}
                </span>
              )
            ) : (
              <span>
                {mySeatObj.isReady
                  ? 'Bạn đã sẵn sàng! Đang đợi Chủ phòng chia bài...'
                  : 'Nhấn Sẵn Sàng để Chủ phòng có thể bắt đầu ván đấu.'}
              </span>
            )}
          </div>

          {isHost ? (
            <button
              type="button"
              id="btn-start-round"
              disabled={!canStart}
              onClick={onStartRound}
              className="gold-btn flex w-full items-center justify-center gap-2 rounded-2xl px-6 py-3 text-sm font-extrabold transition disabled:cursor-not-allowed disabled:opacity-45 sm:w-auto cursor-pointer"
            >
              <Play className="h-4.5 w-4.5 fill-current" />
              <span>Bắt Đầu Ván Đấu</span>
            </button>
          ) : (
            <button
              type="button"
              id="btn-toggle-ready"
              onClick={onToggleReady}
              className={`flex w-full items-center justify-center gap-2 rounded-2xl px-6 py-3 text-sm font-extrabold transition sm:w-auto cursor-pointer ${
                mySeatObj.isReady
                  ? 'border border-white/20 bg-white/10 text-white hover:bg-white/15'
                  : 'gold-btn'
              }`}
            >
              <Check className="h-4.5 w-4.5" />
              <span>{mySeatObj.isReady ? 'Hủy Sẵn Sàng' : 'Sẵn Sàng'}</span>
            </button>
          )}
        </footer>
      </div>

      <RulesModal
        open={rulesOpen}
        initialRegion={roomState.rules.region}
        onClose={() => setRulesOpen(false)}
      />
    </div>
  );
}
