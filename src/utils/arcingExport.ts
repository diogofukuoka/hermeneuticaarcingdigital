import { ArcNodeData } from '../types';
import { Proposition } from './parser';
import { relations, getRelationCategoryStyle } from './relations';

export interface ArcingStats {
  totalPropositions: number;
  totalArcs: number;
  labeledArcs: number;
  topLevelBlocks: number;
  isMasterArcComplete: boolean;
  maxDepth: number;
  mainPointIds: Set<string>;
}

function getNodeDepth(node: ArcNodeData): number {
  if (node.type === 'leaf') return 0;
  if (!node.children || node.children.length === 0) return 1;
  return Math.max(...node.children.map(getNodeDepth)) + 1;
}

function collectSurvivingMainPoints(node: ArcNodeData): string[] {
  if (node.type === 'leaf') {
    return node.proposition?.id ? [node.proposition.id] : [];
  }
  const children = node.children || [];
  if (children.length === 0) return [];

  if (node.mainPoint === 'top') {
    return collectSurvivingMainPoints(children[0]);
  }
  if (node.mainPoint === 'bottom') {
    return collectSurvivingMainPoints(children[children.length - 1]);
  }
  return children.flatMap(collectSurvivingMainPoints);
}

export function computeArcingStats(nodes: ArcNodeData[], propositions: Proposition[]): ArcingStats {
  let totalArcs = 0;
  let labeledArcs = 0;
  let maxDepth = 0;

  const walk = (list: ArcNodeData[]) => {
    for (const n of list) {
      if (n.type === 'group') {
        totalArcs++;
        if (n.relation && n.relation.trim().length > 0) {
          labeledArcs++;
        }
        const d = getNodeDepth(n);
        if (d > maxDepth) maxDepth = d;
        if (n.children) walk(n.children);
      }
    }
  };
  walk(nodes);

  const isMasterArcComplete = propositions.length > 1 && nodes.length === 1 && nodes[0].type === 'group';
  const mainPointIds = new Set<string>();

  // Only highlight surviving main points when at least one arc specifies a directional mainPoint
  const hasAnyDirectional = (list: ArcNodeData[]): boolean =>
    list.some(
      (n) =>
        (n.type === 'group' && (n.mainPoint === 'top' || n.mainPoint === 'bottom')) ||
        (n.children ? hasAnyDirectional(n.children) : false)
    );

  if (nodes.length > 0 && hasAnyDirectional(nodes)) {
    for (const rootNode of nodes) {
      for (const id of collectSurvivingMainPoints(rootNode)) {
        mainPointIds.add(id);
      }
    }
  }

  return {
    totalPropositions: propositions.length,
    totalArcs,
    labeledArcs,
    topLevelBlocks: nodes.length,
    isMasterArcComplete,
    maxDepth,
    mainPointIds,
  };
}

function getLeafRange(node: ArcNodeData): [string, string] {
  if (node.type === 'leaf') {
    const id = node.proposition?.id || node.id;
    return [id, id];
  }
  const children = node.children || [];
  if (children.length === 0) return [node.id, node.id];
  const [first] = getLeafRange(children[0]);
  const [, last] = getLeafRange(children[children.length - 1]);
  return [first, last];
}

function formatRange(node: ArcNodeData): string {
  const [a, b] = getLeafRange(node);
  return a === b ? a : `${a}–${b}`;
}

export function exportArcingToMarkdown(
  title: string,
  propositions: Proposition[],
  nodes: ArcNodeData[],
  aiAnalysisText?: string | null
): string {
  const lines: string[] = [];
  lines.push(`# ${title || 'Análise Arcing'}`);
  lines.push('');
  lines.push('## 1. Proposições');
  lines.push('');
  for (const p of propositions) {
    const conn = p.connectiveMatch?.word ? ` _(conectivo: **${p.connectiveMatch.word}**)_` : '';
    lines.push(`- **${p.id}** — ${p.text}${conn}`);
  }

  const stats = computeArcingStats(nodes, propositions);
  if (stats.totalArcs > 0) {
    lines.push('');
    lines.push('## 2. Estrutura de Arcos');
    lines.push('');
    const renderNode = (n: ArcNodeData, indent: number) => {
      const pad = '  '.repeat(indent);
      if (n.type === 'leaf') {
        lines.push(`${pad}- \`${n.proposition?.id || n.id}\` ${n.proposition?.text || ''}`);
        return;
      }
      const relObj = relations.find((r) => r.id === n.relation);
      const relLabel = relObj ? `${relObj.name} (${relObj.id})` : n.relation || 'Sem relação';
      const mpLabel =
        n.mainPoint === 'top'
          ? ' · Ponto Principal: Superior ▲'
          : n.mainPoint === 'bottom'
          ? ' · Ponto Principal: Inferior ▼'
          : n.mainPoint === 'equal'
          ? ' · Coordenado ◆'
          : '';
      lines.push(`${pad}- **Arco [${formatRange(n)}]** — ${relLabel}${mpLabel}`);
      for (const child of n.children || []) {
        renderNode(child, indent + 1);
      }
    };
    for (const root of nodes) {
      renderNode(root, 0);
    }
  }

  if (stats.mainPointIds.size > 0) {
    lines.push('');
    lines.push('## 3. Ponto Principal Identificado');
    lines.push('');
    for (const p of propositions) {
      if (stats.mainPointIds.has(p.id)) {
        lines.push(`> **${p.id}**: ${p.text}`);
      }
    }
  }

  if (aiAnalysisText && aiAnalysisText.trim() && !aiAnalysisText.startsWith('Erro ao processar')) {
    lines.push('');
    lines.push('---');
    lines.push('');
    lines.push('## Análise Exegética IA');
    lines.push('');
    lines.push(aiAnalysisText.trim());
  }

  return lines.join('\n');
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function wrapText(text: string, maxChars: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    if (!current) {
      current = w;
    } else if ((current + ' ' + w).length <= maxChars) {
      current += ' ' + w;
    } else {
      lines.push(current);
      current = w;
    }
  }
  if (current) lines.push(current);
  return lines.length > 0 ? lines : [''];
}

export function exportArcingToSvg(
  title: string,
  propositions: Proposition[],
  nodes: ArcNodeData[]
): string {
  const stats = computeArcingStats(nodes, propositions);
  const padX = 28;
  const headerH = 56;
  const propBoxW = 460;
  const arcStepW = 54;
  const maxDepth = Math.max(stats.maxDepth, 1);
  const totalW = padX * 2 + propBoxW + maxDepth * arcStepW + 80;

  // Compute y bounds for every leaf
  const leafBounds = new Map<string, { top: number; bottom: number; lines: string[]; prop: Proposition }>();
  let cursorY = headerH + 16;
  const lineH = 20;

  for (const p of propositions) {
    const lines = wrapText(p.text || '', 58);
    const boxH = Math.max(40, lines.length * lineH + 18);
    leafBounds.set(p.id, { top: cursorY, bottom: cursorY + boxH, lines, prop: p });
    cursorY += boxH + 4;
  }

  const totalH = cursorY + 32;
  const svgParts: string[] = [];

  svgParts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${totalW}" height="${totalH}" viewBox="0 0 ${totalW} ${totalH}">`
  );
  svgParts.push(
    `<rect width="${totalW}" height="${totalH}" fill="#f8fafc" />`
  );
  svgParts.push(
    `<text x="${padX}" y="34" font-family="Georgia, serif" font-size="20" font-weight="700" fill="#0f172a">${escapeXml(title || 'Diagrama Arcing')}</text>`
  );
  svgParts.push(
    `<text x="${totalW - padX}" y="34" text-anchor="end" font-family="sans-serif" font-size="11" fill="#64748b">${stats.totalPropositions} proposições · ${stats.totalArcs} arcos</text>`
  );
  svgParts.push(
    `<line x1="${padX}" y1="${headerH}" x2="${totalW - padX}" y2="${headerH}" stroke="#e2e8f0" stroke-width="1" />`
  );

  // Draw proposition boxes
  for (const p of propositions) {
    const b = leafBounds.get(p.id);
    if (!b) continue;
    const isMp = stats.mainPointIds.has(p.id);
    const boxH = b.bottom - b.top;
    svgParts.push(
      `<rect x="${padX}" y="${b.top}" width="${propBoxW}" height="${boxH}" rx="4" fill="${isMp ? '#eef2ff' : '#ffffff'}" stroke="${isMp ? '#4f46e5' : '#cbd5e1'}" stroke-width="${isMp ? '1.75' : '1'}" />`
    );
    svgParts.push(
      `<text x="${padX + 12}" y="${b.top + 23}" font-family="monospace" font-size="12" font-weight="700" fill="${isMp ? '#4338ca' : '#d97706'}">${escapeXml(p.id)}</text>`
    );
    b.lines.forEach((line, i) => {
      svgParts.push(
        `<text x="${padX + 48}" y="${b.top + 23 + i * lineH}" font-family="sans-serif" font-size="13" font-weight="${isMp ? '600' : '400'}" fill="#1e293b">${escapeXml(line)}</text>`
      );
    });
  }

  // Draw recursive arcs
  const getGroupSpan = (node: ArcNodeData): { top: number; bottom: number; depth: number } | null => {
    if (node.type === 'leaf') {
      const b = leafBounds.get(node.proposition?.id || node.id);
      if (!b) return null;
      return { top: b.top, bottom: b.bottom, depth: 0 };
    }
    const childSpans = (node.children || [])
      .map(getGroupSpan)
      .filter((s): s is { top: number; bottom: number; depth: number } => Boolean(s));
    if (childSpans.length === 0) return null;
    const top = Math.min(...childSpans.map((s) => s.top));
    const bottom = Math.max(...childSpans.map((s) => s.bottom));
    const depth = Math.max(...childSpans.map((s) => s.depth)) + 1;

    const x0 = padX + propBoxW;
    const xTip = x0 + depth * arcStepW;
    const ctrlX = x0 + depth * arcStepW * 1.32;
    const midY = (top + bottom) / 2;
    const style = getRelationCategoryStyle(node.relation);

    svgParts.push(
      `<path d="M ${x0} ${top + 2} C ${ctrlX} ${top + 2}, ${ctrlX} ${bottom - 2}, ${x0} ${bottom - 2}" fill="none" stroke="${style.stroke}" stroke-width="2" />`
    );

    // Label pill at curve midpoint
    const relText = node.relation || '?';
    const mpSymbol = node.mainPoint === 'top' ? ' ▲' : node.mainPoint === 'bottom' ? ' ▼' : '';
    const fullLabel = `${relText}${mpSymbol}`;
    const pillW = Math.max(34, fullLabel.length * 7.5 + 14);
    svgParts.push(
      `<rect x="${xTip - pillW / 2}" y="${midY - 13}" width="${pillW}" height="26" rx="13" fill="#ffffff" stroke="${style.stroke}" stroke-width="1.75" />`
    );
    svgParts.push(
      `<text x="${xTip}" y="${midY + 4}" text-anchor="middle" font-family="monospace" font-size="11" font-weight="700" fill="${style.stroke}">${escapeXml(fullLabel)}</text>`
    );

    return { top, bottom, depth };
  };

  for (const root of nodes) {
    getGroupSpan(root);
  }

  svgParts.push('</svg>');
  return svgParts.join('\n');
}

export function downloadTextFile(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
