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
  status: 'draft' | 'tested';
  evaluation: EvaluationResult | null;
  createdAt: string;
  updatedAt: string;
}

export interface EvaluationResult {
  scores?: {
    willingness_to_pay: number;
    strategic_fit: number;
    feasibility: number;
  };
  overall?: number;
  summary?: string;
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
}

export interface TestResponse {
  text: string;
  evaluation: EvaluationResult;
}

export interface CsvUploadResponse {
  filename: string;
  rows: Record<string, string>[];
  count: number;
}
