// Tab YAML / Chạy & xem / Tham số hóa của builder (M6 §9.3, P6.3.4).
import type {
  BuilderDocumentDto,
  BuilderTestResponse,
  Diagnostic,
} from '@vcs/schemas';
import { t, type Lang } from '../i18n/index.js';
import type { RawRecord } from './builder-core.js';

export interface BuilderPanelsProps {
  lang: Lang;
  tab: 'yaml' | 'draft' | 'parameterize';
  doc: BuilderDocumentDto;
  test: RawRecord;
  readOnly: boolean;
  canEdit: boolean;
  canDraft: boolean;
  picker: BuilderTestResponse['picker'];
  onDocChange: (doc: BuilderDocumentDto) => void;
  onDiagnostics: (diagnostics: Diagnostic[]) => void;
}

export function BuilderPanels(props: BuilderPanelsProps) {
  return (
    <section className="mt-4 rounded border border-line p-4" data-testid={`builder-panel-${props.tab}`}>
      <h2 className="font-semibold">{t(props.lang, `verify.builder.tab.${props.tab}`)}</h2>
      <p className="text-muted">{props.doc.file}</p>
    </section>
  );
}
