import { motion } from 'framer-motion';
import { BookOpen, Bot, LogIn, PlusCircle, Sparkles, Users } from 'lucide-react';
import React, { useState } from 'react';
import { AVATARS } from '../../utils/avatarData';
import { AvatarIcon } from '../../utils/avatars';
import type { PlayerProfile } from '../../utils/storage';
import { RulesModal } from '../table/RulesModal';

interface LandingScreenProps {
  profile: PlayerProfile;
  initialInviteCode: string | null;
  connectionError: string | null;
  toastMessage: string | null;
  onUpdateProfile: (next: Partial<PlayerProfile>) => void;
  onCreateRoom: (profile: PlayerProfile) => void;
  onQuickPlay: (profile: PlayerProfile) => void;
  onJoinRoom: (code: string, profile: PlayerProfile) => void;
}

export function LandingScreen({
  profile,
  initialInviteCode,
  connectionError,
  toastMessage,
  onUpdateProfile,
  onCreateRoom,
  onQuickPlay,
  onJoinRoom,
}: LandingScreenProps): React.ReactElement {
  const [nickname, setNickname] = useState(profile.nickname);
  const [avatar, setAvatar] = useState(profile.avatar);
  const [joinCode, setJoinCode] = useState(initialInviteCode ?? '');
  const [rulesOpen, setRulesOpen] = useState(false);

  const commitProfile = (): PlayerProfile => {
    const clean = {
      ...profile,
      nickname: nickname.trim().slice(0, 18) || 'Cao Thủ',
      avatar,
    };
    onUpdateProfile(clean);
    return clean;
  };

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinCode.trim()) return;
    onJoinRoom(joinCode, commitProfile());
  };

  return (
    <div className="felt-table flex min-h-[100dvh] w-full flex-col items-center justify-center px-4 py-8">
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className="relative z-10 flex w-full max-w-lg flex-col items-center"
      >
        {/* Custom Fanned Card Emblem */}
        <div className="mb-3 flex items-center justify-center" aria-hidden="true">
          <div className="relative h-14 w-24">
            <div className="absolute left-1 top-1 h-12 w-9 -rotate-12 rounded-lg border border-amber-300/60 bg-[#fbf6ec] shadow-md flex flex-col items-center justify-center text-[#14181f] font-bold text-xs">
              <span>A</span>
              <span className="text-[11px]">♠</span>
            </div>
            <div className="absolute left-5 top-0 h-12 w-9 -rotate-3 rounded-lg border border-amber-400 bg-[#fffdf9] shadow-lg flex flex-col items-center justify-center text-[#c9252d] font-bold text-xs">
              <span>2</span>
              <span className="text-[11px]">♥</span>
            </div>
            <div className="absolute left-10 top-0.5 h-12 w-9 rotate-6 rounded-lg border border-amber-300/60 bg-[#fbf6ec] shadow-lg flex flex-col items-center justify-center text-[#c9252d] font-bold text-xs">
              <span>K</span>
              <span className="text-[11px]">♦</span>
            </div>
            <div className="absolute left-14 top-1.5 h-12 w-9 rotate-15 rounded-lg border border-amber-300/50 bg-[#f6eee0] shadow-md flex flex-col items-center justify-center text-[#14181f] font-bold text-xs">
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
          Miền Nam &amp; Miền Trung · Chơi 4 người P2P tức thì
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
        <div className="hud-panel mt-5 w-full rounded-3xl p-5 sm:p-6">
          {(connectionError || toastMessage) && (
            <div className="mb-4 rounded-xl border border-red-400/40 bg-red-500/15 px-3.5 py-2.5 text-xs font-medium text-red-100">
              {toastMessage || connectionError}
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
                  placeholder="Nhập tên cao thủ..."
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
                      className={`flex items-center justify-center rounded-full p-0.5 transition ${
                        active
                          ? 'scale-105 ring-2 ring-amber-400 bg-amber-400/20'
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
              onClick={() => onCreateRoom(commitProfile())}
              className="gold-btn flex items-center justify-center gap-2 rounded-2xl px-4 py-3 text-sm font-extrabold transition cursor-pointer"
            >
              <PlusCircle className="h-4.5 w-4.5" />
              <span>Tạo Phòng Mới</span>
            </button>

            <button
              type="button"
              id="btn-quick-play"
              onClick={() => onQuickPlay(commitProfile())}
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
                id="input-room-code"
                type="text"
                maxLength={6}
                value={joinCode}
                onChange={(e) =>
                  setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))
                }
                placeholder="Nhập mã phòng (VD: ABCD)"
                className="font-mono-code w-full rounded-xl border border-white/15 bg-black/30 py-2.5 pr-3 pl-9 text-sm font-bold tracking-widest text-white placeholder:font-sans placeholder:tracking-normal placeholder:font-normal placeholder:text-emerald-100/35 outline-none transition focus:border-amber-400/70"
              />
            </div>
            <button
              type="submit"
              id="btn-join-room"
              disabled={joinCode.trim().length < 4}
              className="flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/10 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
            >
              <LogIn className="h-4 w-4" />
              <span>Vào Phòng</span>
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
      </motion.div>

      <RulesModal open={rulesOpen} onClose={() => setRulesOpen(false)} />
    </div>
  );
}
