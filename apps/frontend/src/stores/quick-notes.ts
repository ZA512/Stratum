import { create } from "zustand";

type QuickNotesUiState = {
  isModalOpen: boolean;
  isDockHidden: boolean;
  dockRequested:boolean;
  openModal: () => void;
  closeModal: () => void;
  hideDock: () => void;
  showDock: () => void;
  resetDockHidden: () => void;
};

export const useQuickNotesStore = create<QuickNotesUiState>((set) => ({
  isModalOpen: false,
  isDockHidden: false,
  dockRequested:false,
  openModal: () => set({ isModalOpen: true }),
  closeModal: () => set({ isModalOpen: false }),
  hideDock: () => set({ isDockHidden: true,dockRequested:false }),
  showDock: () => set({ isDockHidden: false, dockRequested:true }),
  resetDockHidden: () => set({ isDockHidden: false }),
}));
