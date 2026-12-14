import { useAuth } from "@/features/auth/auth-provider";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  attachQuickNote,
  listNotes,
  reopenQuickNote,
  cleanupQuickNotes,
  createQuickNote,
  fetchOpenQuickNotes,
  fetchQuickNoteBoards,
  treatQuickNote,
  type QuickNote,
  type QuickNoteList,
  type QuickNoteType,
  type QuickNoteBoard,
} from "@/features/quick-notes/quick-notes-api";

function useOpenNotesKey() {
  const { user } = useAuth();
  return ["quick-notes", "open", user?.id];
}
const BOARDS_KEY = "quick-notes-boards";

export function useQuickNotesOpen(enabled = true) {
  return useQuery({
    queryKey: useOpenNotesKey(),
    queryFn: fetchOpenQuickNotes,
    enabled,
    staleTime: 10_000,
    refetchInterval: 20_000,
  });
}

export function useQuickNotesBoards(
  enabled = true,
  params?: { search?: string; limit?: number },
) {
  return useQuery({
    queryKey: [
      BOARDS_KEY,
      useAuth().user?.id,
      params?.search ?? "",
      params?.limit ?? null,
    ],
    queryFn: () => fetchQuickNoteBoards(params),
    enabled,
    staleTime: 60_000,
  });
}

export function useCreateQuickNote() {
  const queryClient = useQueryClient();
  const openNotesKey = useOpenNotesKey();

  return useMutation({
    mutationFn: createQuickNote,
    onSuccess: (created) => {
      queryClient.setQueryData<QuickNoteList>(openNotesKey, (prev) => {
        if (!prev) return { items: [created], count: 1 };
        return {
          ...prev,
          items: [...prev.items, created],
          count: prev.count + 1,
        };
      });
    },
  });
}

export function useTreatQuickNote() {
  const queryClient = useQueryClient();
  const openNotesKey = useOpenNotesKey();

  return useMutation({
    mutationFn: treatQuickNote,
    onMutate: async (id: string) => {
      await queryClient.cancelQueries({ queryKey: openNotesKey });
      const previous = queryClient.getQueryData<QuickNoteList>(openNotesKey);
      if (previous) {
        queryClient.setQueryData<QuickNoteList>(openNotesKey, {
          ...previous,
          items: previous.items.filter((note) => note.id !== id),
          count: Math.max(0, previous.count - 1),
        });
      }
      return { previous };
    },
    onError: (_err, _id, context) => {
      if (context?.previous) {
        queryClient.setQueryData(openNotesKey, context.previous);
      }
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["quick-notes"] });
    },
  });
}

export function useAttachQuickNote() {
  const queryClient = useQueryClient();
  const openNotesKey = useOpenNotesKey();

  return useMutation({
    mutationFn: ({ id, kanbanId }: { id: string; kanbanId: string | null }) =>
      attachQuickNote(id, kanbanId),
    onSuccess: (updated) => {
      queryClient.setQueryData<QuickNoteList>(openNotesKey, (prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          items: prev.items.map((note) =>
            note.id === updated.id ? updated : note,
          ),
        };
      });
    },
  });
}

export function useTreatedNotes(enabled: boolean, userId?: string) {
  return useQuery({
    queryKey: ["quick-notes", "treated", userId],
    queryFn: () => listNotes("treated"),
    enabled,
  });
}

export function useReopenNote() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: reopenQuickNote,
    onSettled: () => client.invalidateQueries({ queryKey: ["quick-notes"] }),
  });
}

export function useCleanupQuickNotes() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: cleanupQuickNotes,
    onSuccess: ({ deleted }) => {
      if (deleted)
        void client.invalidateQueries({ queryKey: ["quick-notes", "treated"] });
    },
  });
}

export type { QuickNote, QuickNoteList, QuickNoteType, QuickNoteBoard };
