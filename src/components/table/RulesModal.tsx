import { AnimatePresence, motion } from 'framer-motion';
import { BookOpen, Keyboard, ShieldAlert, Sparkles, X } from 'lucide-react';
import React, { useState } from 'react';
import type { RegionRule } from '../../engine/types';

interface RulesModalProps {
  open: boolean;
  initialRegion?: RegionRule;
  onClose: () => void;
}

export function RulesModal({
  open,
  initialRegion = 'TLMN',
  onClose,
}: RulesModalProps): React.ReactElement {
  const [tab, setTab] = useState<'TLMN' | 'TLMT' | 'CONTROLS'>(initialRegion);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-6 backdrop-blur-xs"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ type: 'spring', stiffness: 360, damping: 28 }}
            className="hud-panel relative flex max-h-[88dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl text-left"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-400/15 text-amber-300">
                  <BookOpen className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-white sm:text-lg">
                    Luật Chơi &amp; Thao Tác
                  </h2>
                  <p className="text-xs text-emerald-200/70">
                    Chuẩn Tiến Lên Miền Nam &amp; Miền Trung
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl p-2 text-emerald-100/70 transition hover:bg-white/10 hover:text-white"
                aria-label="Đóng hướng dẫn"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Tabs */}
            <div className="flex gap-2 border-b border-white/10 bg-black/20 px-5 py-2.5">
              <button
                type="button"
                onClick={() => setTab('TLMN')}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition sm:text-sm ${
                  tab === 'TLMN'
                    ? 'bg-amber-400 text-amber-950'
                    : 'text-emerald-100/75 hover:bg-white/10'
                }`}
              >
                Miền Nam (TLMN)
              </button>
              <button
                type="button"
                onClick={() => setTab('TLMT')}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition sm:text-sm ${
                  tab === 'TLMT'
                    ? 'bg-amber-400 text-amber-950'
                    : 'text-emerald-100/75 hover:bg-white/10'
                }`}
              >
                Miền Trung (TLMT)
              </button>
              <button
                type="button"
                onClick={() => setTab('CONTROLS')}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition sm:text-sm ${
                  tab === 'CONTROLS'
                    ? 'bg-amber-400 text-amber-950'
                    : 'text-emerald-100/75 hover:bg-white/10'
                }`}
              >
                Phím Tắt &amp; Cử Chỉ
              </button>
            </div>

            {/* Body */}
            <div className="space-y-4 overflow-y-auto p-5 text-sm leading-relaxed text-emerald-50/90">
              {tab === 'TLMN' && (
                <>
                  <section className="rounded-xl border border-white/10 bg-white/5 p-3.5">
                    <h3 className="mb-1.5 font-bold text-amber-300">
                      1. Thứ tự lá bài &amp; Bộ hợp lệ
                    </h3>
                    <p className="text-xs sm:text-sm text-emerald-100/80">
                      Giá trị tăng dần: <span className="font-mono-code font-bold text-white">3 &lt; 4 &lt; ... &lt; K &lt; A &lt; 2 (Heo)</span>.
                      Chất tăng dần: <span className="font-bold text-white">♠ &lt; ♣ &lt; ♦ &lt; ♥</span>.
                      Ván đầu người giữ <span className="font-bold text-amber-300">3♠</span> đánh trước (phải kèm 3♠); các ván sau người Về Nhất đi trước.
                      <br />
                      Các bộ: Lá lẻ (Rác), Đôi, Sám cô, Sảnh (từ 3 lá liên tiếp, không chứa 2), 3 Đôi thông, 4 Đôi thông, Tứ quý.
                    </p>
                  </section>

                  <section className="rounded-xl border border-white/10 bg-white/5 p-3.5">
                    <h3 className="mb-1.5 flex items-center gap-1.5 font-bold text-amber-300">
                      <Sparkles className="h-4 w-4" />
                      2. Quy tắc Chặt Heo &amp; Chặt Chồng
                    </h3>
                    <ul className="list-disc space-y-1 pl-5 text-xs sm:text-sm text-emerald-100/80">
                      <li><strong>3 Đôi Thông:</strong> Chặt 1 Heo hoặc 3 Đôi thông nhỏ hơn.</li>
                      <li><strong>Tứ Quý:</strong> Chặt 1 Heo, Đôi Heo, 3 Đôi thông, hoặc Tứ quý nhỏ hơn.</li>
                      <li><strong>4 Đôi Thông:</strong> Chặt 1 Heo, Đôi Heo, 3 Đôi thông, Tứ quý, hoặc 4 Đôi thông nhỏ hơn. Đặc biệt được <strong>chặt không cần vòng</strong> (kể cả khi đã bỏ lượt)!</li>
                    </ul>
                  </section>

                  <section className="rounded-xl border border-white/10 bg-white/5 p-3.5">
                    <h3 className="mb-1.5 flex items-center gap-1.5 font-bold text-amber-300">
                      <ShieldAlert className="h-4 w-4" />
                      3. Tới Trắng &amp; Phạt Thối
                    </h3>
                    <p className="text-xs sm:text-sm text-emerald-100/80">
                      <strong>Tới Trắng</strong> khi chia bài có: Sảnh Rồng (3→A), Tứ quý 2, 5 Đôi thông, 6 Đôi, hoặc 4 Sám cô.
                      <br />
                      <strong>Thối cuối ván:</strong> Còn giữ Heo Đen (-3đ), Heo Đỏ (-6đ), 3 Đôi thông (-6đ), Tứ quý (-8đ), 4 Đôi thông (-12đ) sẽ bị trừ điểm chuyển cho người Nhất.
                    </p>
                  </section>
                </>
              )}

              {tab === 'TLMT' && (
                <>
                  <section className="rounded-xl border border-white/10 bg-white/5 p-3.5">
                    <h3 className="mb-1.5 font-bold text-amber-300">
                      1. Đồng Chất vs Đồng Màu
                    </h3>
                    <ul className="list-disc space-y-1.5 pl-5 text-xs sm:text-sm text-emerald-100/80">
                      <li>
                        <strong>Đồng Chất:</strong> Lá lẻ, Đôi và Sảnh khi đè phải trùng đúng chất (VD: 5♥ phải đè bằng quân lớn hơn chất ♥; đôi ♠♥ đè bằng đôi ♠♥; sảnh đồng chất đè bằng sảnh đồng chất).
                      </li>
                      <li>
                        <strong>Đồng Màu:</strong> Đỏ (♦ ♥) chỉ đè Đỏ, Đen (♠ ♣) chỉ đè Đen. Riêng <strong>Heo (2)</strong> vẫn đè được mọi lá thường không cần trùng chất/màu.
                      </li>
                    </ul>
                  </section>

                  <section className="rounded-xl border border-white/10 bg-white/5 p-3.5">
                    <h3 className="mb-1.5 font-bold text-amber-300">
                      2. Hàng &amp; Cóng / Cháy
                    </h3>
                    <ul className="list-disc space-y-1.5 pl-5 text-xs sm:text-sm text-emerald-100/80">
                      <li>
                        <strong>Chặt Hàng đúng vòng:</strong> 4 Đôi thông trong Miền Trung <em>không</em> được chặt cướp vòng khi đã bỏ lượt hoặc chưa tới lượt.
                      </li>
                      <li>
                        <strong>Cóng / Cháy:</strong> Khi người Nhất về hết bài mà đối thủ chưa đánh được bất kỳ lá nào, người đó bị xử Cóng (-8đ thưởng cho Nhất + tính Thối bài trên tay).
                      </li>
                    </ul>
                  </section>
                </>
              )}

              {tab === 'CONTROLS' && (
                <section className="rounded-xl border border-white/10 bg-white/5 p-4 space-y-3">
                  <h3 className="flex items-center gap-2 font-bold text-amber-300">
                    <Keyboard className="h-4 w-4" />
                    Thao tác nhanh trên Máy tính &amp; Điện thoại
                  </h3>
                  <div className="grid gap-2.5 sm:grid-cols-2 text-xs sm:text-sm">
                    <div className="rounded-lg bg-black/25 p-3 border border-white/5">
                      <div className="font-bold text-white">Chọn &amp; Sắp Xếp Bài</div>
                      <p className="mt-1 text-emerald-100/75">
                        Chạm để nhấc/hạ bài. Kéo ngang lá bài để tự sắp xếp vị trí trên tay theo ý muốn.
                      </p>
                    </div>
                    <div className="rounded-lg bg-black/25 p-3 border border-white/5">
                      <div className="font-bold text-white">Đánh Bài An Toàn</div>
                      <p className="mt-1 text-emerald-100/75">
                        Chạm từng lá (hoặc nhấn Gợi ý) để chọn bộ hợp lệ, sau đó nhấn nút <strong>Đánh</strong> để xác nhận đánh ra bàn.
                      </p>
                    </div>
                    <div className="rounded-lg bg-black/25 p-3 border border-white/5">
                      <div className="font-bold text-white">Phím Tắt Bàn Phím</div>
                      <p className="mt-1 text-emerald-100/75">
                        <span className="font-mono-code text-amber-300">Space</span> Đánh ·{' '}
                        <span className="font-mono-code text-amber-300">Esc</span> Bỏ lượt ·{' '}
                        <span className="font-mono-code text-amber-300">H</span> Gợi ý ·{' '}
                        <span className="font-mono-code text-amber-300">S</span> Xếp bài
                      </p>
                    </div>
                    <div className="rounded-lg bg-black/25 p-3 border border-white/5">
                      <div className="font-bold text-white">Đồng Hồ 30 Giây</div>
                      <p className="mt-1 text-emerald-100/75">
                        Hết 30 giây sẽ tự Bỏ lượt (hoặc tự đánh 1 lá lẻ nhỏ nhất nếu đang giữ cái đi đầu).
                      </p>
                    </div>
                  </div>
                </section>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
