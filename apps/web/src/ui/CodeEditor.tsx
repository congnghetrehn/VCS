// CodeEditor — @vcs/web (P6.0.4 §5.2): wrapper Monaco nạp lười
// (dynamic import, không vào bundle shell), tải lỗi → textarea
// fallback vẫn sửa được, không chặn người dùng.

import { useEffect, useRef, useState } from 'react';
import type * as monaco from 'monaco-editor';
import editorWorker from 'monaco-editor/editor/editor.worker.js?worker';
import { t, type Lang } from '../i18n/index.js';
import { useSimSnapshot } from '../store.js';

export interface CodeEditorProps {
  lang: Lang;
  value: string;
  onChange: (value: string) => void;
  language?: string;
  readOnly?: boolean;
  ariaLabel: string;
  height?: number;
}

export function CodeEditor(props: CodeEditorProps) {
  const theme = useSimSnapshot().theme;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  const onChangeRef = useRef(props.onChange);
  onChangeRef.current = props.onChange;
  const valueRef = useRef(props.value);
  valueRef.current = props.value;
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let disposed = false;
    let editor: monaco.editor.IStandaloneCodeEditor | null = null;
    let model: monaco.editor.ITextModel | null = null;
    void import('monaco-editor')
      .then((monaco) => {
        if (disposed || containerRef.current === null) return;
        (
          self as unknown as { MonacoEnvironment?: { getWorker: () => Worker } }
        ).MonacoEnvironment = { getWorker: () => new editorWorker() };
        model = monaco.editor.createModel(valueRef.current, props.language ?? 'plaintext');
        editor = monaco.editor.create(containerRef.current, {
          model,
          theme: theme === 'dark' ? 'vs-dark' : 'vs',
          minimap: { enabled: false },
          automaticLayout: true,
          fontSize: 13,
          tabSize: 2,
          readOnly: props.readOnly === true,
          ariaLabel: props.ariaLabel,
        });
        editorRef.current = editor;
        editor.onDidChangeModelContent(() => {
          onChangeRef.current(editor?.getValue() ?? '');
        });
        setReady(true);
      })
      .catch(() => {
        if (!disposed) setFailed(true);
      });
    return () => {
      disposed = true;
      editor?.dispose();
      model?.dispose();
      editorRef.current = null;
    };
    // Monaco tạo một lần; theme/language/readOnly áp lúc tạo (phase dùng
    // nó cần đổi động thì bổ sung effect riêng).
  }, []);

  // Đồng bộ giá trị từ ngoài khi khác nội dung editor (không vòng lặp).
  useEffect(() => {
    const editor = editorRef.current;
    if (editor !== null && editor.getValue() !== props.value) {
      editor.setValue(props.value);
    }
  }, [props.value]);

  if (failed) {
    return (
      <div data-testid="code-editor-fallback">
        <p className="text-sm text-muted">{t(props.lang, 'ui.editor.fallback')}</p>
        <textarea
          aria-label={props.ariaLabel}
          className="mt-1 w-full rounded border border-line bg-surface px-2 py-2 font-mono"
          style={{ height: props.height ?? 320 }}
          value={props.value}
          readOnly={props.readOnly === true}
          onChange={(e) => {
            props.onChange(e.target.value);
          }}
        />
      </div>
    );
  }
  return (
    <div data-testid="code-editor">
      {!ready && (
        <p role="status" className="text-sm text-muted">
          {t(props.lang, 'ui.editor.loading')}
        </p>
      )}
      <div
        ref={containerRef}
        role="textbox"
        aria-label={props.ariaLabel}
        aria-multiline="true"
        className="overflow-hidden rounded border border-line"
        style={{ height: props.height ?? 320 }}
      />
    </div>
  );
}
