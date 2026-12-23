// Banner alarm toàn shell — @vcs/web (P6.4.2 Q1=A): hiện khi có
// active-unack (đếm + alarm ưu tiên cao nhất + liên kết AlarmList),
// đóng tạm theo chữ ký tập unack — alarm mới xuất hiện lại hiện.
// Trạng thái kèm chữ + biểu tượng, không chỉ màu.
import { useEffect, useState } from 'react';
import { fetchAlarms, type AlarmSnapshot } from '../api/alarms.js';
import { t, type Lang } from '../i18n/index.js';
import { Alert } from '../ui/Alert.js';
import { Button } from '../ui/Button.js';
import { bannerAlarm, bannerSignature } from '../views/alarm-list-core.js';

export function AlarmBanner({
  lang,
  projectId,
  pathname,
  navigate,
}: {
  lang: Lang;
  projectId: string | null;
  pathname: string;
  navigate: (url: string) => void;
}) {
  const [snap, setSnap] = useState<AlarmSnapshot | null>(null);
  const [dismissed, setDismissed] = useState('');
  const onAlarmPage = pathname.endsWith('/hmi/alarms');

  useEffect(() => {
    if (projectId === null) return;
    let alive = true;
    const load = async (): Promise<void> => {
      try {
        const next = await fetchAlarms();
        if (alive) setSnap(next);
      } catch {
        // Mất API: banner kết nối của shell đã lộ; không bịa trạng thái.
      }
    };
    void load();
    const timer = setInterval(() => { void load(); }, 2000);
    return () => { alive = false; clearInterval(timer); };
  }, [projectId]);

  if (projectId === null || onAlarmPage || snap === null) return null;
  const top = bannerAlarm(snap.alarms);
  if (top === null) return null;
  const signature = bannerSignature(snap.alarms);
  if (signature === dismissed) return null;

  return (
    <div className="px-4 pt-3">
      <Alert level="error" lang={lang} testId="alarm-banner">
        <span aria-hidden="true">▲ </span>
        <strong>{t(lang, 'alarm.banner.title')}</strong>: {snap.counts.activeUnack}{' '}
        {t(lang, 'alarm.banner.more')} · {top.id} [{top.class}/P{top.priority}]{' '}
        {top.message[lang]} · active-unack
        <span className="ml-2 inline-flex gap-1">
          <Button
            data-testid="alarm-banner-open"
            onClick={() => { navigate(`/p/${projectId}/hmi/alarms`); }}
          >
            {t(lang, 'alarm.banner.open')}
          </Button>
          <Button
            data-testid="alarm-banner-dismiss"
            onClick={() => { setDismissed(signature); }}
          >
            {t(lang, 'alarm.banner.dismiss')}
          </Button>
        </span>
      </Alert>
    </div>
  );
}
