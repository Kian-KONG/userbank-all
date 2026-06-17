export interface ProductProject {
  id: string;
  name: string;
  description: string;
  ideaDescription: string;
  problemStatement: string;
  valueProposition: string;
  competitiveLandscape: string;
  salesModel: string;
  technicalFactors: string;
  targetAudience: string;
  csvData: Record<string, unknown>[] | null;
  csvFilename: string | null;
  personaId: string | null;
  personaIds: string[] | null;
  status: 'draft' | 'tested';
  evaluation: EvaluationResult | null;
  evaluations: EvaluationResult[] | null;
  createdAt: string;
  updatedAt: string;
}

export interface EvaluationDimension {
  score: number;
  maxScore: number;
  notes: string;
}

/** Matches seed/products evaluation schema. */
export interface EvaluationResult {
  personaId?: string;
  personaName?: string;
  category?: string;
  firstImpression?: EvaluationDimension;
  willingnessToPay?: EvaluationDimension;
  summary?: string;
  overallScore?: number;
  formula?: string;
  calculation?: string;
  raw?: string;
}

export interface CreateProjectRequest {
  name: string;
  description?: string;
  ideaDescription?: string;
  problemStatement?: string;
  valueProposition?: string;
  competitiveLandscape?: string;
  salesModel?: string;
  technicalFactors?: string;
  targetAudience?: string;
  csvData?: Record<string, unknown>[] | null;
  csvFilename?: string | null;
  personaId?: string | null;
  personaIds?: string[] | null;
}

export interface TestResponse {
  text: string;
  evaluation: EvaluationResult;
  evaluations?: EvaluationResult[];
}

export interface CsvUploadResponse {
  filename: string;
  rows: Record<string, string>[];
  count: number;
}
