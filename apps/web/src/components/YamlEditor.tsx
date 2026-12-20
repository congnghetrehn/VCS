// YAML editor (P3.8, M3 §11.2, B75): Monaco + validate qua server
// (debounce 600 ms, POST /api/v1/ce/validate — web không import
// `@vcs/testing` nên biểu thức chỉ kiểm ở server) + gợi ý tên tag /
// thiết bị. Monaco nạp lười như PlcEditor; tải lỗi → textarea fallback
// (vẫn validate + hiện diagnostics, không chặn sửa).

import { useEffect, useRef, useState } from 'react';
import type * as monaco from 'monaco-editor';
import editorWorker from 'monaco-editor/editor/editor.worker.js?worker';
import type { Diagnostic } from '@vcs/schemas';
import { CeApiError, createCeClient } from '../api/ce.js';
import { useSimSnapshot } from '../store.js';
import { t, type Lang } from '../i18n/index.js';

const ceClient = createCeClient();

/** Debounce validate sau lần sửa cuối (ms). */
export const YAML_VALIDATE_DEBOUNCE_MS = 600;

export function YamlEditor({
  lang,
  kind,
  value,
  onChange,
  completionWords,
}: {
  lang: Lang;
  kind: 'test' | 'bindings';
  value: string;
  onChange: (value: string) => void;
  /** Từ gợi ý completion (tên tag, id thiết bị…). */
  completionWords?: string[];
}) {
  const theme = useSimSnapshot().theme;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const valueRef = useRef(value);
  valueRef.current = value;
  const wordsRef = useRef(completionWords ?? []);
  wordsRef.current = completionWords ?? [];
  const [failed, setFailed] = useState(false);
  const [diagnostics, setDiagnostics] = useState<Diagnostic[] | null>(null);
  const [validateError, setValidateError] = useState<string | null>(null);
  const [validating, setValidating] = useState(false);

  useEffect(() => {
    let disposed = false;
    let editor: monaco.editor.IStandaloneCodeEditor | null = null;
    let model: monaco.editor.ITextModel | null = null;
    let disposable: monaco.IDisposable | null = null;
    void import('monaco-editor')
      .then((monaco) => {
        if (disposed || containerRef.current === null) return;
        (self as unknown as { MonacoEnvironment?: { getWorker: () => Worker } }).MonacoEnvironment = {
          getWorker: () => new editorWorker(),
        };
        model = monaco.editor.createModel(valueRef.current, 'yaml');
        editor = monaco.editor.create(containerRef.current, {
          model,
          theme: theme === 'dark' ? 'vs-dark' : 'vs',
          minimap: { enabled: false },
          automaticLayout: true,
          fontSize: 13,
          tabSize: 2,
        });
        editorRef.current = editor;
        editor.onDidChangeModelContent(() => {
          onChangeRef.current(editor?.getValue() ?? '');
        });
        disposable = monaco.languages.registerCompletionItemProvider('yaml', {
          provideCompletionItems: (m, position) => {
            const word = m.getWordUntilPosition(position);
            const range = {
              startLineNumber: position.lineNumber,
              endLineNumber: position.lineNumber,
              startColumn: word.startColumn,
              endColumn: word.endColumn,
            };
            return {
              suggestions: wordsRef.current.map((w) => ({
                label: w,
                kind: monaco.languages.CompletionItemKind.Field,
                insertText: w,
                range,
              })),
            };
          },
        });
      })
      .catch(() => {
        if (!disposed) setFailed(true);
      });
    return () => {
      disposed = true;
      disposable?.dispose();
      editor?.dispose();
      model?.dispose();
      editorRef.current = null;
    };
    // Tạo editor đúng 1 lần (value/theme đổi xử lý ở effect dưới).
  }, []);

  // Đổi value từ ngoài: đặt lại nội dung (chỉ khi khác — tránh vòng echo).
  useEffect(() => {
    const editor = editorRef.current;
    if (editor !== null && editor.getValue() !== value) {
      editor.setValue(value);
    }
  }, [value]);

  // Đổi theme.
  useEffect(() => {
    const editor = editorRef.current;
    if (editor !== null) {
      void import('monaco-editor').then((monaco) => {
        monaco.editor.setTheme(theme === 'dark' ? 'vs-dark' : 'vs');
      });
    }
  }, [theme]);

  // Validate qua server, debounce sau lần sửa cuối (B75).
  useEffect(() => {
    if (value.trim() === '') {
      setDiagnostics(null);
      setValidateError(null);
      return;
    }
    setValidating(true);
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const res = await ceClient.validateCe(kind, value);
          setDiagnostics(res.diagnostics);
          setValidateError(null);
        } catch (err) {
          setDiagnostics(null);
          setValidateError(err instanceof CeApiError ? err.message : String(err));
        } finally {
          setValidating(false);
        }
      })();
    }, YAML_VALIDATE_DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [value, kind]);

  const errorDiagnostics =
    diagnostics === null ? [] : diagnostics.filter((d) => d.severity === 'error');
  const hasErrors = errorDiagnostics.length > 0;

  return (
    <div data-testid="yaml-editor">
      {failed ? (
        <textarea
          data-testid="yaml-fallback"
          value={value}
          onChange={(e) => {
            onChange(e.target.value);
          }}
          rows={12}
          className="w-full font-mono text-sm border"
        />
      ) : (
        <div
          ref={containerRef}
          className="min-h-[240px] flex-1 border border-gray-300 dark:border-gray-700"
          data-testid="yaml-monaco"
        />
      )}
      <p data-testid="yaml-diagnostics" aria-live="polite">
        {validating
          ? t(lang, 'yaml.validating')
          : validateError !== null
            ? `${t(lang, 'yaml.invalid')}: ${validateError}`
            : diagnostics === null
              ? t(lang, 'yaml.hint')
              : diagnostics.length === 0
                ? t(lang, 'yaml.valid')
                : `${t(lang, 'yaml.invalid')}: ${diagnostics.map((d) => `${d.code}: ${d.message}`).join(' | ')}`}
      </p>
      {hasErrors && (
        <ul>
          {errorDiagnostics.map((d, i) => (
            <li key={i} className="text-red-700 dark:text-red-400">
              {d.code}: {d.message}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
