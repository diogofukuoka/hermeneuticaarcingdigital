import React, { useState, useEffect, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { Proposition, findConnectives, ConnectiveMatch } from '../utils/parser';
import { ArcNodeData, MainPointDirection } from '../types';
import {
  Plus,
  Trash2,
  SplitSquareHorizontal,
  X,
  Scissors,
  Link2,
  ZoomIn,
  ZoomOut,
  Download,
  FileCode2,
  ArrowUp,
  ArrowDown,
  Equal,
  Pencil,
  Check,
  Search,
  ClipboardPaste,
  BookOpen,
  Undo2,
  Redo2,
  RotateCcw,
} from 'lucide-react';
import { relations, getRelationCategoryStyle } from '../utils/relations';
import {
  computeArcingStats,
  exportArcingToMarkdown,
  exportArcingToSvg,
  downloadTextFile,
} from '../utils/arcingExport';
import { HintPopup } from './HintPopup';

const groupedRelations = relations.reduce((acc, rel) => {
  if (!acc[rel.category]) acc[rel.category] = [];
  acc[rel.category].push(rel);
  return acc;
}, {} as Record<string, typeof relations[0][]>);

const CLASSIC_PASSAGES = [
  {
    ref: 'Filipenses 2:5-11',
    book: 'Filipenses',
    chapter: '2',
    startVerse: '5',
    endVerse: '11',
    theme: 'Hino Cristológico · Humilhação e Exaltação',
  },
  {
    ref: 'Romanos 8:1-4',
    book: 'Romanos',
    chapter: '8',
    startVerse: '1',
    endVerse: '4',
    theme: 'Base, Propósito e Vida no Espírito',
  },
  {
    ref: 'Efésios 2:8-10',
    book: 'Efésios',
    chapter: '2',
    startVerse: '8',
    endVerse: '10',
    theme: 'Negativo-Positivo · Graça e Boas Obras',
  },
  {
    ref: 'João 17:11-12',
    book: 'João',
    chapter: '17',
    startVerse: '11',
    endVerse: '12',
    theme: 'Oração Sacerdotal · Unidade e Guarda',
  },
];

function computeClampedPosition(
  anchorEl: HTMLElement | null,
  popupWidth: number,
  popupHeight: number,
  preferRight = false
): { top: number; left: number } {
  if (!anchorEl || typeof window === 'undefined') return { top: 0, left: 0 };
  const rect = anchorEl.getBoundingClientRect();
  const margin = 12;

  let left = preferRight ? rect.right + 12 : rect.left;
  if (left + popupWidth > window.innerWidth - margin) {
    left = preferRight
      ? Math.max(margin, rect.left - popupWidth - 12)
      : Math.max(margin, window.innerWidth - popupWidth - margin);
  }
  if (left < margin) left = margin;

  let top = preferRight ? rect.top - 16 : rect.bottom + 8;
  if (top + popupHeight > window.innerHeight - margin) {
    top = preferRight
      ? Math.max(margin, window.innerHeight - popupHeight - margin)
      : Math.max(margin, rect.top - popupHeight - 8);
  }
  if (top < margin) top = margin;

  return { top, left };
}

function ConnectivePopup({
  connectiveMatch,
  anchorEl,
  onRemove,
}: {
  connectiveMatch: any;
  anchorEl: HTMLElement | null;
  onRemove: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState({ top: 0, left: 0 });

  useEffect(() => {
    if (anchorEl) {
      setCoords(computeClampedPosition(anchorEl, 288, 280, false));
    }
  }, [anchorEl]);

  if (!anchorEl || (coords.top === 0 && coords.left === 0)) return null;

  const safeRels = (Array.isArray(connectiveMatch?.relations) ? connectiveMatch.relations : []).filter(Boolean);

  return createPortal(
    <div
      ref={ref}
      className="fixed z-[130] w-72 bg-white border border-slate-200 rounded-xl shadow-xl p-4 text-left font-normal cursor-default flex flex-col gap-3"
      style={{ top: coords.top, left: coords.left }}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-semibold text-slate-500">
          Conectivo: <strong className="text-indigo-700 font-mono">{connectiveMatch?.word}</strong>
        </span>
      </div>
      <div className="flex flex-col gap-3 max-h-60 overflow-y-auto pr-1 custom-scrollbar">
        {safeRels.length === 0 ? (
          <p className="text-xs text-slate-500">Conectivo destacado manualmente.</p>
        ) : (
          safeRels.map((apiRel: any, relIdx: number) => {
            const r = relations.find((fullRel) => fullRel.id === apiRel.id) || apiRel;
            const catStyle = getRelationCategoryStyle(r.id);
            return (
              <div
                key={r.id || relIdx}
                className="flex flex-col gap-1 border-b border-slate-100 pb-2.5 last:border-0 last:pb-0"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-800 text-xs">{r.name || r.id || 'Relação'}</span>
                  <span
                    className={`font-mono text-[10px] px-1.5 py-0.5 rounded font-bold border ${catStyle.badgeBg} ${catStyle.badgeText} ${catStyle.badgeBorder}`}
                  >
                    {r.id}
                  </span>
                </div>
                {r.description && <div className="text-xs text-slate-500 leading-relaxed">{r.description}</div>}
                {Array.isArray(r.connectives) && r.connectives.length > 0 && (
                  <div className="text-[11px] text-slate-400 leading-relaxed">
                    <span className="font-medium text-slate-500">Conectivos:</span> {r.connectives.join(', ')}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
      <div className="pt-2 border-t border-slate-100 flex justify-end">
        <button
          onClick={onRemove}
          className="text-xs font-medium text-red-600 hover:text-red-700 flex items-center gap-1.5 px-2 py-1 rounded-md hover:bg-red-50 transition-colors"
        >
          <Trash2 className="w-3.5 h-3.5" /> Remover realce
        </button>
      </div>
    </div>,
    document.body
  );
}

function RelationPicker({
  anchorEl,
  currentRelation,
  currentMainPoint,
  onSelect,
  onMainPointChange,
  onClose,
  onRemove,
}: {
  anchorEl: HTMLElement | null;
  currentRelation?: string;
  currentMainPoint?: MainPointDirection;
  onSelect: (id: string) => void;
  onMainPointChange: (dir: MainPointDirection) => void;
  onClose: () => void;
  onRemove?: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [search, setSearch] = useState('');
  const [coords, setCoords] = useState({ top: 0, left: 0 });

  useEffect(() => {
    if (anchorEl) {
      setCoords(computeClampedPosition(anchorEl, 336, 460, true));
    }
  }, [anchorEl]);

  if (!anchorEl || (coords.top === 0 && coords.left === 0)) return null;

  const q = search.trim().toLowerCase();

  return createPortal(
    <div
      ref={ref}
      className="fixed z-[140] w-[336px] max-h-[min(480px,calc(100vh-24px))] bg-white rounded-xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden"
      style={{ top: coords.top, left: coords.left }}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex justify-between items-center shrink-0">
        <span className="text-xs font-semibold text-slate-700">Relação lógica e Ponto Principal</span>
        <button
          onClick={onClose}
          className="p-1 hover:bg-slate-200 rounded-md text-slate-500 transition-colors"
          title="Fechar"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Main Point Selector */}
      <div className="px-3 py-2.5 border-b border-slate-100 bg-slate-50/50 shrink-0 space-y-1.5">
        <div className="text-[11px] font-medium text-slate-500">Ponto Principal (Main Point) deste arco:</div>
        <div className="grid grid-cols-3 gap-1 p-0.5 bg-slate-200/70 rounded-lg">
          <button
            type="button"
            onClick={() => onMainPointChange('top')}
            className={`flex items-center justify-center gap-1 py-1.5 px-2 text-[11px] font-semibold rounded-md transition-colors ${
              currentMainPoint === 'top'
                ? 'bg-white text-indigo-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
            title="A proposição ou bloco superior sustenta a ideia principal"
          >
            <ArrowUp className="w-3 h-3" /> Superior
          </button>
          <button
            type="button"
            onClick={() => onMainPointChange('equal')}
            className={`flex items-center justify-center gap-1 py-1.5 px-2 text-[11px] font-semibold rounded-md transition-colors ${
              currentMainPoint === 'equal'
                ? 'bg-white text-sky-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
            title="Proposições coordenadas com mesmo peso"
          >
            <Equal className="w-3 h-3" /> Igual
          </button>
          <button
            type="button"
            onClick={() => onMainPointChange('bottom')}
            className={`flex items-center justify-center gap-1 py-1.5 px-2 text-[11px] font-semibold rounded-md transition-colors ${
              currentMainPoint === 'bottom'
                ? 'bg-white text-indigo-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
            title="A proposição ou bloco inferior sustenta a ideia principal"
          >
            <ArrowDown className="w-3 h-3" /> Inferior
          </button>
        </div>
      </div>

      {/* Quick search */}
      <div className="px-3 py-2 border-b border-slate-100 bg-white shrink-0">
        <div className="relative">
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filtrar (ex: porque, Inf, Propósito)..."
            className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/40 focus:bg-white"
            autoFocus
          />
        </div>
      </div>

      {/* Relations List */}
      <div className="overflow-y-auto p-2 flex-1 custom-scrollbar">
        {Object.entries(groupedRelations).map(([category, rels]) => {
          const filtered = q
            ? rels.filter(
                (r) =>
                  r.name.toLowerCase().includes(q) ||
                  r.id.toLowerCase().includes(q) ||
                  r.testConjunction.toLowerCase().includes(q) ||
                  r.connectives.some((c) => c.toLowerCase().includes(q))
              )
            : rels;
          if (filtered.length === 0) return null;
          const style = getRelationCategoryStyle(filtered[0].id);

          return (
            <div key={category} className="mb-3 last:mb-1">
              <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 mb-1 px-2">
                <span>{category}</span>
                <span className="w-2.5 h-0.5 rounded-full" style={{ backgroundColor: style.stroke }} />
              </div>
              <div className="flex flex-col gap-0.5">
                {filtered.map((rel) => {
                  const isActive = currentRelation === rel.id;
                  return (
                    <button
                      key={rel.id}
                      onClick={() => onSelect(rel.id)}
                      className={`text-left px-2 py-2 rounded-lg group flex items-start gap-2.5 transition-colors ${
                        isActive ? 'bg-indigo-50 ring-1 ring-indigo-200' : 'hover:bg-slate-50'
                      }`}
                    >
                      <span
                        className="font-mono font-bold text-[11px] w-11 shrink-0 mt-0.5"
                        style={{ color: style.stroke }}
                      >
                        {rel.id}
                      </span>
                      <div className="flex flex-col min-w-0">
                        <span className="text-xs font-semibold text-slate-800 group-hover:text-indigo-800">
                          {rel.name}
                        </span>
                        <span className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                          Teste: <em className="text-slate-700">{rel.testConjunction}</em>
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {onRemove && (
        <div className="p-2 border-t border-slate-100 bg-slate-50/70 shrink-0">
          <button
            onClick={() => {
              onRemove();
              onClose();
            }}
            className="w-full text-left px-2.5 py-1.5 hover:bg-red-50 rounded-md flex items-center gap-2 transition-colors text-red-600"
          >
            <SplitSquareHorizontal className="w-3.5 h-3.5 shrink-0" />
            <span className="text-xs font-medium">Desagrupar este arco</span>
          </button>
        </div>
      )}
    </div>,
    document.body
  );
}

interface ArcingBoardProps {
  propositions: Proposition[];
  setPropositions: React.Dispatch<React.SetStateAction<Proposition[]>>;
  nodes: ArcNodeData[];
  setNodes: React.Dispatch<React.SetStateAction<ArcNodeData[]>>;
  title?: string;
  aiAnalysisText?: string | null;
  onSelectPresetPassage?: (preset: {
    book: string;
    chapter: string;
    startVerse: string;
    endVerse: string;
  }) => void;
  onOpenCustomText?: () => void;
}

const getNodeDepth = (node: ArcNodeData): number => {
  if (node.type === 'leaf') return 0;
  if (!node.children || node.children.length === 0) return 1;
  return Math.max(...node.children.map(getNodeDepth)) + 1;
};

const ArcNodeComponent: React.FC<{
  node: ArcNodeData;
  onUngroup: (id: string) => void;
  onRelationChange: (id: string, rel: string) => void;
  onMainPointChange: (id: string, dir: MainPointDirection) => void;
  activePopup: string | null;
  setActivePopup: (id: string | null) => void;
  leafWidth: number;
  propositions: Proposition[];
  selectedBoundary: number | null;
  onBoundaryClick: (index: number) => void;
  onSplit?: (id: string, offset: number) => void;
  onMerge?: (id: string) => void;
  onEditProposition?: (id: string, newText: string) => void;
  mergeTarget?: string | null;
  touchMode?: 'split' | 'merge' | null;
  setTouchMode?: (val: 'split' | 'merge' | null) => void;
  onRemoveConnective?: (propId: string, match: any) => void;
  mainPointIds: Set<string>;
  showConnectives: boolean;
}> = ({
  node,
  onUngroup,
  onRelationChange,
  onMainPointChange,
  activePopup,
  setActivePopup,
  leafWidth,
  propositions,
  selectedBoundary,
  onBoundaryClick,
  onSplit,
  onMerge,
  onEditProposition,
  mergeTarget,
  touchMode,
  setTouchMode,
  onRemoveConnective,
  mainPointIds,
  showConnectives,
}) => {
  const anchorRef = useRef<HTMLDivElement>(null);
  const textContainerRef = useRef<HTMLDivElement>(null);
  const [connAnchor, setConnAnchor] = useState<HTMLElement | null>(null);
  const [activeConnMatch, setActiveConnMatch] = useState<ConnectiveMatch | null>(null);
  const [isEditingProp, setIsEditingProp] = useState(false);
  const [editDraft, setEditDraft] = useState('');

  const getCaretOffset = (e: React.MouseEvent, container: HTMLElement): number | null => {
    try {
      let range;
      if (document.caretRangeFromPoint) {
        range = document.caretRangeFromPoint(e.clientX, e.clientY);
      } else if ((document as any).caretPositionFromPoint) {
        const pos = (document as any).caretPositionFromPoint(e.clientX, e.clientY);
        if (pos) {
          range = document.createRange();
          range.setStart(pos.offsetNode, pos.offset);
        }
      }
      if (!range) return null;
      if (!container.contains(range.startContainer)) return null;

      const preCaretRange = range.cloneRange();
      preCaretRange.selectNodeContents(container);
      preCaretRange.setEnd(range.startContainer, range.startOffset);
      return preCaretRange.toString().length;
    } catch (err) {
      console.error('getCaretOffset error', err);
      return null;
    }
  };

  const isPopupActiveInSubtree = (n: ArcNodeData): boolean => {
    if (activePopup === n.id || activePopup === `conn-${n.proposition?.id}` || activePopup === `hint-${n.proposition?.id}`) {
      return true;
    }
    if (n.children) {
      return n.children.some((child) => isPopupActiveInSubtree(child));
    }
    return false;
  };
  const hasActivePopup = isPopupActiveInSubtree(node);

  if (node.type === 'leaf') {
    const prop = node.proposition;
    if (!prop) return null;
    const propIndex = propositions.findIndex((p) => p.id === prop.id);
    const isLast = propIndex === propositions.length - 1;
    const isMainPoint = mainPointIds.has(prop.id);
    const propText = typeof prop.text === 'string' ? prop.text : '';

    const commitEdit = () => {
      const trimmed = editDraft.trim();
      if (trimmed && trimmed !== propText && onEditProposition) {
        onEditProposition(prop.id, trimmed);
      }
      setIsEditingProp(false);
    };

    return (
      <div className={`flex items-stretch -mb-px ${hasActivePopup ? 'relative z-50' : ''}`}>
        <div
          ref={anchorRef}
          onMouseDown={(e) => {
            if (isEditingProp) return;
            const isSplit = e.ctrlKey || e.metaKey || touchMode === 'split';
            const isMerge = e.shiftKey || touchMode === 'merge';
            if (isSplit || isMerge) {
              e.preventDefault();
            }
          }}
          onClick={(e) => {
            if (isEditingProp) return;
            const isSplit = e.ctrlKey || e.metaKey || touchMode === 'split';
            const isMerge = e.shiftKey || touchMode === 'merge';
            e.stopPropagation();

            if (isMerge && onMerge) {
              onMerge(prop.id);
              return;
            }
            if (isSplit && onSplit && textContainerRef.current) {
              const offset = getCaretOffset(e, textContainerRef.current);
              if (offset !== null && offset > 0 && offset < propText.length) {
                onSplit(prop.id, offset);
              }
              return;
            }

            if (!isSplit && !isMerge) {
              setActivePopup(activePopup === `hint-${prop.id}` ? null : `hint-${prop.id}`);
            }
          }}
          className={`group/leaf relative border p-3 flex items-start shrink-0 transition-colors duration-150 cursor-pointer ${
            mergeTarget === prop.id
              ? 'border-indigo-500 bg-indigo-50 ring-2 ring-indigo-500/20'
              : isMainPoint
              ? 'border-indigo-300 bg-indigo-50/55 hover:bg-indigo-50/80'
              : 'border-slate-200 bg-white hover:bg-slate-50/90'
          } ${
            activePopup === 'conn-' + prop.id || activePopup === 'hint-' + prop.id
              ? 'z-50 ring-2 ring-indigo-500/25'
              : 'z-10'
          }`}
          style={{ width: leafWidth }}
        >
          {activePopup === `hint-${prop.id}` && !isEditingProp && (
            <HintPopup
              hint={
                prop.hint ||
                (prop.connectiveMatch?.word
                  ? `Dica: A palavra '${prop.connectiveMatch.word}' geralmente introduz a relação de ${
                      prop.connectiveMatch.relations?.[0]?.name || 'conexão lógica'
                    }.`
                  : '')
              }
              anchorEl={anchorRef.current}
              onClose={() => setActivePopup(null)}
            />
          )}

          <div className="flex flex-col items-start mr-3 mt-0.5 shrink-0 select-none">
            <span
              className={`text-xs font-mono font-bold tabular-nums ${
                isMainPoint ? 'text-indigo-700' : 'text-amber-600'
              }`}
            >
              {prop.id}
            </span>
          </div>

          <div
            ref={textContainerRef}
            data-prop-id={prop.id}
            className={`font-serif text-[15px] leading-relaxed flex-1 min-w-0 prop-text-container select-text ${
              isMainPoint ? 'text-slate-950 font-medium' : 'text-slate-800'
            }`}
          >
            {isEditingProp ? (
              <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                <input
                  type="text"
                  value={editDraft}
                  onChange={(e) => setEditDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') commitEdit();
                    if (e.key === 'Escape') setIsEditingProp(false);
                  }}
                  className="flex-1 px-2 py-1 text-sm font-serif bg-white border border-indigo-400 rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-500/30 text-slate-900"
                  autoFocus
                />
                <button
                  type="button"
                  onClick={commitEdit}
                  className="p-1 text-emerald-600 hover:bg-emerald-50 rounded"
                  title="Salvar edição (Enter)"
                >
                  <Check className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setIsEditingProp(false)}
                  className="p-1 text-slate-400 hover:bg-slate-100 rounded"
                  title="Cancelar (Esc)"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              (() => {
                if (!showConnectives) return <span>{propText}</span>;
                const rawMatches =
                  Array.isArray(prop.connectiveMatches) && prop.connectiveMatches.length > 0
                    ? prop.connectiveMatches
                    : prop.connectiveMatch
                    ? [prop.connectiveMatch]
                    : [];
                const matches = rawMatches.filter(
                  (m): m is ConnectiveMatch => Boolean(m && typeof m.word === 'string' && m.word.trim().length > 0)
                );
                if (matches.length === 0) return <span>{propText}</span>;

                let lastIdx = 0;
                const nodesOut: React.ReactNode[] = [];
                const lowerPropText = propText.toLowerCase();

                matches.forEach((match, i) => {
                  const wordStr = match.word;
                  const idx =
                    typeof match.index === 'number' && match.index >= 0
                      ? match.index
                      : lowerPropText.indexOf(wordStr.toLowerCase(), lastIdx);
                  if (idx === -1 || idx < lastIdx || idx >= propText.length) return;

                  const before = propText.substring(lastIdx, idx);
                  const exactWord = propText.substring(idx, idx + wordStr.length);

                  if (before) nodesOut.push(<span key={`text-${i}`}>{before}</span>);
                  nodesOut.push(
                    <span
                      key={`match-${i}`}
                      className="font-sans font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200/80 rounded px-1 py-0.2 cursor-pointer relative transition-colors hover:bg-indigo-100"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (activePopup === `conn-${prop.id}` && activeConnMatch === match) {
                          setActivePopup(null);
                        } else {
                          setActivePopup(`conn-${prop.id}`);
                          setConnAnchor(e.currentTarget);
                          setActiveConnMatch(match);
                        }
                      }}
                    >
                      {exactWord}
                    </span>
                  );
                  lastIdx = idx + wordStr.length;
                });

                if (lastIdx < propText.length) {
                  nodesOut.push(<span key="text-last">{propText.substring(lastIdx)}</span>);
                }

                return (
                  <span>
                    {nodesOut}
                    {activePopup === `conn-${prop.id}` && activeConnMatch && (
                      <ConnectivePopup
                        connectiveMatch={activeConnMatch}
                        anchorEl={connAnchor}
                        onRemove={() => {
                          onRemoveConnective?.(prop.id, activeConnMatch);
                          setActiveConnMatch(null);
                        }}
                      />
                    )}
                  </span>
                );
              })()
            )}
          </div>

          {/* Subtle inline edit affordance on hover */}
          {!isEditingProp && onEditProposition && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setEditDraft(propText);
                setIsEditingProp(true);
                setActivePopup(null);
              }}
              className="opacity-0 group-hover/leaf:opacity-100 focus:opacity-100 ml-2 p-1 text-slate-400 hover:text-indigo-600 hover:bg-slate-100 rounded transition-opacity shrink-0"
              title="Editar texto da proposição"
            >
              <Pencil className="w-3 h-3" />
            </button>
          )}

          {/* Top Boundary Circle */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onBoundaryClick(propIndex);
            }}
            className={`absolute -top-[7px] w-[14px] h-[14px] rounded-full border-[2.5px] bg-white z-30 transition-transform duration-150 cursor-pointer hover:scale-125 ${
              selectedBoundary === propIndex
                ? 'border-indigo-600 bg-indigo-600 scale-125 shadow-md ring-4 ring-indigo-500/25'
                : 'border-slate-700 hover:border-indigo-600'
            }`}
            style={{ right: -7 }}
            title={
              selectedBoundary === null
                ? 'Clique para iniciar um arco a partir daqui'
                : selectedBoundary === propIndex
                ? 'Cancelar seleção'
                : 'Clique para fechar o arco até aqui'
            }
          />

          {/* Bottom Boundary Circle (only for last proposition) */}
          {isLast && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onBoundaryClick(propIndex + 1);
              }}
              className={`absolute -bottom-[7px] w-[14px] h-[14px] rounded-full border-[2.5px] bg-white z-30 transition-transform duration-150 cursor-pointer hover:scale-125 ${
                selectedBoundary === propIndex + 1
                  ? 'border-indigo-600 bg-indigo-600 scale-125 shadow-md ring-4 ring-indigo-500/25'
                  : 'border-slate-700 hover:border-indigo-600'
              }`}
              style={{ right: -7 }}
              title={
                selectedBoundary === null
                  ? 'Clique para iniciar um arco a partir daqui'
                  : selectedBoundary === propIndex + 1
                  ? 'Cancelar seleção'
                  : 'Clique para fechar o arco até aqui'
              }
            />
          )}
        </div>
      </div>
    );
  }

  const childDepth =
    node.children && node.children.length > 0 ? Math.max(...node.children.map(getNodeDepth)) : 0;
  const extraWidth = childDepth * 44;
  const catStyle = getRelationCategoryStyle(node.relation);

  // Group node
  return (
    <div
      className={`flex items-stretch -mb-px relative group/arc hover:z-[60] ${hasActivePopup ? 'z-50' : ''}`}
    >
      <div className="flex items-stretch relative shrink-0">
        <div className="flex flex-col items-stretch justify-center relative w-full gap-1">
          {node.children?.map((child) => (
            <ArcNodeComponent
              key={child.id}
              node={child}
              onUngroup={onUngroup}
              onRelationChange={onRelationChange}
              onMainPointChange={onMainPointChange}
              activePopup={activePopup}
              setActivePopup={setActivePopup}
              leafWidth={leafWidth}
              propositions={propositions}
              selectedBoundary={selectedBoundary}
              onBoundaryClick={onBoundaryClick}
              onSplit={onSplit}
              onMerge={onMerge}
              onEditProposition={onEditProposition}
              mergeTarget={mergeTarget}
              touchMode={touchMode}
              setTouchMode={setTouchMode}
              onRemoveConnective={onRemoveConnective}
              mainPointIds={mainPointIds}
              showConnectives={showConnectives}
            />
          ))}
        </div>

        {/* The Arc Graphic */}
        <div className="relative flex flex-col justify-center items-center w-[44px] shrink-0 group/arc-graphic">
          <div
            className="absolute inset-y-0 flex items-center pointer-events-none"
            style={{ left: -extraWidth, width: extraWidth + 44 }}
          >
            <svg className="w-full h-full overflow-visible" preserveAspectRatio="none" viewBox="0 0 100 100">
              <path
                d="M 0 0 C 133.3 0, 133.3 100, 0 100"
                fill="none"
                stroke={catStyle.stroke}
                strokeWidth={node.relation ? '2' : '1.5'}
                strokeDasharray={node.relation ? undefined : '4 3'}
                vectorEffect="non-scaling-stroke"
              />
            </svg>
          </div>

          {/* Relation Circle + Main Point indicator */}
          <div
            ref={anchorRef}
            className="relative z-10 hover:z-[60] flex flex-col items-center justify-center gap-1 translate-x-1/2"
          >
            {node.relation ? (
              (() => {
                const relData = relations.find((r) => r.id === node.relation);
                return (
                  <div className="relative group/rel-btn flex flex-col items-center">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setActivePopup(activePopup === node.id ? null : node.id);
                      }}
                      className={`border-2 font-mono text-[10px] font-bold min-w-[36px] h-8 px-1.5 rounded-full flex items-center justify-center gap-0.5 shadow-sm transition-transform hover:scale-105 whitespace-nowrap ${catStyle.badgeBg} ${catStyle.badgeText} ${catStyle.badgeBorder}`}
                      title={`${relData?.name || node.relation}${
                        node.mainPoint === 'top'
                          ? ' · Ponto Principal: Superior'
                          : node.mainPoint === 'bottom'
                          ? ' · Ponto Principal: Inferior'
                          : ''
                      } (clique para alterar)`}
                    >
                      <span>{node.relation}</span>
                      {node.mainPoint === 'top' && <ArrowUp className="w-2.5 h-2.5 shrink-0" />}
                      {node.mainPoint === 'bottom' && <ArrowDown className="w-2.5 h-2.5 shrink-0" />}
                    </button>
                    {relData && activePopup !== node.id && (
                      <div className="absolute z-50 top-1/2 left-full ml-2.5 -translate-y-1/2 w-56 bg-slate-900 text-white p-3 rounded-lg shadow-xl text-xs opacity-0 invisible group-hover/rel-btn:opacity-100 group-hover/rel-btn:visible transition-opacity pointer-events-none text-left font-sans">
                        <div className="font-semibold text-[11px] text-amber-300 mb-0.5">{relData.name}</div>
                        <div className="text-[10px] text-slate-400 mb-1.5">
                          Teste: <strong className="text-slate-200">{relData.testConjunction}</strong>
                        </div>
                        <div className="text-slate-200 leading-relaxed text-[11px]">{relData.description}</div>
                      </div>
                    )}
                  </div>
                );
              })()
            ) : (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setActivePopup(activePopup === node.id ? null : node.id);
                }}
                className="bg-white border-2 border-slate-300 text-slate-500 w-8 h-8 rounded-full flex items-center justify-center shadow-sm hover:border-indigo-500 hover:text-indigo-600 border-dashed transition-colors"
                title="Definir relação lógica e Ponto Principal"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            )}

            {activePopup === node.id && (
              <RelationPicker
                anchorEl={anchorRef.current}
                currentRelation={node.relation}
                currentMainPoint={node.mainPoint}
                onSelect={(relId) => {
                  onRelationChange(node.id, relId);
                  setActivePopup(null);
                }}
                onMainPointChange={(dir) => {
                  onMainPointChange(node.id, dir);
                }}
                onClose={() => setActivePopup(null)}
                onRemove={() => {
                  onUngroup(node.id);
                  setActivePopup(null);
                }}
              />
            )}
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onUngroup(node.id);
            }}
            className="absolute -bottom-2 opacity-0 group-hover/arc-graphic:opacity-100 transition-opacity text-slate-400 hover:text-red-500 bg-white border border-slate-200 rounded p-1 shadow-sm z-20"
            title="Desagrupar arco"
          >
            <SplitSquareHorizontal className="w-3 h-3" />
          </button>
        </div>
      </div>
    </div>
  );
};

const getLeafCount = (list: ArcNodeData[]): number => {
  let count = 0;
  for (const n of list) {
    if (n.type === 'leaf') count++;
    else if (n.children) count += getLeafCount(n.children);
  }
  return count;
};

export function ArcingBoard({
  propositions,
  setPropositions,
  nodes,
  setNodes,
  title = 'Análise Arcing',
  aiAnalysisText,
  onSelectPresetPassage,
  onOpenCustomText,
}: ArcingBoardProps) {
  const [activePopup, setActivePopup] = useState<string | null>(null);
  const [leafWidth, setLeafWidth] = useState<number>(420);
  const [selectedBoundary, setSelectedBoundary] = useState<number | null>(null);
  const [mergeTarget, setMergeTarget] = useState<string | null>(null);
  const [isCtrlPressed, setIsCtrlPressed] = useState(false);
  const [zoom, setZoom] = useState<number>(1);
  const [showConnectives, setShowConnectives] = useState<boolean>(true);
  const [arcFeedback, setArcFeedback] = useState<string | null>(null);
  const [globalSelection, setGlobalSelection] = useState<{
    propId: string;
    start: number;
    text: string;
    top: number;
    left: number;
  } | null>(null);

  const stats = useMemo(() => computeArcingStats(nodes, propositions), [nodes, propositions]);

  const showBoardNotice = (msg: string) => {
    setArcFeedback(msg);
    setTimeout(() => {
      setArcFeedback((prev) => (prev === msg ? null : prev));
    }, 3200);
  };

  useEffect(() => {
    const handleSelectionChange = () => {
      setTimeout(() => {
        const sel = window.getSelection();
        if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
          setGlobalSelection(null);
          return;
        }

        const range = sel.getRangeAt(0);
        let node: Node | null = range.commonAncestorContainer;
        let container: Element | null = null;
        let propId: string | null = null;

        while (node) {
          if (node.nodeType === Node.ELEMENT_NODE) {
            const el = node as HTMLElement;
            if (el.classList && el.classList.contains('prop-text-container')) {
              container = el;
              propId = el.getAttribute('data-prop-id');
              break;
            }
          }
          node = node.parentNode;
        }

        if (container && propId) {
          const preCaretRange = range.cloneRange();
          preCaretRange.selectNodeContents(container);
          preCaretRange.setEnd(range.startContainer, range.startOffset);
          const start = preCaretRange.toString().length;
          const text = range.toString().trim();

          if (!text) {
            setGlobalSelection(null);
            return;
          }

          const rect = range.getBoundingClientRect();
          setGlobalSelection({
            propId,
            start,
            text,
            top: Math.min(window.innerHeight - 44, rect.bottom + 8),
            left: Math.max(60, Math.min(window.innerWidth - 60, rect.left + rect.width / 2)),
          });
        } else {
          setGlobalSelection(null);
        }
      }, 10);
    };

    document.addEventListener('selectionchange', handleSelectionChange);
    return () => document.removeEventListener('selectionchange', handleSelectionChange);
  }, []);

  const [touchMode, setTouchMode] = useState<'split' | 'merge' | null>(null);
  const [history, setHistory] = useState<{ propositions: Proposition[]; nodes: ArcNodeData[] }[]>([]);
  const [historyIndex, setHistoryIndex] = useState(-1);
  const lastModifiedProps = useRef<Proposition[] | null>(null);
  const lastModifiedNodes = useRef<ArcNodeData[] | null>(null);

  useEffect(() => {
    if (propositions !== lastModifiedProps.current && propositions.length > 0) {
      const initialNodes =
        nodes.length > 0 && getLeafCount(nodes) === propositions.length
          ? nodes
          : propositions.map((p) => ({ id: p.id, type: 'leaf', proposition: p } as ArcNodeData));

      setHistory([{ propositions, nodes: initialNodes }]);
      setHistoryIndex(0);
      lastModifiedProps.current = propositions;
      lastModifiedNodes.current = initialNodes;

      if (nodes !== initialNodes) {
        setNodes(initialNodes);
      }
    }
  }, [propositions]);

  const updateState = (newProps: Proposition[], newNodes: ArcNodeData[]) => {
    lastModifiedProps.current = newProps;
    lastModifiedNodes.current = newNodes;
    setPropositions(newProps);
    setNodes(newNodes);
    setHistory((prev) => {
      const newHistory = prev.slice(0, historyIndex + 1);
      return [...newHistory, { propositions: newProps, nodes: newNodes }];
    });
    setHistoryIndex((prev) => prev + 1);
  };

  const handleUndo = () => {
    if (historyIndex > 0) {
      const newIndex = historyIndex - 1;
      setHistoryIndex(newIndex);
      const state = history[newIndex];
      lastModifiedProps.current = state.propositions;
      lastModifiedNodes.current = state.nodes;
      setPropositions(state.propositions);
      setNodes(state.nodes);
    }
  };

  const handleRedo = () => {
    if (historyIndex < history.length - 1) {
      const newIndex = historyIndex + 1;
      setHistoryIndex(newIndex);
      const state = history[newIndex];
      lastModifiedProps.current = state.propositions;
      lastModifiedNodes.current = state.nodes;
      setPropositions(state.propositions);
      setNodes(state.nodes);
    }
  };

  const rebindTree = (nodesList: ArcNodeData[], newProps: Proposition[]): ArcNodeData[] => {
    return nodesList.map((n) => {
      if (n.type === 'leaf') {
        const updatedProp = newProps.find((p) => p.id === n.proposition?.id);
        return { ...n, proposition: updatedProp || n.proposition };
      }
      if (n.children) {
        return { ...n, children: rebindTree(n.children, newProps) };
      }
      return n;
    });
  };

  const handleAddConnective = (propId: string, start: number, word: string) => {
    const newProps = [...propositions];
    const idx = newProps.findIndex((p) => p.id === propId);
    if (idx === -1) return;

    const p = { ...newProps[idx] };
    const rawMatches = Array.isArray(p.connectiveMatches)
      ? p.connectiveMatches
      : p.connectiveMatch
      ? [p.connectiveMatch]
      : [];
    const matches = rawMatches.filter(
      (m): m is ConnectiveMatch => Boolean(m && typeof m.word === 'string' && m.word.length > 0)
    );

    const hasOverlap = matches.some((m) => {
      const mIdx =
        typeof m.index === 'number' ? m.index : (p.text || '').toLowerCase().indexOf(m.word.toLowerCase());
      if (mIdx < 0) return false;
      return (
        (start >= mIdx && start < mIdx + m.word.length) ||
        (start + word.length > mIdx && start + word.length <= mIdx + m.word.length) ||
        (start <= mIdx && start + word.length >= mIdx + m.word.length)
      );
    });

    if (!hasOverlap) {
      matches.push({
        word,
        index: start,
        relations: [
          {
            id: 'manual',
            name: 'Realce Manual',
            category: 'Outros',
            connectives: [],
            testConjunction: '',
            description: 'Conectivo realçado manualmente pelo usuário.',
          },
        ],
      });
      matches.sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
      p.connectiveMatches = matches;
      newProps[idx] = p;
      updateState(newProps, rebindTree(nodes, newProps));
    }
    setGlobalSelection(null);
    window.getSelection()?.removeAllRanges();
  };

  const handleRemoveConnective = (propId: string, matchToRemove: ConnectiveMatch) => {
    const newProps = [...propositions];
    const idx = newProps.findIndex((p) => p.id === propId);
    if (idx === -1) return;

    const p = { ...newProps[idx] };
    if (Array.isArray(p.connectiveMatches)) {
      p.connectiveMatches = p.connectiveMatches.filter(
        (m) => m !== matchToRemove && m?.index !== matchToRemove?.index
      );
    }
    if (
      p.connectiveMatch === matchToRemove ||
      (p.connectiveMatch?.word === matchToRemove?.word && p.connectiveMatch?.index === matchToRemove?.index)
    ) {
      p.connectiveMatch = undefined;
    }
    newProps[idx] = p;
    updateState(newProps, rebindTree(nodes, newProps));
  };

  const handleEditProposition = (propId: string, newText: string) => {
    const idx = propositions.findIndex((p) => p.id === propId);
    if (idx === -1) return;
    const { matches, hint } = findConnectives(newText);
    const updated: Proposition = {
      ...propositions[idx],
      text: newText,
      originalText: newText,
      connectiveMatch: matches.length > 0 ? matches[0] : undefined,
      connectiveMatches: matches,
      hint: hint || propositions[idx].hint,
    };
    const newProps = [...propositions];
    newProps[idx] = updated;
    updateState(newProps, rebindTree(nodes, newProps));
  };

  const replaceLeaf = (nodesList: ArcNodeData[], targetId: string, replacements: ArcNodeData[]): ArcNodeData[] => {
    return nodesList.flatMap((n) => {
      if (n.type === 'leaf' && n.proposition?.id === targetId) return replacements;
      if (n.children) {
        const newChildren = replaceLeaf(n.children, targetId, replacements);
        return newChildren.length > 0 ? [{ ...n, children: newChildren }] : [];
      }
      return [n];
    });
  };

  const removeLeaf = (nodesList: ArcNodeData[], targetId: string): ArcNodeData[] => {
    return nodesList.flatMap((n) => {
      if (n.type === 'leaf' && n.proposition?.id === targetId) return [];
      if (n.children) {
        const newChildren = removeLeaf(n.children, targetId);
        return newChildren.length > 0 ? [{ ...n, children: newChildren }] : [];
      }
      return [n];
    });
  };

  // Global keyboard shortcuts (Ctrl+Z, Ctrl+Shift+Z / Ctrl+Y, Esc, Ctrl hold)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Control') setIsCtrlPressed(true);

      const target = e.target as HTMLElement | null;
      const isInput =
        target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);

      if (e.key === 'Escape') {
        setSelectedBoundary(null);
        setMergeTarget(null);
        setTouchMode(null);
        setActivePopup(null);
        return;
      }

      if (isInput) return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      }
    };
    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Control') setIsCtrlPressed(false);
    };
    const handleBlur = () => setIsCtrlPressed(false);

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
    };
  }, [historyIndex, history]);

  const handleSplitProposition = (propId: string, splitIndex: number) => {
    const prev = propositions;
    const idx = prev.findIndex((p) => p.id === propId);
    if (idx === -1) return;
    const p = prev[idx];

    let bestSplitIndex = splitIndex;
    if (p.text[splitIndex] !== ' ' && splitIndex > 0 && splitIndex < p.text.length) {
      const prevSpace = p.text.lastIndexOf(' ', splitIndex);
      const nextSpace = p.text.indexOf(' ', splitIndex);

      if (prevSpace !== -1 && nextSpace !== -1) {
        bestSplitIndex = splitIndex - prevSpace <= nextSpace - splitIndex ? prevSpace : nextSpace;
      } else if (prevSpace !== -1) {
        bestSplitIndex = prevSpace;
      } else if (nextSpace !== -1) {
        bestSplitIndex = nextSpace;
      }
    }

    const t1 = p.text.substring(0, bestSplitIndex).trim();
    const t2 = p.text.substring(bestSplitIndex).trim();
    if (!t1 || !t2) return;

    const match = p.id.match(/^(\d+)([a-z]*)$/);
    const baseNum = match ? match[1] : p.id;

    const { matches: c1, hint: h1 } = findConnectives(t1);
    const { matches: c2, hint: h2 } = findConnectives(t2);
    const newP1 = {
      ...p,
      id: p.id + '_a',
      text: t1,
      originalText: t1,
      connectiveMatch: c1.length > 0 ? c1[0] : undefined,
      connectiveMatches: c1,
      hint: h1,
    };
    const newP2 = {
      ...p,
      id: p.id + '_b',
      text: t2,
      originalText: t2,
      connectiveMatch: c2.length > 0 ? c2[0] : undefined,
      connectiveMatches: c2,
      hint: h2,
    };

    const newArr = [...prev];
    newArr.splice(idx, 1, newP1, newP2);

    const idMapping = new Map<string, string>();
    let subCounter = 0;
    for (let i = 0; i < newArr.length; i++) {
      const m = newArr[i].id.match(/^(\d+)/);
      if (m && m[1] === baseNum) {
        const oldId = newArr[i].id;
        const newId = `${baseNum}${String.fromCharCode(97 + subCounter)}`;
        if (oldId !== newId) idMapping.set(oldId, newId);
        newArr[i] = { ...newArr[i], id: newId };
        subCounter++;
      }
    }

    const applyIdMapping = (nodesList: ArcNodeData[]): ArcNodeData[] => {
      return nodesList.map((n) => {
        const newNode = { ...n };
        if (newNode.type === 'leaf' && newNode.proposition) {
          const mappedId = idMapping.get(newNode.proposition.id) || newNode.proposition.id;
          newNode.id = mappedId;
          const updatedProp = newArr.find((pr) => pr.id === mappedId);
          if (updatedProp) {
            newNode.proposition = updatedProp;
          }
        }
        if (newNode.children) {
          newNode.children = applyIdMapping(newNode.children);
        }
        return newNode;
      });
    };

    const newP1Leaf = { id: newP1.id, type: 'leaf', proposition: newP1 } as ArcNodeData;
    const newP2Leaf = { id: newP2.id, type: 'leaf', proposition: newP2 } as ArcNodeData;
    let newNodes = replaceLeaf(nodes, p.id, [newP1Leaf, newP2Leaf]);
    newNodes = applyIdMapping(newNodes);

    updateState(newArr, newNodes);
  };

  const handleMergePropositions = (propId2: string) => {
    if (!mergeTarget) {
      setMergeTarget(propId2);
      showBoardNotice('Agora clique na proposição adjacente para unir.');
      return;
    }
    if (mergeTarget === propId2) {
      setMergeTarget(null);
      return;
    }

    const prev = propositions;
    const idx1 = prev.findIndex((p) => p.id === mergeTarget);
    const idx2 = prev.findIndex((p) => p.id === propId2);

    if (idx1 === -1 || idx2 === -1) {
      setMergeTarget(null);
      return;
    }

    const firstIdx = Math.min(idx1, idx2);
    const secondIdx = Math.max(idx1, idx2);

    if (secondIdx - firstIdx !== 1) {
      setMergeTarget(null);
      showBoardNotice('Só é possível unir proposições vizinhas (adjacentes).');
      return;
    }

    const p1 = prev[firstIdx];
    const p2 = prev[secondIdx];

    const match = p1.id.match(/^(\d+)([a-z]*)$/);
    const baseNum = match ? match[1] : p1.id;

    const newText = p1.text + ' ' + p2.text;
    const { matches, hint } = findConnectives(newText);
    const newP = {
      ...p1,
      text: newText,
      originalText: p1.originalText + ' ' + p2.originalText,
      connectiveMatch: matches.length > 0 ? matches[0] : undefined,
      connectiveMatches: matches,
      hint: hint,
    };

    const newArr = [...prev];
    newArr.splice(firstIdx, 2, newP);

    const idMapping = new Map<string, string>();
    let subCounter = 0;
    for (let i = 0; i < newArr.length; i++) {
      const m = newArr[i].id.match(/^(\d+)/);
      if (m && m[1] === baseNum) {
        const oldId = newArr[i].id;
        const newId = `${baseNum}${String.fromCharCode(97 + subCounter)}`;
        if (oldId !== newId) idMapping.set(oldId, newId);
        newArr[i] = { ...newArr[i], id: newId };
        subCounter++;
      }
    }

    const applyIdMapping = (nodesList: ArcNodeData[]): ArcNodeData[] => {
      return nodesList.map((n) => {
        const newNode = { ...n };
        if (newNode.type === 'leaf' && newNode.proposition) {
          const mappedId = idMapping.get(newNode.proposition.id) || newNode.proposition.id;
          newNode.id = mappedId;
          const updatedProp = newArr.find((pr) => pr.id === mappedId);
          if (updatedProp) {
            newNode.proposition = updatedProp;
          }
        }
        if (newNode.children) {
          newNode.children = applyIdMapping(newNode.children);
        }
        return newNode;
      });
    };

    let newNodes = replaceLeaf(nodes, p1.id, [{ id: newP.id, type: 'leaf', proposition: newP } as ArcNodeData]);
    newNodes = removeLeaf(newNodes, p2.id);
    newNodes = applyIdMapping(newNodes);

    updateState(newArr, newNodes);
    setMergeTarget(null);
  };

  useEffect(() => {
    if (propositions.length === 0) return;

    const timer = setTimeout(() => {
      let maxWidth = 320;
      propositions.forEach((p) => {
        const el = document.getElementById(`measure-${p.id}`);
        if (el) {
          maxWidth = Math.max(maxWidth, el.getBoundingClientRect().width);
        }
      });
      setLeafWidth(Math.min(720, Math.ceil(maxWidth) + 28));
    }, 50);
    return () => clearTimeout(timer);
  }, [propositions]);

  const handleBoundaryClick = (index: number) => {
    if (selectedBoundary === null) {
      setSelectedBoundary(index);
    } else {
      if (selectedBoundary === index) {
        setSelectedBoundary(null);
      } else {
        const startIdx = Math.min(selectedBoundary, index);
        const endIdx = Math.max(selectedBoundary, index);

        const attemptGroup = (
          nodesList: ArcNodeData[],
          startB: number,
          endB: number,
          currentOffset: number
        ): { success: boolean; nodes: ArcNodeData[]; createdId?: string } => {
          let currentPropIdx = currentOffset;
          let startIndexInNodes = -1;
          let endIndexInNodes = -1;

          for (let i = 0; i < nodesList.length; i++) {
            const node = nodesList[i];
            const leafCount = getLeafCount([node]);

            if (currentPropIdx === startB) {
              startIndexInNodes = i;
            }

            const isExactMatch = currentPropIdx === startB && currentPropIdx + leafCount === endB;
            const isInside = currentPropIdx <= startB && currentPropIdx + leafCount >= endB;

            if (isInside && !isExactMatch) {
              if (node.type === 'group' && node.children) {
                const result = attemptGroup(node.children, startB, endB, currentPropIdx);
                if (result.success) {
                  const newNodes = [...nodesList];
                  newNodes[i] = { ...node, children: result.nodes };
                  return { success: true, nodes: newNodes, createdId: result.createdId };
                }
              }
            }

            currentPropIdx += leafCount;

            if (currentPropIdx === endB) {
              endIndexInNodes = i;
            }
          }

          if (startIndexInNodes !== -1 && endIndexInNodes !== -1 && endIndexInNodes >= startIndexInNodes) {
            const newNodes = [...nodesList];
            const nodesToGroup = newNodes.slice(startIndexInNodes, endIndexInNodes + 1);
            const createdId = `group-${nodesToGroup[0].id}-${nodesToGroup[nodesToGroup.length - 1].id}-${Date.now()}`;
            const grouped: ArcNodeData = {
              id: createdId,
              type: 'group',
              children: nodesToGroup,
              relation: '',
            };
            newNodes.splice(startIndexInNodes, endIndexInNodes - startIndexInNodes + 1, grouped);
            return { success: true, nodes: newNodes, createdId };
          }

          return { success: false, nodes: nodesList };
        };

        const result = attemptGroup(nodes, startIdx, endIdx, 0);
        if (result.success) {
          updateState(propositions, result.nodes);
          if (result.createdId) {
            setTimeout(() => setActivePopup(result.createdId || null), 30);
          }
        } else {
          showBoardNotice('Intervalo inválido: os arcos não podem cruzar fronteiras de arcos já existentes.');
        }

        setSelectedBoundary(null);
      }
    }
  };

  const handleUngroup = (nodeId: string) => {
    const ungroupList = (list: ArcNodeData[]): ArcNodeData[] => {
      const result: ArcNodeData[] = [];
      for (const node of list) {
        if (node.id === nodeId && node.type === 'group' && node.children) {
          result.push(...node.children);
        } else if (node.type === 'group' && node.children) {
          result.push({
            ...node,
            children: ungroupList(node.children),
          });
        } else {
          result.push(node);
        }
      }
      return result;
    };
    const newNodes = ungroupList(nodes);
    updateState(propositions, newNodes);
  };

  const handleResetArcs = () => {
    if (propositions.length === 0) return;
    const flatNodes: ArcNodeData[] = propositions.map((p) => ({
      id: p.id,
      type: 'leaf',
      proposition: p,
    }));
    updateState(propositions, flatNodes);
    setActivePopup(null);
    setSelectedBoundary(null);
    showBoardNotice('Todos os arcos foram limpos. Use Ctrl+Z se quiser desfazer.');
  };

  const handleRelationChange = (nodeId: string, rel: string) => {
    const style = getRelationCategoryStyle(rel);
    const updateRel = (list: ArcNodeData[]): ArcNodeData[] => {
      return list.map((n) => {
        if (n.id === nodeId) {
          return {
            ...n,
            relation: rel,
            mainPoint: n.mainPoint || (style.isCoordinate ? 'equal' : undefined),
          };
        }
        if (n.type === 'group' && n.children) return { ...n, children: updateRel(n.children) };
        return n;
      });
    };
    const newNodes = updateRel(nodes);
    updateState(propositions, newNodes);
  };

  const handleMainPointChange = (nodeId: string, dir: MainPointDirection) => {
    const updateMp = (list: ArcNodeData[]): ArcNodeData[] => {
      return list.map((n) => {
        if (n.id === nodeId) return { ...n, mainPoint: dir };
        if (n.type === 'group' && n.children) return { ...n, children: updateMp(n.children) };
        return n;
      });
    };
    const newNodes = updateMp(nodes);
    updateState(propositions, newNodes);
  };

  const handleExportSvg = () => {
    if (propositions.length === 0) return;
    const svg = exportArcingToSvg(title, propositions, nodes);
    const safeName = (title || 'arcing').replace(/[^a-zA-Z0-9À-ÿ-_ ]/g, '').trim() || 'arcing';
    downloadTextFile(`${safeName}.svg`, svg, 'image/svg+xml;charset=utf-8');
    showBoardNotice('Diagrama vetorial (.svg) exportado!');
  };

  const handleExportMarkdown = () => {
    if (propositions.length === 0) return;
    const md = exportArcingToMarkdown(title, propositions, nodes, aiAnalysisText);
    const safeName = (title || 'arcing').replace(/[^a-zA-Z0-9À-ÿ-_ ]/g, '').trim() || 'arcing';
    downloadTextFile(`${safeName}.md`, md, 'text/markdown;charset=utf-8');
    showBoardNotice('Análise completa (.md) exportada!');
  };

  return (
    <div className="flex flex-col flex-1 relative overflow-hidden bg-slate-50">
      {globalSelection &&
        createPortal(
          <button
            type="button"
            className="fixed z-[135] bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold px-3 py-1.5 rounded-lg shadow-lg transform -translate-x-1/2 transition-colors flex items-center gap-1.5"
            style={{ top: globalSelection.top, left: globalSelection.left }}
            onMouseDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              handleAddConnective(globalSelection.propId, globalSelection.start, globalSelection.text);
            }}
            onTouchStart={(e) => {
              e.preventDefault();
              e.stopPropagation();
              handleAddConnective(globalSelection.propId, globalSelection.start, globalSelection.text);
            }}
          >
            <Check className="w-3.5 h-3.5" />
            Realçar conectivo
          </button>,
          document.body
        )}
      <style>{`
        .split-mode-active .prop-text-container,
        .split-mode-active .prop-text-container * {
          cursor: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='24'%3E%3Ctext x='0' y='20' font-size='22' font-weight='bold' fill='%234f46e5'%3E|%3C/text%3E%3C/svg%3E") 8 12, text !important;
        }
      `}</style>

      {/* Invisible measurer to determine optimal leaf width */}
      <div className="absolute top-0 left-0 invisible pointer-events-none opacity-0 z-[-1] overflow-hidden h-0 flex flex-col">
        {propositions.map((p) => (
          <div
            key={p.id}
            id={`measure-${p.id}`}
            className="inline-flex items-start p-3 text-[15px] font-serif w-max whitespace-nowrap"
          >
            <span className="text-xs font-mono font-bold mr-3 mt-0.5 shrink-0 select-none">{p.id}</span>
            <div className="font-serif text-[15px] leading-relaxed">
              <span>{p.text}</span>
            </div>
          </div>
        ))}
      </div>

      {/* Workspace Toolbar */}
      <div className="flex flex-wrap justify-between items-center gap-2 px-4 sm:px-5 py-2 bg-white border-b border-slate-200 shrink-0 z-10">
        {/* Left: Clean unboxed tabular stats & active action feedback */}
        <div className="flex items-center gap-2.5 text-xs text-slate-600 min-w-0">
          {propositions.length > 0 ? (
            <div className="flex items-center gap-2 tabular-nums flex-wrap">
              <span className="font-semibold text-slate-800">
                {stats.totalPropositions} {stats.totalPropositions === 1 ? 'bloco' : 'blocos'}
              </span>
              <span aria-hidden="true" className="text-slate-300">
                ·
              </span>
              <span>
                {stats.totalArcs} {stats.totalArcs === 1 ? 'arco' : 'arcos'}
              </span>
              {stats.totalPropositions > 1 && (
                <>
                  <span aria-hidden="true" className="text-slate-300">
                    ·
                  </span>
                  {stats.isMasterArcComplete ? (
                    <span className="font-semibold text-emerald-700">Arco Mestre completo</span>
                  ) : (
                    <span className="text-slate-500">{stats.topLevelBlocks} livres</span>
                  )}
                </>
              )}
              {stats.mainPointIds.size > 0 && (
                <>
                  <span aria-hidden="true" className="text-slate-300">
                    ·
                  </span>
                  <span className="font-medium text-indigo-700">
                    MP: {Array.from(stats.mainPointIds).join(', ')}
                  </span>
                </>
              )}
            </div>
          ) : (
            <span className="text-slate-500">Quadro interativo de proposições e arcos</span>
          )}
        </div>

        {/* Right: Editing, Zoom, Connectives, Export */}
        <div className="flex items-center gap-1.5 flex-wrap">
          {/* Split / Merge / Undo / Redo */}
          <div className="flex items-center gap-0.5 bg-slate-100/90 border border-slate-200/80 rounded-lg p-0.5">
            <button
              type="button"
              onClick={() => setTouchMode((prev) => (prev === 'split' ? null : 'split'))}
              className={`flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                touchMode === 'split'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-white/70'
              }`}
              title="Dividir proposição (ou segure Ctrl + Clique no texto)"
            >
              <Scissors className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">Dividir</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMergeTarget(null);
                setTouchMode((prev) => (prev === 'merge' ? null : 'merge'));
              }}
              className={`flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                touchMode === 'merge'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-white/70'
              }`}
              title="Unir duas proposições vizinhas (ou Shift + Clique)"
            >
              <Link2 className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">Unir</span>
            </button>
            <div className="w-px h-4 bg-slate-300/80 mx-0.5" />
            <button
              type="button"
              onClick={handleUndo}
              disabled={historyIndex <= 0}
              className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-white/70 rounded-md disabled:opacity-30 transition-colors"
              title="Desfazer (Ctrl+Z)"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={historyIndex >= history.length - 1}
              className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-white/70 rounded-md disabled:opacity-30 transition-colors"
              title="Refazer (Ctrl+Y)"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
            {stats.totalArcs > 0 && (
              <button
                type="button"
                onClick={handleResetArcs}
                className="p-1.5 text-slate-500 hover:text-red-600 hover:bg-white/70 rounded-md transition-colors"
                title="Desfazer todos os arcos (mantém proposições)"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {propositions.length > 0 && (
            <>
              {/* Connective visibility toggle */}
              <button
                type="button"
                onClick={() => setShowConnectives((prev) => !prev)}
                className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap ${
                  showConnectives
                    ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                    : 'bg-white text-slate-500 border-slate-200 hover:text-slate-800'
                }`}
                title="Alternar realce visual dos conectivos lógicos"
              >
                Conectivos
              </button>

              {/* Zoom controls */}
              <div className="hidden sm:flex items-center gap-0.5 bg-slate-100/90 border border-slate-200/80 rounded-lg p-0.5">
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(0.7, Number((z - 0.1).toFixed(2))))}
                  className="p-1 text-slate-600 hover:text-slate-900 hover:bg-white/70 rounded-md"
                  title="Diminuir zoom"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setZoom(1)}
                  className="px-1.5 text-[11px] font-mono tabular-nums text-slate-700 hover:text-indigo-700"
                  title="Redefinir zoom para 100%"
                >
                  {Math.round(zoom * 100)}%
                </button>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(1.3, Number((z + 0.1).toFixed(2))))}
                  className="p-1 text-slate-600 hover:text-slate-900 hover:bg-white/70 rounded-md"
                  title="Aumentar zoom"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Export buttons */}
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={handleExportSvg}
                  className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
                  title="Exportar diagrama de arcos em vetor SVG (ideal para slides e impressão)"
                >
                  <Download className="w-3.5 h-3.5 text-indigo-600" />
                  <span className="hidden md:inline">SVG</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportMarkdown}
                  className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
                  title="Exportar proposições, árvore de arcos e exegese IA em Markdown (.md)"
                >
                  <FileCode2 className="w-3.5 h-3.5 text-slate-600" />
                  <span className="hidden md:inline">.MD</span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Contextual Guidance Banner (only visible when an interactive mode is active) */}
      {(selectedBoundary !== null || touchMode !== null || arcFeedback) && (
        <div className="px-4 py-1.5 bg-indigo-50 border-b border-indigo-200/70 text-xs text-indigo-900 flex items-center justify-between gap-3 shrink-0">
          <span>
            {arcFeedback
              ? arcFeedback
              : selectedBoundary !== null
              ? 'Ponto inicial marcado. Agora clique em outro ponto circular na borda direita para fechar o arco.'
              : touchMode === 'split'
              ? 'Modo Dividir ativo: clique no ponto exato do texto onde deseja separar em duas proposições.'
              : mergeTarget
              ? 'Modo Unir ativo: clique na proposição imediatamente acima ou abaixo para mesclar.'
              : 'Modo Unir ativo: clique na primeira proposição que deseja mesclar.'}
          </span>
          <button
            type="button"
            onClick={() => {
              setSelectedBoundary(null);
              setMergeTarget(null);
              setTouchMode(null);
              setArcFeedback(null);
            }}
            className="text-[11px] font-semibold text-indigo-700 hover:text-indigo-950 whitespace-nowrap"
          >
            Cancelar (Esc)
          </button>
        </div>
      )}

      {/* Main Canvas Area */}
      <div className="flex-1 overflow-auto arcing-dot-grid custom-scrollbar">
        <div
          className={`p-6 sm:p-8 min-w-max pb-64 ${selectedBoundary !== null ? 'cursor-crosshair' : ''} ${
            isCtrlPressed || touchMode === 'split' ? 'split-mode-active' : ''
          }`}
          onClick={() => {
            setActivePopup(null);
            setTouchMode(null);
          }}
        >
          {nodes.length === 0 ? (
            <div className="max-w-2xl mx-auto mt-6 sm:mt-10 bg-white border border-slate-200/90 rounded-2xl p-6 sm:p-8 shadow-xs whitespace-normal">
              <div className="space-y-2 mb-6">
                <p className="text-xs font-semibold text-indigo-700">Método Arcing · Análise de Discurso Bíblico</p>
                <h2 className="font-serif text-2xl sm:text-[26px] font-semibold text-slate-900 leading-tight text-balance">
                  Rastreie a linha de pensamento do autor, proposição por proposição
                </h2>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Selecione um livro e capítulo acima, digite uma referência rápida ou escolha uma passagem clássica abaixo para iniciar a segmentação e os arcos.
                </p>
              </div>

              {onSelectPresetPassage && (
                <div className="mb-6">
                  <div className="flex items-center justify-between mb-2.5">
                    <span className="text-xs font-semibold text-slate-700">Passagens clássicas para começar</span>
                    {onOpenCustomText && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenCustomText();
                        }}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-700 hover:text-indigo-900 transition-colors"
                      >
                        <ClipboardPaste className="w-3.5 h-3.5" />
                        Colar texto livre
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {CLASSIC_PASSAGES.map((preset) => (
                      <button
                        key={preset.ref}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectPresetPassage(preset);
                        }}
                        className="text-left p-3.5 rounded-xl border border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/40 transition-colors group"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-serif font-semibold text-sm text-slate-900 group-hover:text-indigo-800">
                            {preset.ref}
                          </span>
                          <BookOpen className="w-3.5 h-3.5 text-slate-400 group-hover:text-indigo-600 shrink-0" />
                        </div>
                        <p className="text-xs text-slate-500 mt-1">{preset.theme}</p>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="pt-5 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs text-slate-600">
                <div>
                  <span className="font-mono font-bold text-indigo-700">01.</span>{' '}
                  <strong className="text-slate-800">Segmente</strong>
                  <p className="mt-1 text-slate-500 leading-relaxed">
                    Use <strong>Dividir</strong> (Ctrl+Clique) ou <strong>Unir</strong> (Shift+Clique) para refinar cada proposição.
                  </p>
                </div>
                <div>
                  <span className="font-mono font-bold text-indigo-700">02.</span>{' '}
                  <strong className="text-slate-800">Arqueie</strong>
                  <p className="mt-1 text-slate-500 leading-relaxed">
                    Clique em dois pontos circulares na borda direita para agrupar blocos vizinhos.
                  </p>
                </div>
                <div>
                  <span className="font-mono font-bold text-indigo-700">03.</span>{' '}
                  <strong className="text-slate-800">Identifique o MP</strong>
                  <p className="mt-1 text-slate-500 leading-relaxed">
                    Escolha a relação lógica e marque o <strong>Ponto Principal</strong> até alcançar o Arco Mestre.
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <div
              className="origin-top-left transition-transform duration-150"
              style={{ transform: zoom !== 1 ? `scale(${zoom})` : undefined }}
            >
              {/* Subtle semantic color legend when at least 1 arc exists */}
              {stats.totalArcs > 0 && (
                <div className="flex items-center gap-4 text-[11px] text-slate-500 mb-4 select-none">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-0.5 bg-sky-600 rounded-full" /> Coordenada
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-0.5 bg-emerald-600 rounded-full" /> Reiteração
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-0.5 bg-indigo-600 rounded-full" /> Decl. Distinta
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-0.5 bg-amber-600 rounded-full" /> Contrária
                  </span>
                </div>
              )}

              <div className="flex flex-col items-start gap-1 relative w-max pr-16">
                {/* Vertical line connecting boundaries */}
                <div
                  className="absolute top-0 bottom-0 w-px bg-slate-300/80 z-0"
                  style={{ left: leafWidth }}
                />
                {nodes.map((node) => {
                  const isPopupActiveInSubtree = (n: ArcNodeData): boolean => {
                    if (
                      activePopup === n.id ||
                      activePopup === `conn-${n.proposition?.id}` ||
                      activePopup === `hint-${n.proposition?.id}`
                    ) {
                      return true;
                    }
                    if (n.children) {
                      return n.children.some((child) => isPopupActiveInSubtree(child));
                    }
                    return false;
                  };
                  const hasActivePopup = isPopupActiveInSubtree(node);
                  return (
                    <div
                      key={node.id}
                      className={`relative flex group/node hover:z-[60] ${hasActivePopup ? 'z-50' : 'z-10'}`}
                    >
                      <ArcNodeComponent
                        node={node}
                        onUngroup={handleUngroup}
                        onRelationChange={handleRelationChange}
                        onMainPointChange={handleMainPointChange}
                        activePopup={activePopup}
                        setActivePopup={setActivePopup}
                        leafWidth={leafWidth}
                        propositions={propositions}
                        selectedBoundary={selectedBoundary}
                        onBoundaryClick={handleBoundaryClick}
                        onSplit={handleSplitProposition}
                        onMerge={handleMergePropositions}
                        onEditProposition={handleEditProposition}
                        mergeTarget={mergeTarget}
                        touchMode={touchMode}
                        setTouchMode={setTouchMode}
                        onRemoveConnective={handleRemoveConnective}
                        mainPointIds={stats.mainPointIds}
                        showConnectives={showConnectives}
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
