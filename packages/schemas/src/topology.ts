// Topology thiết bị — @vcs/schemas (docs/specs/M6-webapp-spec.md/§7.2,
// P6.1.4; Q2/Q3 anh Tiến chốt A 2026-12-20): một file
// `plant/topology.yaml` v1, node chỉ tham chiếu `equipment.id` (mapping
// 3D riêng ở M6.6), cạnh material|signal|interlock. Kiểu dùng chung lõi
// thuần @vcs/analysis + API + CLI + web; ghi tất định ở @vcs/analysis.

import { z } from 'zod';
import { diagnosticSchema, type Diagnostic } from './common.js';

export const topologyEdgeKindSchema = z.enum(['material', 'signal', 'interlock']);
export type TopologyEdgeKind = z.infer<typeof topologyEdgeKindSchema>;
export const TOPOLOGY_EDGE_KINDS: readonly TopologyEdgeKind[] = topologyEdgeKindSchema.options;

/** Một node: thiết bị + tọa độ editor (tùy chọn) + nhóm hiển thị. */
export const topologyNodeSchema = z.object({
  equipment: z.string().min(1),
  x: z.number().optional(),
  y: z.number().optional(),
  group: z.string().min(1).optional(),
});
export type TopologyNode = z.infer<typeof topologyNodeSchema>;

/** Một cạnh có hướng from → to (thượng nguồn → hạ nguồn với material). */
export const topologyEdgeSchema = z.object({
  id: z.string().min(1),
  from: z.string().min(1),
  to: z.string().min(1),
  kind: topologyEdgeKindSchema,
  /** Tag mang tín hiệu/khóa liên động (tùy chọn, phải tồn tại nếu khai). */
  viaTag: z.string().min(1).optional(),
  note: z.string().min(1).optional(),
});
export type TopologyEdge = z.infer<typeof topologyEdgeSchema>;

export const topologyFileSchema = z.object({
  schemaVersion: z.literal(1),
  nodes: z.array(topologyNodeSchema).default([]),
  edges: z.array(topologyEdgeSchema).default([]),
});
export type TopologyFile = z.infer<typeof topologyFileSchema>;

export const EMPTY_TOPOLOGY: TopologyFile = { schemaVersion: 1, nodes: [], edges: [] };

/** Bằng chứng của một cạnh gợi ý — người duyệt thấy nguồn gốc, không hộp đen. */
export const topologyEvidenceSchema = z.object({
  source: z.enum(['ce', 'link', 'name', 'sequence']),
  detail: z.string().min(1),
  /** Tham chiếu nguồn (vd id cause/effect C&E, observable link). */
  ref: z.string().min(1).optional(),
});
export type TopologyEvidence = z.infer<typeof topologyEvidenceSchema>;

export const topologySuggestionSchema = z.object({
  from: z.string().min(1),
  to: z.string().min(1),
  kind: topologyEdgeKindSchema,
  viaTag: z.string().min(1).optional(),
  confidence: z.enum(['high', 'medium', 'low']),
  evidence: z.array(topologyEvidenceSchema).min(1),
});
export type TopologySuggestion = z.infer<typeof topologySuggestionSchema>;

/** Tóm tắt thiết bị kèm topology (inspector/search không cần equipment đầy đủ). */
export const topologyEquipmentSummarySchema = z.object({
  id: z.string().min(1),
  model: z.string().min(1),
  controller: z.string().min(1).optional(),
});
export type TopologyEquipmentSummary = z.infer<typeof topologyEquipmentSummarySchema>;

export const topologyResponseSchema = z.object({
  /** Đường tương đối của file topology trong dự án. */
  path: z.string().min(1),
  exists: z.boolean(),
  /** Lý do trạng thái trống khi chưa có file (không phải lỗi). */
  reason: z.string().optional(),
  topology: topologyFileSchema,
  equipment: z.array(topologyEquipmentSummarySchema),
  diagnostics: z.array(diagnosticSchema),
  /** sha256 nội dung file hiện tại; null khi chưa có file. */
  etag: z.string().nullable(),
  summary: z.object({
    nodes: z.number().int().min(0),
    edges: z.number().int().min(0),
    errors: z.number().int().min(0),
    warnings: z.number().int().min(0),
  }),
});
export type TopologyResponse = Omit<z.infer<typeof topologyResponseSchema>, 'diagnostics'> & {
  diagnostics: Diagnostic[];
};

export const topologySaveBodySchema = z.object({
  topology: topologyFileSchema,
  /** Etag đã đọc; null = tạo mới (file chưa tồn tại). Lệch → 409. */
  etag: z.string().nullable(),
});
export type TopologySaveBody = z.infer<typeof topologySaveBodySchema>;

export const topologySuggestBodySchema = z
  .object({
    /** Bản nháp hiện tại để không gợi ý cạnh đã có trong nháp. */
    topology: topologyFileSchema.optional(),
  })
  .optional();
export type TopologySuggestBody = z.infer<typeof topologySuggestBodySchema>;
