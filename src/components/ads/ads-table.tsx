"use client";

import { Fragment, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ChevronDown, Info, RotateCcw, SlidersHorizontal } from "lucide-react";
import { ChangeDelta } from "@/components/ads/change-delta";
import { SourceBadge } from "@/components/mb/num";
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { IconButton } from "@/components/ui/icon-button";
import { Select } from "@/components/ui/input";
import { Table } from "@/components/ui/table";
import { Tap } from "@/components/ui/tap";
import { EmptyState } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { missingRateText } from "@/core/missing-currencies";
import { MARKETS, MARKET_AR } from "@/core/naming";
import { COLUMNS, DEFAULT_COLUMNS, filterTree, filtersActive, sectionsOf, type ColumnDef, type ColumnKey, type Filters } from "@/core/ads-table";
import { GROUP_STATE_AR, VERDICT_AR, GROUP_TONE, VERDICT_TONE, type Tone } from "@/core/video-verdict";
import type { VerdictSnap } from "@/core/verdict-snapshot";
import { costTone } from "@/core/numbers";
import { fmt } from "@/lib/format";
import { GLOSSARY, SOURCE_HINT, type TermKey } from "@/lib/glossary";
import type { AdsTableData, TableRow } from "@/lib/ads-table";
import { cn } from "@/lib/utils";
import { Pill } from "@/components/ui/pill";
import { productVerdict } from "@/core/verdict";
import { safeFetch } from "@/lib/call";
import { useRouter } from "next/navigation";
import { STATUS_LABEL, StatusChip } from "./status-chip";

const DEF = new Map(COLUMNS.map((c) => [c.key, c]));
const WIDTH: Partial<Record<ColumnKey, string>> = { name: "min-w-[9rem] max-w-[12rem] md:min-w-[15rem] md:max-w-[19rem]", verdict: "min-w-[8rem] max-w-[10rem] whitespace-normal", product: "min-w-[7rem]", spendTY: "min-w-[8rem]", costPerOrder: "min-w-[7.5rem]", profit: "min-w-[6.5rem]" };
const TONE = { ok: "text-ok", warn: "text-warn", danger: "text-danger" } as const;

/** Writes the filters into the address (so Back, a refresh and a shared link keep them) without asking the server again. */
function writeFilters(f: Filters) {
  const q = new URLSearchParams(window.location.search);
  for (const [k, v] of Object.entries({ product: f.product, page: f.page, market: f.market, kind: f.kind && f.kind !== "all" ? f.kind : null, status: f.status, scope: f.archive ? "archive" : null })) (v ? q.set(k, v) : q.delete(k));
  window.history.replaceState(null, "", `${window.location.pathname}${q.size ? `?${q}` : ""}`);
}

function Thumb({ code }: { code: string }) {
  const [bad, setBad] = useState(false);
  if (bad) return null;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={`/api/creatives/${encodeURIComponent(code)}/thumb/1`} alt="" loading="lazy" onError={() => setBad(true)} className="size-8 shrink-0 rounded-md bg-surface-2 object-cover" />;
}

/** The owner's colours, by role (tokens only): green = succeeded, orange = wronged, red = failed. The word is always beside the dot. */
const DOT: Record<Tone, string> = { ok: "bg-ok", wronged: "bg-warn", bad: "bg-danger" };
const WORD: Record<Tone, string> = { ok: "text-ok", wronged: "text-warn", bad: "text-danger" };
function VerdictWord({ tone, word }: { tone: Tone; word: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap text-sm font-bold", WORD[tone])}>
      <span aria-hidden className={cn("inline-block size-2.5 shrink-0 rounded-full", DOT[tone])} />
      {word}
    </span>
  );
}

/** One cell of the table. Numbers read the row's own metrics; «قارن» puts the window before's change under each. */
function Cell({ def, row, compare, target, snap }: { def: ColumnDef; row: TableRow; compare: boolean; target: number | null; snap?: VerdictSnap }) {
  const dash = <span className="text-fg-muted">—</span>;
  if (def.metric) {
    const v = row.m[def.metric];
    const tone = def.key === "costPerOrder" ? costTone(v, target, row.breakeven) : undefined;
    return (
      <div className="flex flex-col gap-0.5">
        <span dir="ltr" className={cn("tabular-nums font-semibold", tone ? TONE[tone] : "text-fg")}>{v === null ? "—" : fmt(v, def.unit)}</span>
        {compare ? <ChangeDelta now={v} base={row.prev[def.metric]} good={def.good} /> : null}
      </div>
    );
  }
  switch (def.key) {
    case "verdict": {
      // D339: two levels, each judged by its own rule, on the row itself — the group (running green · stopped red) and the video-ad under it (success green · wronged orange · failed red) with its share of the group's spend
      const ad = row.level === "ad" ? snap?.ads[row.id] : undefined;
      if (ad) {
        return (
          <div className="flex flex-col gap-0.5">
            {ad.v ? <VerdictWord tone={VERDICT_TONE[ad.v]} word={VERDICT_AR[ad.v]} /> : <span className="text-fg-muted">بلا حكم</span>}
            <span className="text-sm text-fg-muted">{ad.sh === null ? "حصته —" : `حصته ${ad.sh}% من صرف المجموعة`}</span>
            {ad.st ? <span className="text-sm font-bold text-danger">رح ينوقّف</span> : null}
          </div>
        );
      }
      const group = row.level === "adset" ? snap?.groups[row.id] : undefined;
      if (group) return <VerdictWord tone={GROUP_TONE[group.s]} word={GROUP_STATE_AR[group.s]} />;
      // the campaign: the cost of a real order against the owner's target and break-even — shown, never decided here. An ad set or an ad with no verdict kept says nothing (no «ناقص…» on every row).
      if (row.level !== "campaign") return dash;
      // D231: a campaign that is not for sales (hiring, followers…) is not judged by the cost of an order
      if (row.notSales) return dash;
      const v = productVerdict(row.m.costPerOrder, target, row.breakeven);
      if (v.key === "norule") return <span className="text-sm text-fg-muted">{row.product ? `ناقص نقطة التعادل لـ«${row.product.name}»` : "ناقص نقطة التعادل (وما انعرف المنتج)"}</span>;
      return <Pill tone={v.tone}>{v.label}</Pill>;
    }
    case "product":
      return row.product ? <span className="block truncate text-fg" title={row.product.code}>{row.product.name}</span> : dash;
    case "page":
      return row.pages.length ? <span dir="ltr" className="tabular-nums text-fg">{row.pages.join(" · ")}</span> : dash;
    case "status":
      return <StatusChip status={row.status} />;
    case "days":
      return row.days === null ? dash : <span dir="ltr" className="tabular-nums text-fg">{row.days}</span>;
    case "budget":
      return row.budget === undefined ? dash : <span dir="ltr" className="tabular-nums text-fg">{fmt(row.budget, "$", 0)}</span>;
    case "spendTY":
      return (
        <div className="flex flex-col gap-0.5">
          <span dir="ltr" className="tabular-nums text-fg">
            <span className="font-semibold">{row.spendToday === null ? "—" : fmt(row.spendToday, "$")}</span>
            <span className="text-fg-muted"> / {row.spendYesterday === null ? "—" : fmt(row.spendYesterday, "$")}</span>
          </span>
          {compare ? <ChangeDelta now={row.spendToday} base={row.spendYesterday} good="none" /> : null}
        </div>
      );
    case "adsCount":
      return row.adsCount === null ? dash : <span dir="ltr" className="tabular-nums text-fg">{row.adsCount}</span>;
    default:
      return dash;
  }
}

/** The name cell: the chevron that opens what is under it, the thumbnail of an ad, the name, what the name says. */
function NameCell({ row, depth, hasKids, open, onToggle, onOpen, why, video }: { row: TableRow; depth: number; hasKids: boolean; open: boolean; onToggle: () => void; onOpen: (r: TableRow) => void; why?: string; video?: string }) {
  return (
    <div className="flex items-start gap-1.5">
      {hasKids ? (
        <Tap grow onClick={onToggle} aria-expanded={open} aria-label={open ? "سكّر" : "افتح"} className="mt-0.5 inline-flex size-7 shrink-0 items-center justify-center rounded-md text-fg-muted hover:bg-surface-2">
          <ChevronDown className={cn("size-4 transition-transform", !open && "-rotate-90 rtl:rotate-90")} />
        </Tap>
      ) : (
        <span className="w-7 shrink-0" />
      )}
      {depth === 2 && row.creativeCode ? <Thumb code={row.creativeCode} /> : null}
      <Tap onClick={() => onOpen(row)} className="min-w-0 flex-1 text-start">
        <span className="flex items-center gap-1.5">
          <span dir="ltr" className={cn("block truncate tabular-nums text-fg hover:text-accent", depth === 0 || video ? "text-sm font-semibold" : "text-sm")}>{video ?? row.name}</span>
        </span>
        {/* D339: an ad that carries a video is that video (its number is the title); its own name is the second line */}
        {video ? <span dir="ltr" className="block truncate text-start text-sm tabular-nums text-fg-muted">{row.name}</span> : null}
        {row.decoded && !video ? <span className="block truncate text-sm text-fg-muted">{row.decoded.join(" · ")}</span> : null}
        {depth === 2 && row.codes && !video ? <span dir="ltr" className="block truncate tabular-nums text-sm text-fg-muted">{row.codes}</span> : null}
        {why ? <span className="hidden text-sm text-fg-muted md:block">{why}</span> : null}
        {row.note ? <span className="block truncate text-sm text-warn">{row.note}</span> : null}
        {row.losing && row.status !== "paused" ? <span className="block text-sm font-semibold text-danger">{row.losing}</span> : null}
        {row.missingRates?.length ? <span className="block truncate text-sm text-warn">{missingRateText(row.missingRates)}</span> : null}
      </Tap>
    </div>
  );
}

/** «قاعدة الاحتساب» of a column: its name, the exact formula, what to do with it, where the number comes from. */
function HelpSheet({ def, onClose }: { def: ColumnDef | null; onClose: () => void }) {
  const t = def?.term ? GLOSSARY[def.term as TermKey] : undefined;
  return (
    <Sheet open={!!def && !!t} onOpenChange={(o) => !o && onClose()}>
      <SheetContent>
        {def && t ? (
          <>
            <SheetHeader>
              <SheetTitle>{t.name}</SheetTitle>
              <SheetDescription>قاعدة الاحتساب</SheetDescription>
            </SheetHeader>
            <SheetBody className="space-y-3">
              <p className="rounded-lg bg-surface-2 px-3 py-2 text-base text-fg">{t.formula}</p>
              <p className="text-base leading-6 text-fg">{t.meaning}</p>
              <p className="flex items-start gap-2 text-sm leading-5 text-fg-muted">
                <SourceBadge source={t.source} />
                {SOURCE_HINT[t.source]}
              </p>
            </SheetBody>
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

/** Which columns, in which order. Saved for the person at once (the phone and the desktop show the same table). */
function ColumnPicker({ open, onOpenChange, cols, onChange }: { open: boolean; onOpenChange: (o: boolean) => void; cols: ColumnKey[]; onChange: (c: ColumnKey[]) => void }) {
  const off = COLUMNS.filter((c) => !cols.includes(c.key));
  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (i < 1 || j < 1 || j >= cols.length) return;
    const next = [...cols];
    [next[i], next[j]] = [next[j]!, next[i]!];
    onChange(next);
  };
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent>
        <SheetHeader>
          <SheetTitle>الأعمدة</SheetTitle>
          <SheetDescription>اختار شو بدك تشوف وبأي ترتيب. اختيارك بينحفظ إلك لحالك.</SheetDescription>
        </SheetHeader>
        <SheetBody className="space-y-4">
          <ul className="space-y-1">
            {cols.map((k, i) => {
              const d = DEF.get(k)!;
              return (
                <li key={k} className="flex items-center gap-2 rounded-lg bg-surface-2/60 px-2 py-1.5">
                  <Checkbox checked disabled={k === "name"} onChange={() => onChange(cols.filter((x) => x !== k))} aria-label={d.label} />
                  <span className="flex-1 text-sm text-fg">{d.label}</span>
                  {k !== "name" ? (
                    <>
                      <IconButton onClick={() => move(i, -1)} disabled={i < 2} aria-label="فوق">
                        <ArrowUp className="size-4" />
                      </IconButton>
                      <IconButton onClick={() => move(i, 1)} disabled={i >= cols.length - 1} aria-label="تحت">
                        <ArrowDown className="size-4" />
                      </IconButton>
                    </>
                  ) : null}
                </li>
              );
            })}
          </ul>
          {off.length ? (
            <div>
              <p className="mb-1.5 text-sm font-semibold text-fg-muted">أعمدة تانية</p>
              <ul className="space-y-1">
                {off.map((d) => (
                  <li key={d.key} className="flex items-center gap-2 px-2 py-1">
                    <Checkbox checked={false} onChange={() => onChange([...cols, d.key])} aria-label={d.label} />
                    <span className="text-sm text-fg">{d.label}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </SheetBody>
        <SheetFooter>
          <Button variant="secondary" onClick={() => onChange([...DEFAULT_COLUMNS])}>
            <RotateCcw className="size-4" />
            الافتراضي
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

const select = "w-auto min-w-[9rem] shrink-0";
/** how many country-and-product groups are drawn before «اعرض الباقي» */
const SECTIONS_AT_FIRST = 4;

/** The test-share gauge: how much of the spend went into tests, against the limit. */
function Gauge({ share }: { share: AdsTableData["share"] }) {
  const pct = share.share === null ? null : Math.round(share.share * 100);
  const limit = Math.round(share.limit * 100);
  return (
    <div data-tour="share" className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-border bg-surface-1 px-3 py-2 text-sm">
      <span className="font-semibold text-fg">حصة الاختبارات</span>
      <span className="relative h-2 w-32 shrink-0 rounded-full bg-surface-2" role="img" aria-label={pct === null ? "ما في صرف" : `${pct}% من الصرف، الحد ${limit}%`}>
        <span className={cn("absolute inset-y-0 start-0 rounded-full", share.over ? "bg-danger" : "bg-accent")} style={{ width: `${Math.min(100, (share.share ?? 0) * 100)}%` }} />
        <span className="absolute -inset-y-0.5 w-0.5 rounded bg-fg/60" style={{ insetInlineStart: `${Math.min(100, limit)}%` }} />
      </span>
      <span dir="ltr" className={cn("tabular-nums font-semibold", share.over ? "text-danger" : "text-fg")}>{pct === null ? "—" : `${pct}%`} / {limit}%</span>
      {share.over ? <span className="text-danger">الاختبارات أخدت أكتر من حصتها — الصرف الكبير بينحرق عليها</span> : null}
    </div>
  );
}

const nfAgo = (iso: string, nowMs: number) => {
  const min = Math.max(0, Math.round((nowMs - Date.parse(iso)) / 60_000));
  if (min < 2) return "هلأ";
  if (min < 90) return `قبل ${min} دقيقة`;
  const h = Math.round(min / 60);
  return h < 36 ? `قبل ${h} ساعة` : `قبل ${Math.round(h / 24)} يوم`;
};

/** D339: the line above the table that says when the colours were counted, with «حدّث الحكم» for the owner. The colours themselves are on the rows. */
function VerdictBar({ snap, canRefresh }: { snap?: VerdictSnap; canRefresh: boolean }) {
  const { toast } = useToast();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [nowMs] = useState(() => Date.now());
  async function refresh() {
    setBusy(true);
    try {
      const r = await safeFetch("/api/videos/verdict/refresh", { method: "POST" });
      const d = (await r.json().catch(() => ({}))) as { error?: string; gate?: string | null };
      if (!r.ok) return toast(d.error ?? "ما قدرنا نحسب الحكم", "error");
      if (d.gate) toast(d.gate, "info");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }
  return (
    <div data-tour="verdict" className="flex flex-wrap items-center gap-2">
      <p suppressHydrationWarning className="min-w-0 flex-1 text-base text-fg-muted">
        {snap ? `الحكم بالألوان على صفوف المجموعات والفيديوهات، انحسب ${nfAgo(snap.builtAt ?? "", nowMs)}.${snap.stale ? " أرقام ميتا قديمة: الحكم تقريبي." : ""}` : "الحكم بالألوان لسا ما انحسب: بيظهر على صفوف المجموعات والفيديوهات بعد ما تضغط «حدّث الحكم»."}
      </p>
      {canRefresh ? (
        <Button size="sm" variant="secondary" loading={busy} onClick={() => void refresh()}>
          حدّث الحكم
        </Button>
      ) : null}
    </div>
  );
}

/**
 * «الإعلانات»: one table, campaign → ad set → ad inline. The columns are the person's own (saved), the filters live in the
 * address, «قارن» sets each number beside the window before, and every header explains how its number is made.
 */
export function AdsTable({ data, initialColumns, initialFilters, onOpen }: { data: AdsTableData; initialColumns: ColumnKey[]; initialFilters: Filters; onOpen: (row: TableRow) => void }) {
  const { toast } = useToast();
  const router = useRouter();
  const [allSections, setAllSections] = useState(false);
  const [cols, setCols] = useState<ColumnKey[]>(initialColumns);
  const [own, setFilters] = useState<Filters>(initialFilters);
  // D339: the scope (running · archive) is the address's: changing it asks the server for the other rows
  const filters = useMemo<Filters>(() => ({ ...own, archive: initialFilters.archive }), [own, initialFilters.archive]);
  const [compare, setCompare] = useState(false);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [picker, setPicker] = useState(false);
  const [help, setHelp] = useState<ColumnDef | null>(null);

  // T11 · D182: the market is the header's country, not a filter of this table: it never makes the table «filtered»
  const active = filtersActive({ ...filters, market: null });
  const shown = useMemo(() => filterTree(data.rows, filters), [data.rows, filters]);
  const { namingCount, notSalesCount } = useMemo(() => ({ namingCount: data.rows.filter((r) => r.needsNaming).length, notSalesCount: data.rows.filter((r) => r.notSales).length }), [data.rows]);
  // D339: what the default view holds, and what is in the archive (the page sends the counts: it sends only one of the two lists)
  const recentCount = data.scopeCounts?.recent ?? data.rows.filter((r) => r.recent !== false).length;
  const archiveCount = data.scopeCounts?.archive ?? data.rows.filter((r) => r.recent === false).length;
  const snap = data.verdicts && data.verdicts.builtAt ? data.verdicts : undefined;
  const defs = cols.map((k) => DEF.get(k)!).filter(Boolean);

  const lines = useMemo(() => {
    const out: { row: TableRow; depth: 0 | 1 | 2; hasKids: boolean; open: boolean; section?: string }[] = [];
    // campaigns that run show their ad sets; a filter opens everything so a match is never hidden
    // D339: with the verdict kept, a running group shows its videos at once (the two levels are the screen)
    const isOpen = (r: TableRow, depth: number) => open[r.id] ?? (active ? true : depth === 0 ? r.status !== "paused" : depth === 1 ? snap?.groups[r.id]?.s === "success" : false);
    // «مقسوم بالبلد ثم المنتج»: a heading before each country-and-product group (a single group needs none)
    const groups = sectionsOf(shown, (m) => (MARKET_AR as Record<string, string>)[m] ?? m);
    // a phone draws the first few groups; the rest comes with «اعرض الباقي» (a table of hundreds of rows is never mounted at once)
    const drawn = groups.length > SECTIONS_AT_FIRST && !allSections ? groups.slice(0, SECTIONS_AT_FIRST) : groups;
    const ordered = groups.length > 1 ? drawn.flatMap((g) => g.rows.map((r, i) => ({ r, head: i === 0 ? g.label : undefined }))) : shown.map((r) => ({ r, head: undefined as string | undefined }));
    for (const { r: c, head } of ordered) {
      const co = isOpen(c, 0);
      out.push({ row: c, depth: 0, hasKids: c.children.length > 0, open: co, ...(head ? { section: head } : {}) });
      if (!co) continue;
      for (const s of c.children) {
        const so = isOpen(s, 1);
        out.push({ row: s, depth: 1, hasKids: s.children.length > 0, open: so });
        if (so) for (const a of s.children) out.push({ row: a, depth: 2, hasKids: false, open: false });
      }
    }
    return out;
  }, [shown, open, active, snap, allSections]);
  const hiddenSections = useMemo(() => (allSections ? 0 : Math.max(0, sectionsOf(shown, (m) => m).length - SECTIONS_AT_FIRST)), [shown, allSections, active]);

  const setF = (patch: Partial<Filters>) => {
    const next = { ...own, ...patch };
    setFilters(next);
    writeFilters({ ...next, archive: filters.archive });
  };
  const goScope = (archive: boolean) => {
    const q = new URLSearchParams(window.location.search);
    if (archive) q.set("scope", "archive");
    else q.delete("scope");
    router.replace(`${window.location.pathname}${q.size ? `?${q}` : ""}`, { scroll: false });
  };

  async function saveColumns(next: ColumnKey[]) {
    setCols(next);
    const r = await safeFetch("/api/ads/columns", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ columns: next }) }).catch(() => null);
    if (!r || !r.ok) toast("ما انحفظ اختيار الأعمدة — بيضل لهالجلسة بس", "error");
  }

  return (
    <div className="space-y-3">
      {data.demo ? <p className="rounded-lg border border-dashed border-warn/50 bg-warn/5 p-3 text-sm leading-5 text-warn">بيانات تجريبية — أرقام مثال بنفس الحسابات. لما يبعت Claude أرقامك (أو ينربط ميتا والـ OMS) وتشغّل الموقع على الحقيقي، بتطلع حملاتك الفعلية.</p> : null}

      <Gauge share={data.share} />

      <div data-tour="scope" className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant={filters.archive ? "ghost" : "secondary"} onClick={() => goScope(false)}>
          الشغّال هلق ({recentCount})
        </Button>
        <Button size="sm" variant={filters.archive ? "secondary" : "ghost"} onClick={() => goScope(true)}>
          الأرشيف ({archiveCount})
        </Button>
        <p className="min-w-0 flex-1 text-base text-fg-muted">
          {filters.archive ? "الحملات الموقوفة من أكتر من 7 أيام، وحملات الحسابات المقفولة." : "الحملات الشغّالة، وآخر موقوفة خلال 7 أيام، من الحسابات الشغّالة."}
        </p>
      </div>
      <VerdictBar snap={snap} canRefresh={!!data.canRefreshVerdict && !data.demo} />

      {/* one scrollable row on a phone (the table must stay near the top), wrapped from sm up */}
      <div className="-mx-1 flex items-center gap-2 overflow-x-auto px-1 pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0" data-tour="filters">
        <Select aria-label="المنتج" value={filters.product ?? ""} onChange={(e) => setF({ product: e.target.value || null })} className={select}>
          <option value="">كل المنتجات</option>
          {data.products.map((p) => (
            <option key={p.code} value={p.code}>{p.name}</option>
          ))}
        </Select>
        <Select aria-label="الصفحة" value={filters.page ?? ""} onChange={(e) => setF({ page: e.target.value || null })} className={select}>
          <option value="">كل الصفحات</option>
          {data.pages.map((p) => (
            <option key={p} value={p}>{p}</option>
          ))}
        </Select>
        <Select aria-label="اختبار أو تكبير" value={filters.kind ?? "all"} onChange={(e) => setF({ kind: e.target.value as Filters["kind"] })} className={select}>
          <option value="all">اختبار وتكبير</option>
          <option value="test">اختبارات</option>
          <option value="scale">تكبير</option>
        </Select>
        <Select aria-label="الحالة" value={filters.status ?? ""} onChange={(e) => setF({ status: e.target.value || null })} className={select}>
          <option value="">كل الحالات</option>
          {(Object.keys(STATUS_LABEL) as (keyof typeof STATUS_LABEL)[]).map((s) => (
            <option key={s} value={s}>{STATUS_LABEL[s]}</option>
          ))}
          {namingCount ? <option value="naming">بدها تسمية ({namingCount})</option> : null}
          {notSalesCount ? <option value="notsales">مش مبيعات ({notSalesCount})</option> : null}
        </Select>
        {active ? (
          <Button variant="ghost" size="sm" onClick={() => setF({ product: null, page: null, kind: "all", status: null })}>
            شيل الفلاتر
          </Button>
        ) : null}
      </div>
      {filters.status === "paused" && !filters.archive ? <p className="text-base text-fg-muted">هون الموقوفة آخر 7 أيام بس؛ الأقدم بزر «الأرشيف».</p> : null}
      <div className="flex items-center gap-3">
        <Checkbox label="قارن" checked={compare} onChange={(e) => setCompare(e.target.checked)} />
        <Button variant="secondary" size="sm" onClick={() => setPicker(true)} className="ms-auto">
          <SlidersHorizontal className="size-3.5" />
          الأعمدة
        </Button>
      </div>
      {compare ? <p className="text-sm leading-4 text-fg-muted">كل رقم مقابل {data.range.days === 1 ? (data.range.key === "today" ? "أمس" : "اليوم اللي قبله") : "الفترة اللي قبلها"}. السهم الأخضر = أحسن، الأحمر = أسوأ. الصرف مقابل أمس.</p> : null}

      {lines.length ? (
        <div data-tour="tree" className="overflow-x-auto rounded-card border border-border bg-surface-1">
          <Table aria-label="الحملات" className="min-w-max text-sm">
            <thead>
              <tr className="border-b border-border text-fg-muted">
                {defs.map((d) => (
                  <th key={d.key} scope="col" className={cn("whitespace-nowrap bg-surface-2 px-3 py-2 text-start font-medium", WIDTH[d.key], d.key === "name" && "sticky start-0 z-20")}>
                    <span className="inline-flex items-center gap-1">
                      {d.label}
                      {d.term ? (
                        <Tap grow onClick={() => setHelp(d)} aria-label={`قاعدة احتساب ${d.label}`} className="inline-flex size-5 items-center justify-center rounded text-fg-muted/70 hover:text-accent">
                          <Info className="size-3.5" />
                        </Tap>
                      ) : null}
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {lines.map(({ row, depth, hasKids, open: isOpen, section }) => {
                const bg = depth === 1 ? "bg-surface-2" : "bg-surface-1";
                return (
                  <Fragment key={row.id}>
                    {section ? (
                      <tr className="border-b border-border bg-surface-2">
                        <th scope="colgroup" colSpan={defs.length} className="sticky start-0 px-3 py-2 text-start text-base font-extrabold text-fg">{section}</th>
                      </tr>
                    ) : null}
                  <tr className={cn("border-b border-border/60 last:border-b-0", bg)}>
                    {defs.map((d) =>
                      d.key === "name" ? (
                        <td key={d.key} className={cn("sticky start-0 z-10 py-2 pe-3", bg, WIDTH.name)} style={{ paddingInlineStart: `${8 + depth * 14}px` }}>
                          <NameCell row={row} depth={depth} hasKids={hasKids} open={isOpen} onToggle={() => setOpen((o) => ({ ...o, [row.id]: !isOpen }))} onOpen={onOpen} why={depth === 2 ? snap?.ads[row.id]?.w : undefined} video={depth === 2 ? snap?.ads[row.id]?.vn || undefined : undefined} />
                        </td>
                      ) : (
                        <td key={d.key} className={cn("whitespace-nowrap px-3 py-2 align-top", WIDTH[d.key])}>
                          <Cell def={d} row={row} compare={compare} target={data.target} snap={snap} />
                        </td>
                      ),
                    )}
                  </tr>
                  </Fragment>
                );
              })}
            </tbody>
          </Table>
        </div>
      ) : (
        <EmptyState title={active ? "ما في شي بهالفلاتر" : "ما في حملات لسا"} hint={active ? "غيّر الفلاتر أو شيلها." : "أول ما يبعت Claude أرقامك (أو ينربط ميتا) بتطلع هون."} art="empty-ads" />
      )}

      {hiddenSections > 0 ? (
        <Button variant="secondary" onClick={() => setAllSections(true)}>
          اعرض الباقي ({hiddenSections} مجموعة بلد ومنتج)
        </Button>
      ) : null}

      {data.rulesMissing && !data.demo ? (
        <p className="rounded-lg border border-border bg-surface-1 p-3 text-sm leading-5 text-fg-muted">
          لون «تكلفة الطلب الحقيقي» (أخضر / برتقالي / أحمر) بدّه «الهدف» و«نقطة التعادل» من <a href="/settings/rules#campaign-rules" className="font-medium text-accent hover:underline">قواعد الحملات</a> — لسا ناقصة.
        </p>
      ) : null}

      <ColumnPicker open={picker} onOpenChange={setPicker} cols={cols} onChange={saveColumns} />
      <HelpSheet def={help} onClose={() => setHelp(null)} />
    </div>
  );
}
