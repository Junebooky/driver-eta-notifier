'use client';

import React, { useEffect, useState } from 'react';
import { X, Maximize2, MessageSquare, Sparkles, Moon, Sun } from 'lucide-react';
import { haptics } from '@/utils/haptics';
import {
  VIP_GUEST_PHRASE_CARDS,
  formatVipNameboardText,
  type VipGuestPhraseCard,
} from '@/utils/driverConvenience';

interface VipNameboardModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultGuestName?: string;
  brandTitle?: string;
}

const HONORIFICS = ['', 'Mr.', 'Ms.', 'Dr.', 'VIP'] as const;

export const VipNameboardModal: React.FC<VipNameboardModalProps> = ({
  isOpen,
  onClose,
  defaultGuestName = '',
  brandTitle = 'VIP LIMOUSINE KOREA',
}) => {
  const [activeTab, setActiveTab] = useState<'picket' | 'phrases'>('picket');
  const [honorific, setHonorific] = useState<(typeof HONORIFICS)[number]>('');
  const [guestName, setGuestName] = useState(defaultGuestName);
  const [subtitle, setSubtitle] = useState(brandTitle);
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [fullScreenMode, setFullScreenMode] = useState<'picket' | VipGuestPhraseCard | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setFullScreenMode(null);
      return;
    }
    setGuestName((prev) => prev || defaultGuestName || '');
    const origOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = origOverflow;
    };
  }, [isOpen, defaultGuestName]);

  if (!isOpen) return null;

  const displayBoardName = formatVipNameboardText(guestName, honorific);

  // Full-screen luxury display mode (for holding up at airport arrivals or showing phrase to VIP guest)
  if (fullScreenMode) {
    const isDark = theme === 'dark';
    const isPicket = fullScreenMode === 'picket';
    const fontSizeClass = isPicket
      ? displayBoardName.length > 18
        ? 'text-4xl sm:text-6xl'
        : displayBoardName.length > 10
          ? 'text-5xl sm:text-7xl'
          : 'text-6xl sm:text-8xl'
      : 'text-3xl sm:text-5xl';

    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label="VIP 전체화면 안내"
        onClick={() => {
          haptics.lightTap();
          setFullScreenMode(null);
        }}
        className={`fixed inset-0 z-[70] flex flex-col items-center justify-center p-8 text-center select-none cursor-pointer transition-colors ${
          isDark ? 'bg-[#0B1220] text-white' : 'bg-white text-[#0F172A]'
        }`}
      >
        <div className="max-w-3xl w-full space-y-6">
          {isPicket ? (
            <>
              {subtitle.trim() && (
                <p
                  className={`text-xs sm:text-sm font-bold tracking-[0.28em] uppercase ${
                    isDark ? 'text-amber-300/90' : 'text-[#1E60F3]'
                  }`}
                >
                  {subtitle.trim()}
                </p>
              )}
              <h1 className={`${fontSizeClass} font-black tracking-tight leading-tight break-words`}>
                {displayBoardName}
              </h1>
              <div
                className={`mx-auto h-0.5 w-16 rounded-full ${
                  isDark ? 'bg-amber-300/40' : 'bg-slate-200'
                }`}
              />
            </>
          ) : (
            <>
              <p
                className={`text-xs sm:text-sm font-bold tracking-[0.2em] uppercase ${
                  isDark ? 'text-blue-300' : 'text-[#1E60F3]'
                }`}
              >
                {brandTitle}
              </p>
              <p className={`${fontSizeClass} font-extrabold leading-snug whitespace-pre-line break-words`}>
                {fullScreenMode.enText}
              </p>
              <p className={`text-sm sm:text-base font-medium ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                {fullScreenMode.koSub}
              </p>
            </>
          )}
        </div>

        <span
          className={`fixed bottom-8 text-[11px] font-semibold tracking-wide ${
            isDark ? 'text-white/40' : 'text-slate-400'
          }`}
        >
          화면을 터치하면 돌아갑니다
        </span>
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/60 backdrop-blur-sm p-0 sm:p-4 driver-modal-backdrop select-none"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          haptics.lightTap();
          onClose();
        }
      }}
    >
      <div
        className="w-full max-w-md bg-[#F6F8FC] rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-100 overflow-hidden flex flex-col max-h-[88dvh] driver-modal-card"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 pt-5 pb-3.5 bg-white border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-[#EEF4FF] text-[#1E60F3] flex items-center justify-center">
              <Sparkles className="w-4.5 h-4.5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-slate-900 tracking-tight">VIP 피켓 · 영문 안내</h2>
              <p className="text-[11px] font-semibold text-slate-400">공항 픽업 네임보드 & 외국인 승객 카드</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              haptics.lightTap();
              onClose();
            }}
            className="w-8 h-8 rounded-full bg-[#EDF1F7] hover:bg-slate-200/80 text-slate-500 flex items-center justify-center cursor-pointer"
            aria-label="닫기"
          >
            <X className="w-4 h-4 stroke-[2.2]" />
          </button>
        </div>

        {/* Segmented Tab */}
        <div className="px-4 pt-3.5">
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-white border border-slate-100/90 shadow-[0_3px_12px_rgba(15,23,42,0.04)]">
            <button
              type="button"
              onClick={() => {
                haptics.selection();
                setActiveTab('picket');
              }}
              className={`py-2 rounded-xl text-xs font-extrabold transition-all cursor-pointer ${
                activeTab === 'picket'
                  ? 'bg-[#1E60F3] text-white shadow-[0_3px_10px_rgba(30,96,243,0.28)]'
                  : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              공항 픽업 피켓
            </button>
            <button
              type="button"
              onClick={() => {
                haptics.selection();
                setActiveTab('phrases');
              }}
              className={`py-2 rounded-xl text-xs font-extrabold transition-all cursor-pointer flex items-center justify-center gap-1 ${
                activeTab === 'phrases'
                  ? 'bg-[#1E60F3] text-white shadow-[0_3px_10px_rgba(30,96,243,0.28)]'
                  : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>영문 안내 카드</span>
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
          {activeTab === 'picket' ? (
            <>
              {/* Live Mini Preview */}
              <div
                onClick={() => {
                  haptics.mediumTap();
                  setFullScreenMode('picket');
                }}
                className={`rounded-3xl p-6 text-center cursor-pointer transition-all active:scale-[0.99] shadow-[0_8px_24px_rgba(15,23,42,0.12)] border ${
                  theme === 'dark'
                    ? 'bg-[#0B1220] text-white border-slate-800'
                    : 'bg-white text-slate-900 border-slate-200/80'
                }`}
              >
                {subtitle.trim() && (
                  <p
                    className={`text-[10px] font-bold tracking-[0.24em] uppercase mb-2 ${
                      theme === 'dark' ? 'text-amber-300/90' : 'text-[#1E60F3]'
                    }`}
                  >
                    {subtitle.trim()}
                  </p>
                )}
                <p className="text-2xl sm:text-3xl font-black tracking-tight break-words">
                  {displayBoardName}
                </p>
                <p className={`mt-3 text-[11px] font-semibold ${theme === 'dark' ? 'text-white/50' : 'text-slate-400'}`}>
                  탭하면 전체화면 피켓으로 전환됩니다
                </p>
              </div>

              {/* Controls Card */}
              <div className="bg-white border border-slate-100/90 rounded-3xl p-4 shadow-[0_4px_16px_rgba(15,23,42,0.04)] space-y-3">
                <div>
                  <span className="block text-[11px] font-bold text-slate-500 mb-1.5">호칭 선택</span>
                  <div className="grid grid-cols-5 gap-1.5">
                    {HONORIFICS.map((h) => (
                      <button
                        key={h || 'none'}
                        type="button"
                        onClick={() => {
                          haptics.selection();
                          setHonorific(h);
                        }}
                        className={`h-9 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                          honorific === h
                            ? 'bg-[#EEF4FF] text-[#1E60F3] border border-blue-200'
                            : 'bg-slate-50 text-slate-600 border border-transparent hover:bg-slate-100'
                        }`}
                      >
                        {h || '없음'}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-500 mb-1.5">승객명 / 단체명</label>
                  <input
                    type="text"
                    value={guestName}
                    onChange={(e) => setGuestName(e.target.value)}
                    placeholder="예: John Smith 또는 Balenciaga"
                    className="w-full h-11 px-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 text-sm font-bold text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#1E60F3] focus:bg-white transition-all"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-500 mb-1.5">상단 문구 (선택)</label>
                  <input
                    type="text"
                    value={subtitle}
                    onChange={(e) => setSubtitle(e.target.value)}
                    placeholder="VIP LIMOUSINE KOREA"
                    className="w-full h-10 px-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 text-xs font-semibold text-slate-700 placeholder:text-slate-400 focus:outline-none focus:border-[#1E60F3] focus:bg-white transition-all"
                  />
                </div>

                <div className="flex items-center justify-between pt-1">
                  <span className="text-[11px] font-bold text-slate-500">배경 테마</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setTheme('dark')}
                      className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                        theme === 'dark' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      <Moon className="w-3.5 h-3.5" />
                      <span>블랙</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setTheme('light')}
                      className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                        theme === 'light'
                          ? 'bg-[#1E60F3] text-white'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      <Sun className="w-3.5 h-3.5" />
                      <span>화이트</span>
                    </button>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  haptics.mediumTap();
                  setFullScreenMode('picket');
                }}
                className="w-full h-12 rounded-2xl bg-[#1E60F3] hover:bg-[#1650D6] text-white text-sm font-extrabold shadow-[0_6px_18px_rgba(30,96,243,0.30)] flex items-center justify-center gap-2 active:scale-98 transition-all cursor-pointer"
              >
                <Maximize2 className="w-4 h-4" />
                <span>전체화면 피켓 띄우기</span>
              </button>
            </>
          ) : (
            <div className="space-y-2.5">
              <p className="text-[11px] font-semibold text-slate-500 px-1">
                카드를 누르면 승객에게 바로 보여줄 수 있는 큰 글씨 전체화면으로 열립니다.
              </p>
              {VIP_GUEST_PHRASE_CARDS.map((card) => (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => {
                    haptics.mediumTap();
                    setFullScreenMode(card);
                  }}
                  className="w-full text-left bg-white hover:bg-[#FBFDFF] border border-slate-100/90 hover:border-blue-200 rounded-2xl p-4 shadow-[0_3px_14px_rgba(15,23,42,0.05)] space-y-1.5 active:scale-[0.99] transition-all cursor-pointer"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-[#1E60F3] bg-[#EEF4FF] px-2 py-0.5 rounded-md">
                      {card.koTitle}
                    </span>
                    <Maximize2 className="w-3.5 h-3.5 text-slate-400" />
                  </div>
                  <p className="text-sm font-extrabold text-slate-900 whitespace-pre-line leading-snug">
                    {card.enText}
                  </p>
                  <p className="text-xs text-slate-500 font-medium">{card.koSub}</p>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
