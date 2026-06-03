import { create } from 'zustand';
import { getErrorMessage, normalizeError } from '@/lib/errors';
import type { ProductProject, CreateProjectRequest, EvaluationResult } from '../types/product-project';
import { productProjectClient } from '../services/product-project-client';

interface ProductProjectState {
  projects: ProductProject[];
  loading: boolean;
  error: string | null;
  currentProject: ProductProject | null;
  evaluation: EvaluationResult | null;
  testRunning: boolean;
  fetchProjects: () => Promise<void>;
  fetchProject: (id: string) => Promise<void>;
  createProject: (input: CreateProjectRequest) => Promise<ProductProject>;
  updateProject: (id: string, input: Partial<CreateProjectRequest>) => Promise<void>;
  deleteProject: (id: string) => Promise<void>;
  runTest: (id: string, personaId?: string) => Promise<void>;
  clearCurrent: () => void;
}

export const useProductProjectStore = create<ProductProjectState>((set) => ({
  projects: [],
  loading: false,
  error: null,
  currentProject: null,
  evaluation: null,
  testRunning: false,

  fetchProjects: async () => {
    set({ loading: true, error: null });
    try {
      const projects = await productProjectClient.list();
      set({ projects, loading: false });
    } catch (e) {
      set({ error: getErrorMessage(e, 'Failed to load projects.'), loading: false });
    }
  },

  fetchProject: async (id: string) => {
    set({ loading: true, error: null });
    try {
      const project = await productProjectClient.get(id);
      set({ currentProject: project, evaluation: project.evaluation, loading: false });
    } catch (e) {
      set({ error: getErrorMessage(e, 'Failed to load the project.'), loading: false });
    }
  },

  createProject: async (input: CreateProjectRequest) => {
    set({ error: null });
    try {
      const project = await productProjectClient.create(input);
      set(s => ({ projects: [...s.projects, project] }));
      return project;
    } catch (e) {
      const error = normalizeError(e, 'Failed to create the project.');
      set({ error: error.message });
      throw error;
    }
  },

  updateProject: async (id: string, input: Partial<CreateProjectRequest>) => {
    set({ error: null });
    try {
      const project = await productProjectClient.update(id, input);
      set(s => ({
        currentProject: project,
        projects: s.projects.map(p => p.id === id ? project : p),
      }));
    } catch (e) {
      const error = normalizeError(e, 'Failed to update the project.');
      set({ error: error.message });
      throw error;
    }
  },

  deleteProject: async (id: string) => {
    set({ error: null });
    try {
      await productProjectClient.remove(id);
      set(s => ({
        projects: s.projects.filter(p => p.id !== id),
        currentProject: s.currentProject?.id === id ? null : s.currentProject,
      }));
    } catch (e) {
      const error = normalizeError(e, 'Failed to delete the project.');
      set({ error: error.message });
      throw error;
    }
  },

  runTest: async (id: string, personaId?: string) => {
    set({ testRunning: true, error: null });
    try {
      const result = await productProjectClient.test(id, personaId);
      set(s => ({
        evaluation: result.evaluation,
        currentProject: s.currentProject ? { ...s.currentProject, evaluation: result.evaluation, status: 'tested' as const } : null,
        testRunning: false,
      }));
    } catch (e) {
      set({ error: getErrorMessage(e, 'Failed to run the project test.'), testRunning: false });
    }
  },

  clearCurrent: () => set({ currentProject: null, evaluation: null }),
}));
