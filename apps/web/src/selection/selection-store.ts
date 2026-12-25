// Selection dùng chung twin ↔ Watch ↔ HMI/faceplate — @vcs/web
// (P6.6.3 Q1). Trạng thái XEM thuần client: chọn node twin ghi
// thiết bị/tag tương ứng vào store, Watch tô sáng tag khớp, mở
// faceplate/HMI thiết bị hoặc chọn tag ở Watch thì twin chọn node
// khớp. Tuyệt đối không ghi tag/journal/operator-log/API từ store
// này; node internal không bao giờ vào store từ twin vì DTO đã lọc
// vai phía server.
import { create } from 'zustand';

export type SharedSelectionSource = 'twin' | 'watch' | 'faceplate' | 'hmi';

export interface SharedSelection {
  equipmentId: string | null;
  tagName: string | null;
  twinNodeId: string | null;
  source: SharedSelectionSource | null;
}

interface SharedSelectionState extends SharedSelection {
  setSelection: (
    next: Partial<Omit<SharedSelection, 'source'>>,
    source: SharedSelectionSource,
  ) => void;
  clearSelection: () => void;
}

export const useSharedSelectionStore = create<SharedSelectionState>()((set) => ({
  equipmentId: null,
  tagName: null,
  twinNodeId: null,
  source: null,
  setSelection(next, source) {
    set((prev) => {
      const merged: SharedSelection = {
        equipmentId:
          next.equipmentId !== undefined ? next.equipmentId : prev.equipmentId,
        tagName: next.tagName !== undefined ? next.tagName : prev.tagName,
        twinNodeId:
          next.twinNodeId !== undefined ? next.twinNodeId : prev.twinNodeId,
        source,
      };
      // Không đổi thật thì giữ nguyên object (tránh vòng effect
      // twin -> store -> twin chọn lại cùng node).
      if (
        merged.equipmentId === prev.equipmentId &&
        merged.tagName === prev.tagName &&
        merged.twinNodeId === prev.twinNodeId &&
        merged.source === prev.source
      ) {
        return prev;
      }
      return merged;
    });
  },
  clearSelection() {
    set({ equipmentId: null, tagName: null, twinNodeId: null, source: null });
  },
}));
