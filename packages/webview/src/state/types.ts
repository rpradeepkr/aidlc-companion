export interface CachedUIState {
  activeTab: "overview" | "workflow" | "logs";
  draftInput: string;
}

export interface PersistedWorkflowState {
  currentStage: string;
  notes: string;
  completedTasks: string[];
  lastUpdated?: number;
  [key: string]: unknown;
}
