export interface OrgFeatures {
  knowledgeLibrary: boolean;
}

export interface MeResponse {
  orgId: string;
  features: OrgFeatures;
}
