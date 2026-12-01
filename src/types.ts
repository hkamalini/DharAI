export type SeverityLevel = 'Critical' | 'High' | 'Moderate' | 'Low';

export type CoordinateSource = 'SAMPLE' | 'UPLOADED';

export type AnalysisMode = 'gemini' | 'demonstration-fallback' | 'pending';

export interface DetectedObject {
  id: string;
  label: string;
  category: string;
  confidence: number; // 0 to 1
  hazardNote: string;
  box2d: [number, number, number, number]; // [ymin, xmin, ymax, xmax] normalized 0-1000
}

export interface SeverityFactor {
  factor: string;
  score: number; // 0 to 100
  detail: string;
}

export interface ResponseRecommendation {
  id: string;
  timeframe: 'Immediate (0-2h)' | 'Short-Term (2-12h)' | 'Recovery (12-48h)';
  priority: 'Urgent' | 'High' | 'Standard';
  agency: string;
  action: string;
  completed?: boolean;
}

export interface DisasterAssessment {
  disasterType: string;
  severityLevel: SeverityLevel;
  severityScore: number;
  severityExplanation: string;
  executiveSummary: string;
  detectedObjects: DetectedObject[];
  severityFactors: SeverityFactor[];
  recommendations: ResponseRecommendation[];
}

export interface DisasterIncident {
  id: string;
  title: string;
  timestamp: string;
  imageUrl: string;
  mimeType: string;
  latitude: number;
  longitude: number;
  locationLabel: string;
  coordinateSource: CoordinateSource;
  analysisMode: AnalysisMode;
  modelName: string;
  assessment: DisasterAssessment | null;
}

export interface OperatorSession {
  name: string;
  badgeId: string;
  role: 'Incident Commander' | 'Field Analyst' | 'GIS Specialist';
  isDemo: boolean;
}
