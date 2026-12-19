import { useEffect, useMemo, useState } from 'react';
import { create } from 'zustand';
import { FocusZone } from '@/os/focus';
import { useOs } from '@/os/store';
import { useApps } from '@/os/apps';
import { ListRow } from '@/ui';
import { AppMark } from './AppWord';
import { Keyboard } from './Keyboard';
import { search, type Group, type Result } from './searchIndex';
import s from './search.module.css';

/** Query survives leaving search (launching an app, BACK returns here with the same results). */
const useQuery = create<{ q: string }>(() => ({ q: '' }));
const setQ = (fn: (q: string) => string) => useQuery.setState((st) => ({ q: fn(st.q).slice(0, 40) }));

/** The plain type word on the right of each result. */
const TYPE: Record<Group, string> = {
  apps: 'App',
  projector: 'Projector',
  places: 'Shortcut',
  settings: 'Setting',
  themes: 'Theme',
  get: 'Play Store',
  web: 'Search',
};

function meta(r: Result) {
  if (r.group === 'themes' && r.action === 'On') return 'In use';
  return TYPE[r.group];
}

function ResultArt({ r }: { r: Result }) {
  if (r.app) return <AppMark app={r.app} dim={r.group === 'get'} />;
  if (r.swatch) return <span className={s.swatch} style={{ background: r.swatch }} />;
  const Icon = r.icon!;
  return (
    <span className={s.glyph}>
      <Icon size={22} strokeWidth={2} aria-hidden />
    </span>
  );
}

function ResultRow({ r, autoFocus }: { r: Result; autoFocus?: boolean }) {
  const detail = r.group === 'apps' ? undefined : r.detail;
  return (
    <ListRow
      focusId={'search-' + r.id}
      autoFocus={autoFocus}
      className={r.group === 'get' ? s.resultMissing : undefined}
      label={
        <span className={s.resultLabel}>
          <ResultArt r={r} />
          <span className={s.resultText}>
            <span className={s.resultTitle}>{r.title}</span>
            {detail && <span className={s.resultDetail}>{detail}</span>}
          </span>
        </span>
      }
      meta={meta(r)}
      aria-label={r.title + (detail ? ', ' + detail : '')}
      onSelect={r.run}
    />
  );
}

export default function SearchScreen() {
  const param = useOs((st) => st.route.params.q);
  const deviceName = useOs((st) => st.profile.deviceName);
  const theme = useOs((st) => st.settings.theme);
  const recents = useOs((st) => st.recents);
  const deepQ = param !== undefined && param !== '';
  useState(() => {
    if (param !== undefined) useQuery.setState({ q: param });
    return 0;
  });
  const q = useQuery((st) => st.q);
  const { apps } = useApps();

  useEffect(() => {
    if (param !== undefined) useQuery.setState({ q: param });
  }, [param]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key.length === 1 && /[a-z0-9 ]/i.test(e.key)) {
        e.preventDefault();
        const ch = e.key.toLowerCase();
        setQ((v) => (ch === ' ' && (!v || v.endsWith(' ')) ? v : v + ch));
      } else if (e.key === 'Backspace' && useQuery.getState().q) {
        e.preventDefault();
        setQ((v) => v.slice(0, -1));
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  // theme/recents are read inside search(); listing them keeps results fresh when they change
  const { sections, count } = useMemo(() => search(q, apps, deviceName), [q, apps, deviceName, theme, recents]);
  const trimmed = q.trim();
  const firstResultId = sections.find((sec) => sec.results.length > 0)?.results[0]?.id;

  return (
    <div className={s.screen}>
      <div className={s.field} aria-live="polite">
        {q ? <span className={s.query}>{q}</span> : null}
        <span className={s.caret} aria-hidden />
        {!q && <span className={s.placeholder}>Search apps and settings</span>}
      </div>

      <section className={s.left}>
        <Keyboard
          autoFocus={!deepQ}
          onChar={(c) => setQ((v) => (c === ' ' && (!v || v.endsWith(' ')) ? v : v + c))}
          onDelete={() => setQ((v) => v.slice(0, -1))}
          onClear={() => setQ(() => '')}
        />
        <p className={s.hint}>You can also type on a keyboard.</p>
      </section>

      <FocusZone id="search-results" scroll="y" scrollPad={56} className={s.results} aria-label="Results">
        {trimmed && !count && (
          <div className={s.empty}>
            <h2>Nothing matches “{trimmed}”</h2>
            <p>Check the spelling, or search somewhere else.</p>
          </div>
        )}
        {trimmed
          ? sections.map((sec) =>
              sec.results.length ? (
                <div key={sec.title} className={s.list} aria-label={sec.title}>
                  {sec.results.map((r) => (
                    <ResultRow key={r.id} r={r} autoFocus={deepQ && r.id === firstResultId} />
                  ))}
                </div>
              ) : null,
            )
          : sections.map((sec) =>
              sec.results.length ? (
                <div key={sec.title} className={s.section}>
                  <h3 className={s.sectionTitle}>{sec.title}</h3>
                  <div className={s.list}>
                    {sec.results.map((r) => (
                      <ResultRow key={r.id} r={r} autoFocus={deepQ && r.id === firstResultId} />
                    ))}
                  </div>
                </div>
              ) : null,
            )}
      </FocusZone>
    </div>
  );
}
