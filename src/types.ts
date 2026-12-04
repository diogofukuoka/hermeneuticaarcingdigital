export interface Point {
  x: number;
  y: number;
  pressure: number;
}

export interface Stroke {
  points: Point[];
  color: string;
  width: number;
}

export type MainPointDirection = 'top' | 'bottom' | 'equal';

export interface ArcNodeData {
  id: string;
  type: 'leaf' | 'group';
  proposition?: any; // Proposition from parser
  children?: ArcNodeData[];
  relation?: string;
  /** Which side of the arc carries the Main Point (Ponto Principal) in Fuller/Piper Arcing */
  mainPoint?: MainPointDirection;
}

export interface SavedAnalysis {
  id: string;
  title: string;
  text?: string;
  propositions?: any[];
  strokes?: Stroke[];
  arcNodes?: ArcNodeData[];
  aiAnalysisText?: string;
  updatedAt: number;
}
