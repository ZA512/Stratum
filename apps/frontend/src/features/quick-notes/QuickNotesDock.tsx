"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useToast } from "@/components/toast/ToastProvider";
import { useQuickNotesStore } from "@/stores/quick-notes";
import { useAuth } from "@/features/auth/auth-provider";
import { QuickNoteAiPanel } from "@/features/quick-notes/QuickNoteAiPanel";
import { useAiSettings } from "@/features/users/useAiSettings";
import {
  useCleanupQuickNotes, useTreatedNotes, useReopenNote,
  useQuickNotesOpen,
  useTreatQuickNote,
  type QuickNote,
} from "@/features/quick-notes/useQuickNotes";

const TYPE_ICON: Record<QuickNote["type"], string> = {
  DONE: "check_circle",
  WAITING: "schedule",
  NOTE: "sticky_note_2",
};

export function QuickNotesDock() {
  const { isDockHidden, hideDock, dockRequested } = useQuickNotesStore();
  const { accessToken,user } = useAuth();
  const aiSettingsQuery = useAiSettings(Boolean(accessToken));
  const { data } = useQuickNotesOpen(Boolean(accessToken));
  const { success, error: toastError } = useToast();
  const treatMutation = useTreatQuickNote();
  const {mutate:cleanup} = useCleanupQuickNotes();
  const [treated,setTreated]=useState(false);
  const [undo,setUndo]=useState<string|null>(null);
  const reopen=useReopenNote();
  const history=useTreatedNotes(Boolean(accessToken && treated && !isDockHidden),user?.id);
  const [activeAiNoteId, setActiveAiNoteId] = useState<string | null>(null);
  const lastCleanup=useRef<string|null>(null);

  const notes = useMemo(() => data?.items ?? [], [data?.items]);
  const openCount = data?.count ?? 0;
  const shouldShowDock = (openCount > 0 || dockRequested || Boolean(undo)) && !isDockHidden;
  const aiSettings = aiSettingsQuery.data ?? null;
  const aiReady = Boolean(
    aiSettings &&
      aiSettings.provider !== "heuristic" &&
      (aiSettings.provider === "ollama" || aiSettings.hasApiKey),
  );
  const activeAiNote = useMemo(
    () => notes.find((note) => note.id === activeAiNoteId) ?? null,
    [activeAiNoteId, notes],
  );

  useEffect(()=>{
    if(!accessToken || !user?.id){
      lastCleanup.current=null; setUndo(null); setTreated(false); hideDock(); return;
    }
    if(lastCleanup.current!==user.id){
      setUndo(null);
      setTreated(false);
      lastCleanup.current=user.id;
      cleanup();
    }
    const timer=window.setInterval(()=>cleanup(),86400000);
    return ()=>window.clearInterval(timer);
  },[accessToken,user?.id,cleanup,hideDock]);

  const handleUndo=async(id:string)=>{
    try{
      await reopen.mutateAsync(id);
      setUndo(null);setTreated(false);success("Note remise à traiter");
    }catch(error){toastError(error instanceof Error ? error.message : "Impossible de rouvrir cette note");}
  };

  useEffect(() => {
    if (!activeAiNoteId) return;
    const stillExists = notes.some((note) => note.id === activeAiNoteId);
    if (!stillExists) {
      setActiveAiNoteId(null);
    }
  }, [activeAiNoteId, notes]);

  const handleTreat = useCallback(async (noteId: string) => {
    try {
      await treatMutation.mutateAsync(noteId);
      setUndo(noteId);
      success("Note traitée");
    } catch (err) {
      toastError(err instanceof Error ? err.message : "Erreur inattendue");
    }
  }, [treatMutation, success, toastError]);

  const handleHide = () => {
    setUndo(null);setTreated(false);hideDock();
  };

  const noteRows = useMemo(() => {
    return notes.map((note) => {
      const icon = TYPE_ICON[note.type];
      const canOpen = Boolean(note.kanbanId && note.kanbanTeamId && note.kanbanAvailable);
      const kanbanLabel = note.kanbanName ?? "Kanban supprimé";

      return (
        <div
          key={note.id}
          className="flex items-center gap-3 border-b border-[color:var(--color-border-subtle)] py-2 text-sm last:border-b-0"
        >
          <span className="material-symbols-outlined text-base text-muted">{icon}</span>
          <div className="flex flex-1 flex-col gap-1">
            <span className="text-foreground">{note.text}</span>
            {note.kanbanName && (
              <div className="text-xs text-muted">
                {canOpen ? (
                  <Link
                    href={`/boards/${note.kanbanTeamId}/${note.kanbanId}`}
                    className="text-accent transition hover:underline"
                  >
                    {kanbanLabel}
                  </Link>
                ) : (
                  <span className="text-muted/80">{kanbanLabel}</span>
                )}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => aiReady && setActiveAiNoteId(note.id)}
            disabled={!aiReady}
            title={
              aiReady
                ? "Ouvrir l'assistant IA"
                : "IA non configurée"
            }
            className={`rounded-full border px-2 py-1 text-[11px] font-semibold transition ${
              aiReady
                ? "app-pill text-accent hover:border-accent"
                : "cursor-not-allowed border-[color:var(--color-border-subtle)] text-muted/60"
            }`}
            aria-label="Ouvrir l'assistant IA"
          >
            IA
          </button>
          <button
            type="button"
            onClick={() => void handleTreat(note.id)}
            className="app-icon-button p-1 text-muted transition hover:text-foreground"
            disabled={treatMutation.isPending}
            aria-label="Marquer traitée" title="Marquer traitée"
          >
            ✓
          </button>
        </div>
      );
    });
  }, [notes, handleTreat, aiReady,treatMutation.isPending]);

  if (!accessToken || !shouldShowDock) {
    return null;
  }

  return (
    <div className="app-panel-strong fixed bottom-6 left-6 z-40 w-[320px] rounded-[1.5rem] shadow-2xl">
      <div className="flex items-center justify-between border-b border-[color:var(--color-border-subtle)] px-4 py-3">
        <div>
          <p className="text-sm font-semibold text-foreground">Notes rapides</p>
          <p className="text-[11px] text-muted">{openCount} note(s) en attente</p>
        </div>
        <button
          type="button"
          onClick={handleHide}
          className="app-icon-button"
          aria-label="Masquer le panneau" title="Masquer le panneau"
        >
          ✕
        </button>
      </div>

      {!aiReady && (
        <div className="app-warning-panel border-b px-4 py-2 text-[11px] text-muted">
          IA non configurée. <Link href="/settings" className="text-accent hover:underline">Paramétrer</Link>
        </div>
      )}

      <div className="max-h-[240px] overflow-y-auto px-4 py-2">
        <div className="flex gap-4 text-sm">
          <button type="button" className={!treated?'underline':''} onClick={()=>setTreated(false)}>À traiter ({openCount})</button>
          <button type="button" className={treated?'underline':''} onClick={()=>setTreated(true)}>Traitées</button>
        </div>
        <p className="my-2 text-xs text-muted">Les notes traitées sont supprimées automatiquement après {data?.retentionDays ?? 30} jours. Conservez les résultats importants sur leur carte.</p>
        {undo && !treated && <button type="button" className="text-sm underline" disabled={reopen.isPending} onClick={()=>void handleUndo(undo)}>Annuler le dernier traitement</button>}
        {!treated ? noteRows : history.isError ? <p role="alert">Notes traitées indisponibles.</p> :
          history.isPending ? <p>Chargement…</p> : history.data.items.length===0 ? <p>Aucune note traitée.</p> :
          history.data.items.map(note=><div key={note.id} className="border-t py-2 text-xs">
            <p className="break-words">{note.text}</p>
            <span>{note.treatedAt && new Date(note.treatedAt).toLocaleDateString()} · </span>
            <button type="button" className="underline" disabled={reopen.isPending} onClick={()=>void handleUndo(note.id)}>Remettre à traiter</button>
          </div>)}
      </div>

      {activeAiNote && (
        <QuickNoteAiPanel
          note={activeAiNote}
          onClose={() => setActiveAiNoteId(null)}
        />
      )}
    </div>
  );
}
