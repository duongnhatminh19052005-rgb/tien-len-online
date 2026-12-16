import { motion } from 'framer-motion';
import {
  AlertCircle,
  BookOpen,
  Bot,
  Loader2,
  LogIn,
  PlusCircle,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import React, { useRef, useState } from 'react';
import type { ConnectionStatus } from '../../network/protocol';
import { AVATARS } from '../../utils/avatarData';
import { AvatarIcon } from '../../utils/avatars';
import {
  normalizeRoomCodeInput,
  type PlayerProfile,
} from '../../utils/storage';
import { RulesModal } from '../table/RulesModal';

interface LandingScreenProps {
  profile: PlayerProfile;
  initialInviteCode: string | null;
  connectionStatus: ConnectionStatus;
  connectionError: string | null;
  toastMessage: string | null;
  onUpdateProfile: (next: Partial<PlayerProfile>) => void;
  onCreateRoom: (profile: PlayerProfile) => void;
  onQuickPlay: (profile: PlayerProfile) => void;
  onJoinRoom: (code: string, profile: PlayerProfile) => void;
  onCancelJoin: () => void;
}

export function LandingScreen({
  profile,
  initialInviteCode,
  connectionStatus,
  connectionError,
  toastMessage,
  onUpdateProfile,
  onCreateRoom,
  onQuickPlay,
  onJoinRoom,
  onCancelJoin,
}: LandingScreenProps): React.ReactElement {
  const [nickname, setNickname] = useState(profile.nickname);
  const [avatar, setAvatar] = useState(profile.avatar);
  const [joinCode, setJoinCode] = useState(
    initialInviteCode ? normalizeRoomCodeInput(initialInviteCode) : '',
  );
  const [localError, setLocalError] = useState<string | null>(null);
  const [rulesOpen, setRulesOpen] = useState(false);
  const roomInputRef = useRef<HTMLInputElement | null>(null);

  const isJoining =
    connectionStatus === 'connecting' || connectionStatus === 'reconnecting';

  const commitProfile = (): PlayerProfile => {
    const resolvedName = nickname.trim().slice(0, 18) || 'Người chơi';
    if (nickname.trim() !== resolvedName) {
      setNickname(resolvedName);
    }
    const clean: PlayerProfile = {
      ...profile,
      nickname: resolvedName,
      avatar,
    };
    onUpdateProfile(clean);
    return clean;
  };

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isJoining) return;
    const normalized = normalizeRoomCodeInput(joinCode);
    if (normalized !== joinCode) {
      setJoinCode(normalized);
    }
    if (normalized.length < 4) {
      setLocalError('Vui lòng nhập đủ 4 ký tự mã phòng (VD: ABCD).');
      roomInputRef.current?.focus();
      return;
    }
    setLocalError(null);
    onJoinRoom(normalized, commitProfile());
  };

  const alertMessage = localError || toastMessage || connectionError;

  return (
    <div className="felt-table flex min-h-[100dvh] w-full flex-col items-center justify-center px-4 py-8">
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35 }}
        className="pointer-events-auto relative z-20 flex w-full max-w-lg flex-col items-center"
      >
        {/* Custom Fanned Card Emblem */}
        <div className="mb-3 flex items-center justify-center" aria-hidden="true">
          <div className="relative h-14 w-24">
            <div className="absolute left-1 top-1 flex h-12 w-9 -rotate-12 flex-col items-center justify-center rounded-lg border border-amber-300/60 bg-[#fbf6ec] text-xs font-bold text-[#14181f] shadow-md">
              <span>A</span>
              <span className="text-[11px]">♠</span>
            </div>
            <div className="absolute left-5 top-0 flex h-12 w-9 -rotate-3 flex-col items-center justify-center rounded-lg border border-amber-400 bg-[#fffdf9] text-xs font-bold text-[#c9252d] shadow-lg">
              <span>2</span>
              <span className="text-[11px]">♥</span>
            </div>
            <div className="absolute left-10 top-0.5 flex h-12 w-9 rotate-6 flex-col items-center justify-center rounded-lg border border-amber-300/60 bg-[#fbf6ec] text-xs font-bold text-[#c9252d] shadow-lg">
              <span>K</span>
              <span className="text-[11px]">♦</span>
            </div>
            <div className="absolute left-14 top-1.5 flex h-12 w-9 rotate-15 flex-col items-center justify-center rounded-lg border border-amber-300/50 bg-[#f6eee0] text-xs font-bold text-[#14181f] shadow-md">
              <span>Q</span>
              <span className="text-[11px]">♣</span>
            </div>
          </div>
        </div>

        {/* Single Semantic Page Title */}
        <h1 className="font-display text-center text-4xl font-extrabold tracking-tight text-[#fdf9ef] sm:text-5xl">
          Tiến Lên Online
        </h1>
        <p className="mt-1.5 text-center text-xs font-medium tracking-wide text-emerald-200/80 sm:text-sm">
          Miền Nam &amp; Miền Trung · Chơi 4 người Online · Kết nối siêu tốc
        </p>

        {/* Invite Notification */}
        {initialInviteCode && (
          <div className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl border border-amber-400/40 bg-amber-400/15 px-4 py-2 text-xs font-semibold text-amber-200 sm:text-sm">
            <Sparkles className="h-4 w-4 shrink-0 text-amber-300" />
            <span>
              Bạn được mời vào phòng{' '}
              <strong className="font-mono-code text-white">{initialInviteCode}</strong>
            </span>
          </div>
        )}

        {/* Main Profile & Action Card */}
        <div className="hud-panel relative z-20 mt-5 w-full rounded-3xl p-5 sm:p-6">
          {/* Connecting Banner */}
          {isJoining && (
            <div
              role="status"
              className="mb-4 flex items-center justify-between gap-2 rounded-xl border border-amber-400/45 bg-amber-400/15 px-3.5 py-2.5 text-xs font-semibold text-amber-100"
            >
              <div className="flex items-center gap-2">
                <Loader2 className="h-4 w-4 shrink-0 animate-spin text-amber-300" />
                <span>
                  Đang kết nối tới phòng{' '}
                  <strong className="font-mono-code text-white">
                    {normalizeRoomCodeInput(joinCode) || initialInviteCode}
                  </strong>
                  ...
                </span>
              </div>
              <button
                type="button"
                id="btn-cancel-join"
                onClick={() => {
                  setLocalError(null);
                  onCancelJoin();
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2 py-1 text-[11px] font-bold text-white hover:bg-white/20 cursor-pointer"
              >
                <X className="h-3 w-3" />
                <span>Hủy</span>
              </button>
            </div>
          )}

          {/* Error / Validation Alert */}
          {alertMessage && !isJoining && (
            <div
              role="alert"
              className="mb-4 flex items-start gap-2 rounded-xl border border-red-400/45 bg-red-500/15 px-3.5 py-2.5 text-xs font-medium text-red-100"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-300" />
              <span>{alertMessage}</span>
            </div>
          )}

          {/* Profile Editor */}
          <div className="space-y-4">
            <div className="flex items-center gap-3.5">
              <AvatarIcon id={avatar} size={56} className="shadow-lg" />
              <div className="flex-1">
                <label
                  htmlFor="player-nickname"
                  className="mb-1 block text-xs font-semibold text-emerald-100/75"
                >
                  Tên hiển thị của bạn
                </label>
                <input
                  id="player-nickname"
                  type="text"
                  maxLength={18}
                  value={nickname}
                  onChange={(e) => setNickname(e.target.value)}
                  placeholder="Người chơi"
                  className="w-full rounded-xl border border-white/15 bg-black/30 px-3.5 py-2.5 text-sm font-semibold text-white placeholder-emerald-100/35 outline-none transition focus:border-amber-400/70"
                />
              </div>
            </div>

            {/* 8-Avatar Grid */}
            <div>
              <span className="mb-2 block text-xs font-medium text-emerald-100/70">
                Chọn linh vật đại diện
              </span>
              <div className="grid grid-cols-8 gap-1.5 sm:gap-2">
                {AVATARS.map((item) => {
                  const active = avatar === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setAvatar(item.id)}
                      title={item.label}
                      className={`flex items-center justify-center rounded-full p-0.5 transition cursor-pointer ${
                        active
                          ? 'scale-105 bg-amber-400/20 ring-2 ring-amber-400'
                          : 'opacity-70 hover:opacity-100'
                      }`}
                    >
                      <AvatarIcon id={item.id} size={38} />
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="my-5 h-px bg-white/10" />

          {/* Primary Actions */}
          <div className="grid gap-2.5 sm:grid-cols-2">
            <button
              type="button"
              id="btn-create-room"
              onClick={() => {
                setLocalError(null);
                onCreateRoom(commitProfile());
              }}
              className="gold-btn flex items-center justify-center gap-2 rounded-2xl px-4 py-3 text-sm font-extrabold transition cursor-pointer"
            >
              <PlusCircle className="h-4.5 w-4.5" />
              <span>Tạo Phòng Mới</span>
            </button>

            <button
              type="button"
              id="btn-quick-play"
              onClick={() => {
                setLocalError(null);
                onQuickPlay(commitProfile());
              }}
              className="flex items-center justify-center gap-2 rounded-2xl border border-emerald-400/30 bg-emerald-500/15 px-4 py-3 text-sm font-bold text-emerald-100 transition hover:bg-emerald-500/25 cursor-pointer"
            >
              <Bot className="h-4.5 w-4.5 text-emerald-300" />
              <span>Chơi Nhanh Với Bot</span>
            </button>
          </div>

          {/* Join By Room Code */}
          <form onSubmit={handleJoinSubmit} className="mt-3 flex gap-2">
            <div className="relative flex-1">
              <Users className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-emerald-200/50" />
              <input
                ref={roomInputRef}
                id="input-room-code"
                type="text"
                value={joinCode}
                autoCapitalize="characters"
                autoCorrect="off"
                autoComplete="off"
                spellCheck={false}
                enterKeyHint="go"
                onChange={(e) => {
                  setLocalError(null);
                  setJoinCode(normalizeRoomCodeInput(e.target.value));
                }}
                placeholder="Nhập mã 4 ký tự (VD: ABCD)"
                className="font-mono-code w-full rounded-xl border border-white/15 bg-black/30 py-2.5 pr-3 pl-9 text-sm font-bold uppercase tracking-widest text-white placeholder:font-sans placeholder:font-normal placeholder:normal-case placeholder:tracking-normal placeholder:text-emerald-100/35 outline-none transition focus:border-amber-400/70"
              />
            </div>
            <button
              type="submit"
              id="btn-join-room"
              disabled={isJoining}
              className="flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/10 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-55 cursor-pointer"
            >
              {isJoining ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Đang vào...</span>
                </>
              ) : (
                <>
                  <LogIn className="h-4 w-4" />
                  <span>Vào Phòng</span>
                </>
              )}
            </button>
          </form>
        </div>

        {/* Footer Rules Trigger */}
        <button
          type="button"
          onClick={() => setRulesOpen(true)}
          className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-black/25 px-4 py-1.5 text-xs font-medium text-emerald-100/80 transition hover:bg-white/10 hover:text-white cursor-pointer"
        >
          <BookOpen className="h-3.5 w-3.5 text-amber-300" />
          <span>Luật chơi Miền Nam &amp; Miền Trung</span>
        </button>
        <span
          id="build-version-tag"
          className="mt-2 font-mono-code text-[11px] font-medium tracking-wider text-emerald-200/50"
        >
          v2.0-CF
        </span>
      </motion.div>

      <RulesModal open={rulesOpen} onClose={() => setRulesOpen(false)} />
    </div>
  );
}
