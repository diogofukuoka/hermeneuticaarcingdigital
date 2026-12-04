import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X, Sparkles } from 'lucide-react';

interface HintPopupProps {
  hint: string;
  anchorEl: HTMLElement | null;
  onClose: () => void;
}

export function HintPopup({ hint, anchorEl, onClose }: HintPopupProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState({ top: 0, left: 0 });

  useEffect(() => {
    if (anchorEl && typeof window !== 'undefined') {
      const anchorRect = anchorEl.getBoundingClientRect();
      const width = Math.min(340, window.innerWidth - 24);
      const estimatedHeight = 230;
      const margin = 12;

      let left = anchorRect.left;
      if (left + width > window.innerWidth - margin) {
        left = Math.max(margin, window.innerWidth - width - margin);
      }
      if (left < margin) left = margin;

      let top = anchorRect.bottom + 8;
      if (top + estimatedHeight > window.innerHeight - margin) {
        top = Math.max(margin, anchorRect.top - estimatedHeight - 8);
      }

      setCoords({ top, left });
    }
  }, [anchorEl]);

  if (!anchorEl || (coords.top === 0 && coords.left === 0)) return null;

  return createPortal(
    <div
      ref={ref}
      className="fixed z-[130] w-[min(340px,calc(100vw-24px))] max-h-[60vh] bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden flex flex-col"
      style={{ top: coords.top, left: coords.left }}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="px-3.5 py-2.5 bg-indigo-50/80 border-b border-indigo-100 flex justify-between items-center shrink-0">
        <div className="flex items-center gap-2 text-indigo-800">
          <Sparkles className="w-3.5 h-3.5" />
          <span className="text-xs font-semibold">Dica de Arqueamento</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1 hover:bg-indigo-100 rounded-md text-indigo-600 transition-colors"
          title="Fechar dica"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
      <div className="p-4 text-xs sm:text-sm text-slate-700 leading-relaxed font-sans whitespace-pre-wrap overflow-y-auto custom-scrollbar">
        {hint || 'Nenhuma dica disponível para esta proposição.'}
      </div>
    </div>,
    document.body
  );
}
