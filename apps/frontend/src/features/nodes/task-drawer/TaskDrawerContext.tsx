"use client";
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { NodeDetail } from '../types';
import { fetchNodeDetail } from '../nodes-api';
import { useAuth } from '@/features/auth/auth-provider';

export type TaskDrawerMode = 'view' | 'edit';

export type TaskDrawerState = {
  openedNodeId: string | null;
  mode: TaskDrawerMode;
  detail: NodeDetail | null;
  loading: boolean;
  error: string | null;
  open: (nodeId: string, mode?: TaskDrawerMode) => void;
  openView: (nodeId: string) => void;
  openEdit: (nodeId: string) => void;
  setMode: (mode: TaskDrawerMode) => void;
  close: () => void;
  refresh: () => void;
  prefetch: (nodeId: string) => void;
  applyDetail: (next: NodeDetail) => void;
};

const Ctx = createContext<TaskDrawerState | null>(null);

export const TaskDrawerProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [openedNodeId, setOpenedNodeId] = useState<string | null>(null);
  const [mode, setMode] = useState<TaskDrawerMode>('edit');
  const [detail, setDetail] = useState<NodeDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cacheRef = useRef<Map<string, { detail: NodeDetail; fetchedAt: number }>>(new Map());
  const currentReqRef = useRef<string | null>(null);
  const lastTriggerRef = useRef<HTMLElement | null>(null);
  const { accessToken, user } = useAuth();
  const generation = useRef(0);

  useEffect(()=>{
    generation.current++;
    currentReqRef.current=null;
    cacheRef.current.clear();
    setDetail(null);
    setOpenedNodeId(null);
    setLoading(false);
  },[user?.id]);

  const TTL = 60_000; // 60s
  const MAX_CACHE_ENTRIES = 50;

  /** Évacue les entrées expirées, puis la plus ancienne si le cache dépasse MAX_CACHE_ENTRIES. */
  const evictCache = useCallback(() => {
    const now = Date.now();
    for (const [key, entry] of cacheRef.current) {
      if (now - entry.fetchedAt > TTL) {
        cacheRef.current.delete(key);
      }
    }
    // LRU : supprimer la plus ancienne si encore trop grand
    if (cacheRef.current.size > MAX_CACHE_ENTRIES) {
      const oldestKey = cacheRef.current.keys().next().value;
      if (oldestKey !== undefined) cacheRef.current.delete(oldestKey);
    }
  }, []);

  const load = useCallback(async (nodeId: string, opts: { background?: boolean } = {}) => {
    if (!accessToken) return;
    const epoch = generation.current;
    if (!opts.background) {
      currentReqRef.current=nodeId;
      setLoading(true);
      setError(null);
    }
    try {
      const data = await fetchNodeDetail(nodeId, accessToken);
      if (epoch!==generation.current) return;
      evictCache();
      cacheRef.current.set(nodeId, { detail: data, fetchedAt: Date.now() });
      if (currentReqRef.current === nodeId) {
        setError(null);
        setDetail(data);
      }
    } catch (e) {
      if (epoch===generation.current && currentReqRef.current === nodeId) {
        cacheRef.current.delete(nodeId);
        setDetail(null);
        setError(e instanceof Error ? e.message : 'Erreur de chargement');
      }
    } finally {
      if (!opts.background && currentReqRef.current===nodeId && epoch===generation.current) setLoading(false);
    }
  }, [accessToken, evictCache]);

  const open = useCallback((nodeId: string, nextMode: TaskDrawerMode = 'edit') => {
    generation.current++;
    setMode(nextMode);
    setOpenedNodeId(nodeId);
    // Revalidate access and the placement's current archive state before rendering.
    setDetail(null);
    void load(nodeId);
  }, [load]);

  const openView = useCallback((nodeId: string) => {
    open(nodeId, 'view');
  }, [open]);

  const openEdit = useCallback((nodeId: string) => {
    open(nodeId, 'edit');
  }, [open]);

  const close = useCallback(() => {
    currentReqRef.current=null;
    generation.current++;
    setOpenedNodeId(null);
    setMode('edit');
    setDetail(null);
    setError(null);
    // restore focus
    if (lastTriggerRef.current) {
      setTimeout(() => lastTriggerRef.current?.focus(), 0);
    }
  }, []);

  const refresh = useCallback(() => {
    // Forcer un fetch en mode background pour ignorer le cache et pousser un detail frais
    if (openedNodeId) void load(openedNodeId, { background: true });
  }, [openedNodeId, load]);

  const applyDetail = useCallback((next: NodeDetail) => {
    // Mettre a jour le cache et l'etat pour le node courant
    if (!next?.id) return;
    cacheRef.current.set(next.id, { detail: next, fetchedAt: Date.now() });
    if (openedNodeId === next.id) {
      setDetail(next);
    }
  }, [openedNodeId]);

  const prefetch = useCallback((nodeId: string) => {
    if (!cacheRef.current.get(nodeId)) {
      void load(nodeId, { background: true });
    }
  }, [load]);

  // Ecouter les mouvements de carte pour mettre à jour la fiche sans reload
  useEffect(() => {
    const handler = (evt: Event) => {
      const custom = evt as CustomEvent<{ nodeId: string; targetColumnId: string }>;
      const movedId = custom?.detail?.nodeId;
      const targetColumnId = custom?.detail?.targetColumnId;
      if (!movedId || !targetColumnId) return;
      // Patch cache pour que la prochaine ouverture reflète immédiatement la bonne colonne
      const cached = cacheRef.current.get(movedId);
      if (cached) {
        cacheRef.current.set(movedId, {
          detail: { ...cached.detail, columnId: targetColumnId },
          fetchedAt: Date.now(),
        });
      }
      if (openedNodeId === movedId) {
        // Optimistic update en direct si la fiche est ouverte
        setDetail((prev) => (prev ? { ...prev, columnId: targetColumnId } : prev));
        // Rafraîchir en arrière-plan pour récupérer les settings de colonne à jour
        void load(movedId, { background: true });
      }
    };
    window.addEventListener('nodeMoved', handler as EventListener);
    return () => window.removeEventListener('nodeMoved', handler as EventListener);
  }, [openedNodeId, load]);

  return (
    <Ctx.Provider value={{ openedNodeId, mode, detail, loading, error, open, openView, openEdit, setMode, close, refresh, prefetch, applyDetail }}>
      {children}
    </Ctx.Provider>
  );
};

export function useTaskDrawer() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('TaskDrawerProvider manquant');
  return ctx;
}
