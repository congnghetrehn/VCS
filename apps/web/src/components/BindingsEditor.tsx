// Bindings editor (P3.8, M3 §11.2, B72/B73): sửa bindings.yaml bằng tay,
// validate qua server, lưu (400 khi sai schema — không ghi), gợi ý +
// áp dụng (chỉ các gợi ý đã chấp nhận), thử khởi động thiết bị trên host
// dùng một lần (B73 — chỉ kiểm tra "motor chạy được").

import { useEffect, useState } from 'react';
import { CeApiError, createCeClient, type CeSuggestionsWire } from '../api/ce.js';
import { useSimSnapshot } from '../store.js';
import { t, type Lang } from '../i18n/index.js';
import { YamlEditor } from './YamlEditor.js';
import { Button } from '../ui/Button.js';
import { useDirtyGuard } from '../router/router-react.js';

const ceClient = createCeClient();

export function BindingsEditor({ lang }: { lang: Lang }) {
  const tagNames = useSimSnapshot().defs.map((d) => d.name);
  const [yaml, setYaml] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<CeSuggestionsWire | null>(null);
  const [tryEquipment, setTryEquipment] = useState('FN01');
  const [tryResult, setTryResult] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Chưa nạp xong bindings.yaml thì cấm validate/lưu: yaml rỗng gửi đi
  // bị server từ chối 'body không hợp lệ' (race gate P6.3.3, e2e B72).
  const [loaded, setLoaded] = useState(false);
  // Bản bindings.yaml đã nạp/lưu gần nhất — dirty guard (OQ-712) so
  // nội dung đang sửa với bản này.
  const [savedYaml, setSavedYaml] = useState('');

  useEffect(() => {
    let cancelled = false;
    async function loadBindings(): Promise<void> {
      try {
        const res = await ceClient.getBindings();
        if (!cancelled) {
          setYaml(res.yaml);
          setSavedYaml(res.yaml);
          setLoaded(true);
        }
      } catch {
        if (!cancelled) {
          setYaml('');
          setLoaded(true);
        }
      }
    }
    void loadBindings();
    return () => {
      cancelled = true;
    };
  }, []);

  useDirtyGuard('ce-bindings', loaded && yaml !== savedYaml);

  async function validate() {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const res = await ceClient.validateCe('bindings', yaml);
      setMessage(
        res.ok
          ? t(lang, 'ce.bindingsValid')
          : res.diagnostics.map((d) => `${d.code}: ${d.message}`).join('\n'),
      );
    } catch (err) {
      setError(err instanceof CeApiError ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await ceClient.saveBindings(yaml);
      setSavedYaml(yaml);
      setMessage(t(lang, 'ce.bindingsSaved'));
    } catch (err) {
      setError(
        err instanceof CeApiError
          ? err.diagnostics !== undefined
            ? err.diagnostics.map((d) => `${d.code}: ${d.message}`).join('\n')
            : err.message
          : String(err),
      );
    } finally {
      setBusy(false);
    }
  }

  async function suggest() {
    setBusy(true);
    setError(null);
    try {
      const res = await ceClient.getSuggest();
      setSuggestions(res.suggestions);
    } catch (err) {
      setError(err instanceof CeApiError ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function apply() {
    setBusy(true);
    setError(null);
    try {
      const res = await ceClient.applyBindings();
      setYaml(res.yaml);
      // Apply đã ghi tests/bindings.yaml xuống đĩa (gate P6.7.6 vòng
      // 1): cập nhật bản đã lưu, không thì dirty guard báo oan.
      setSavedYaml(res.yaml);
      setMessage(`${t(lang, 'ce.applied')}: ${res.accepted.join(', ') || '—'}`);
    } catch (err) {
      setError(err instanceof CeApiError ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function tryStart() {
    setBusy(true);
    setError(null);
    setTryResult(null);
    try {
      const res = await ceClient.tryEquipment(tryEquipment);
      setTryResult(`${res.status} (${String(res.wallMs)} ms)${res.detail !== undefined ? ` — ${res.detail}` : ''}`);
    } catch (err) {
      setError(err instanceof CeApiError ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  const suggestCount =
    suggestions === null
      ? 0
      : Object.keys(suggestions.causes).length +
        Object.keys(suggestions.effects).length +
        Object.values(suggestions.equipment).reduce((n, per) => n + Object.keys(per).length, 0);

  return (
    <div className="border-t pt-2" data-testid="bindings-editor">
      <h3 className="font-bold">{t(lang, 'ce.bindings')}</h3>
      <p className="text-muted">{t(lang, 'ce.bindingsHint')}</p>
      <YamlEditor lang={lang} kind="bindings" value={yaml} onChange={setYaml} completionWords={tagNames} />
      <div>
        <Button data-testid="bindings-validate" disabled={busy || !loaded} onClick={() => { void validate(); }}>
          {t(lang, 'ce.validate')}
        </Button>
        <Button variant="primary" data-testid="bindings-save" disabled={busy || !loaded} onClick={() => { void save(); }}>
          {t(lang, 'ce.save')}
        </Button>
        <Button variant="ghost" data-testid="bindings-suggest" disabled={busy} onClick={() => { void suggest(); }}>
          {t(lang, 'ce.suggest')}
        </Button>
        <Button data-testid="bindings-apply" disabled={busy} onClick={() => { void apply(); }}>
          {t(lang, 'ce.apply')}
        </Button>
      </div>
      {suggestions !== null && (
        <p data-testid="bindings-suggest-count">
          {t(lang, 'ce.suggestCount')}: {String(suggestCount)}
        </p>
      )}
      <div>
        <label>
          {t(lang, 'ce.tryEquipment')}
          <input
            data-testid="bindings-try-equipment"
            value={tryEquipment}
            onChange={(e) => {
              setTryEquipment(e.target.value);
            }}
          />
        </label>
        <Button variant="ghost" data-testid="bindings-try" disabled={busy} onClick={() => { void tryStart(); }}>
          {t(lang, 'ce.try')}
        </Button>
        {tryResult !== null && <p data-testid="bindings-try-result">{tryResult}</p>}
      </div>
      {message !== null && <p className="text-ok">{message}</p>}
      {error !== null && (
        <p className="text-err" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
