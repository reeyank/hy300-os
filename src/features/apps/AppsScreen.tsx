import clsx from 'clsx';
import { Search } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { FocusZone, focusFirst } from '@/os/focus';
import { useOs } from '@/os/store';
import { isNative } from '@/os/bridge';
import { ListRow } from '@/ui';
import {
  CATALOG,
  CATEGORY_LABELS,
  CATEGORY_ORDER,
  catalogFor,
  entryFor,
  missingCatalog,
  useApps,
  type AppCategory,
  type AppEntry,
  type CatalogEntry,
} from '@/os/apps';
import { AppMark, AppWord } from './AppWord';
import { AppMenu, openTarget, type MenuTarget } from './AppMenu';
import { isFavoriteIn } from './favorites';
import { ago, lastUsed } from './ago';
import { useWindow } from './useWindow';
import s from './apps.module.css';

type Cat = 'all' | AppCategory | 'get';
const CATS: Cat[] = ['all', ...CATEGORY_ORDER, 'get'];
const CAT_LABEL: Record<Cat, string> = { all: 'All apps', ...CATEGORY_LABELS, get: 'Get more' };

const COLS = 3;
const LEAD_ROW_H = 64;
const LEAD_GAP = 4;
const HEAD_H = 60;
const ROW_H = 52;

type Block =
  | { kind: 'lead'; key: string; h: number }
  | { kind: 'note'; key: string; h: number; title: string; body: string }
  | { kind: 'head'; key: string; h: number; title: string; meta?: string }
  | { kind: 'row'; key: string; h: number; items: MenuTarget[] };

/** Browser preview only: ?preview=empty | many (via #/apps?preview=many) to check the empty and long-list states. */
function previewApps(apps: AppEntry[], preview: string | undefined): AppEntry[] {
  if (isNative || !preview) return apps;
  if (preview === 'empty') return [];
  if (preview === 'many') {
    const extra = Array.from({ length: 48 }, (_, i): AppEntry => ({
      id: 'preview.sample' + i,
      label: 'Sample app ' + String(i + 1).padStart(2, '0'),
      category: i % 3 ? 'tools' : 'play',
      isSystem: false,
      isTv: true,
    }));
    return [...apps, ...extra];
  }
  return apps;
}

function rows(items: MenuTarget[], prefix: string): Block[] {
  const out: Block[] = [];
  for (let i = 0; i < items.length; i += COLS) out.push({ kind: 'row', key: prefix + i, h: ROW_H, items: items.slice(i, i + COLS) });
  return out;
}

export default function AppsScreen() {
  const params = useOs((st) => st.route.params);
  const deviceName = useOs((st) => st.profile.deviceName);
  const favorites = useOs((st) => st.favorites);
  const recents = useOs((st) => st.recents);
  const navigate = useOs((st) => st.navigate);
  const { apps: installed, loaded } = useApps();
  const apps = useMemo(() => previewApps(installed, params.preview), [installed, params.preview]);
  const [cat, setCat] = useState<Cat>(() => (CATS.includes(params.category as Cat) ? (params.category as Cat) : 'all'));
  const [menu, setMenu] = useState<MenuTarget | null>(null);
  const scrollRef = useRef<HTMLElement>(null);

  const missing = useMemo(() => missingCatalog(apps), [apps]);
  const lead = useMemo(
    () =>
      CATALOG.filter((c) => c.featured).map((c): MenuTarget => {
        const app = apps.find((a) => a.catalogId === c.id);
        return { app: app ?? entryFor(c), installed: !!app, catalog: c };
      }),
    [apps],
  );
  const counts = useMemo(() => {
    const n: Record<Cat, number> = { all: apps.length, watch: 0, listen: 0, play: 0, tools: 0, system: 0, get: missing.length };
    for (const a of apps) n[a.category]++;
    return n;
  }, [apps, missing]);
  const rail = CATS.filter((c) => c === 'all' || counts[c] > 0);
  const active: Cat = rail.includes(cat) ? cat : 'all';

  const blocks = useMemo(() => {
    const out: Block[] = [];
    const showLead = active === 'all' || active === 'watch';
    const leadIds = new Set(showLead ? lead.map((f) => f.catalog!.id) : []);
    const target = (a: AppEntry): MenuTarget => ({ app: a, installed: true, catalog: a.catalogId ? catalogFor(a.id) : undefined });
    const getTargets = (list: CatalogEntry[]) => list.filter((c) => !leadIds.has(c.id)).map((c): MenuTarget => ({ app: entryFor(c), installed: false, catalog: c }));
    if (loaded && apps.length === 0 && active === 'all') {
      out.push({ kind: 'note', key: 'empty', h: 104, title: 'No apps on ' + deviceName + ' yet', body: 'Pick one to get it from the Play Store.' });
    }
    if (showLead) out.push({ kind: 'lead', key: 'lead', h: lead.length * (LEAD_ROW_H + LEAD_GAP) + 20 });
    if (active === 'get') {
      out.push(...rows(getTargets(missing), 'get'));
      return out;
    }
    const groups = active === 'all' ? CATEGORY_ORDER : [active];
    for (const g of groups) {
      const list = apps.filter((a) => a.category === g && !(a.catalogId && leadIds.has(a.catalogId))).map(target);
      if (!list.length) continue;
      if (active === 'all') out.push({ kind: 'head', key: 'h-' + g, h: HEAD_H, title: CATEGORY_LABELS[g], meta: String(list.length) });
      out.push(...rows(list, g));
    }
    if (active === 'all' && missing.length) {
      const get = getTargets(missing).slice(0, 9);
      if (get.length) {
        out.push({ kind: 'head', key: 'h-get', h: HEAD_H, title: 'Not installed', meta: 'Opens the Play Store' });
        out.push(...rows(get, 'getall'));
      }
    }
    return out;
  }, [active, apps, lead, missing, loaded, deviceName]);

  const { visible, total } = useWindow(scrollRef, blocks, active);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, [active]);

  const pick = (c: Cat) => {
    if (c !== active) setCat(c);
  };
  const enter = (c: Cat) => {
    pick(c);
    requestAnimationFrame(() => scrollRef.current && focusFirst(scrollRef.current));
  };
  const firstFocus = blocks.find((b) => b.kind === 'lead' || b.kind === 'row');
  const firstId = firstFocus?.kind === 'lead' ? 'apps-lead-' + lead[0]?.catalog?.id : firstFocus?.kind === 'row' ? 'apps-app-' + firstFocus.items[0].app.id : undefined;

  const leadMeta = (t: MenuTarget) => {
    if (!t.installed) return 'Not installed';
    const at = lastUsed(recents, t.app);
    return at ? ago(at) : undefined;
  };

  return (
    <div className={s.screen}>
      <aside className={s.rail}>
        <h1 className={s.title}>Apps</h1>
        <p className={s.sub}>{loaded ? apps.length + (apps.length === 1 ? ' app on ' : ' apps on ') + deviceName : ' '}</p>
        <FocusZone id="apps-rail" as="nav" className={s.railList} aria-label="Categories">
          <ListRow focusId="apps-search" icon={Search} label="Search" className={clsx(s.cat, s.catSearch)} onSelect={() => navigate('search')} />
          {rail.map((c, i) => (
            <ListRow
              key={c}
              focusId={'apps-cat-' + c}
              label={CAT_LABEL[c]}
              meta={counts[c]}
              className={clsx(s.cat, c === active ? s.catActive : s.catIdle)}
              aria-pressed={c === active}
              onFocus={() => pick(c)}
              onSelect={() => enter(c)}
              nav={i === rail.length - 1 ? { down: 'dock-apps' } : undefined}
            />
          ))}
        </FocusZone>
        <p className={s.hint}>Press Menu on an app to add it to Home.</p>
      </aside>

      <FocusZone id="apps-content" scroll="y" scrollPad={60} className={s.content} ref={scrollRef} aria-label={CAT_LABEL[active]}>
        <div className={s.canvas} style={{ height: total }}>
          {visible.map(({ block: b, top }) => (
            <div key={b.key} className={s.block} style={{ top, height: b.h }}>
              {b.kind === 'lead' && (
                <div className={s.lead}>
                  {lead.map((t) => {
                    const id = 'apps-lead-' + t.catalog!.id;
                    return (
                      <ListRow
                        key={id}
                        focusId={id}
                        autoFocus={firstId === id}
                        size="lg"
                        className={clsx(s.leadRow, !t.installed && s.leadMissing)}
                        label={
                          <span className={s.leadLabel}>
                            <AppMark app={t.app} size="lg" dim={!t.installed} />
                            {t.app.label}
                          </span>
                        }
                        meta={leadMeta(t)}
                        aria-label={t.installed ? 'Open ' + t.app.label : 'Get ' + t.app.label + ' from the Play Store'}
                        onSelect={() => void openTarget(t)}
                        onMenu={() => setMenu(t)}
                      />
                    );
                  })}
                </div>
              )}
              {b.kind === 'note' && (
                <div className={s.note}>
                  <h2>{b.title}</h2>
                  <p>{b.body}</p>
                </div>
              )}
              {b.kind === 'head' && (
                <div className={s.head}>
                  <h2>{b.title}</h2>
                  {b.meta && <span>{b.meta}</span>}
                </div>
              )}
              {b.kind === 'row' && (
                <div className={s.cols}>
                  {b.items.map((t) => {
                    const id = 'apps-app-' + t.app.id;
                    return (
                      <AppWord
                        key={t.app.id}
                        focusId={id}
                        autoFocus={id === firstId}
                        app={t.app}
                        missing={!t.installed}
                        favorite={isFavoriteIn(favorites, t.app)}
                        onSelect={() => void openTarget(t)}
                        onMenu={() => setMenu(t)}
                      />
                    );
                  })}
                </div>
              )}
            </div>
          ))}
        </div>
      </FocusZone>

      <AppMenu target={menu} onClose={() => setMenu(null)} />
    </div>
  );
}
