"use client";

import * as React from "react";
import { ArrowLeft, ArrowRight, ChevronRight, Inbox, LogOut, Paperclip, RefreshCw, Trash2 } from "lucide-react";
import { logoutAdmin, requestCode, verifyCode } from "@/actions/admin-auth";
import { deleteSpam, getReport, listReports, updateReport } from "@/actions/admin-feedback";
import type { ActionResult } from "@/actions/types";
import { BrandLogo } from "@/components/brand/brand-logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { BottomSheet } from "@/components/ui/sheet";
import type { FeedbackDetail, FeedbackRow } from "@/lib/supabase/types";
import { contexts, idSchema, PAGE_SIZE, priorities, statuses, topics, type ReportFilter } from "@/lib/validators/feedback";
import { fieldClass } from "./feedback-sheet";

const types = { bug: "Masalah", idea: "Usulan fitur", suggestion: "Kritik dan saran" };
const initial: ReportFilter = { kind: "", topic: "", status: "", page: 0 };
const timestamp = new Intl.DateTimeFormat("id-ID", {
  day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta",
});
const stamp = (date: string) => timestamp.format(new Date(date)) + " WIB";
const options = (values: Record<string,string>) => Object.entries(values).map(([key, label]) =>
  <option key={key} value={key}>{label}</option>);

async function run<T>(request: Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  try {
    const result = await request;
    if (!result.ok && result.code === "LOGIN") location.reload();
    return result;
  } catch {
    return { ok: false, error: "Periksa koneksi dan coba lagi." };
  }
}

function Login() {
  const [email, setEmail] = React.useState("");
  const [verify, setVerify] = React.useState(false);
  const [error, setError] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    const res = await run(verify ? verifyCode(email, String(form.get("code")).trim()) : requestCode(email));
    if (!res.ok) setError(res.error);
    else if (verify) return location.reload();
    else setVerify(true);
    setBusy(false);
  }
  return (
    <main className="px-5 pt-6">
      <BrandLogo size="sm" />
      <form onSubmit={submit} className="mt-[12dvh] space-y-5 rounded-2xl border border-[var(--border)] bg-white p-5">
        <div>
          <h1 className="font-display text-2xl font-bold">{verify ? "Cek emailmu" : "Masuk ke kotak masukan"}</h1>
          <p className="mt-2 text-sm leading-relaxed text-[var(--ink-secondary)]">
            {verify ? "Jika email terdaftar, kode sekali pakai akan masuk ke emailmu." : "Khusus pengelola Patungan+. Gunakan email yang terdaftar untuk menerima kode masuk."}
          </p>
        </div>
        {verify ? (
          <label className="block text-sm font-medium" key="otp">Kode masuk
            <Input autoFocus required name="code" inputMode="numeric" pattern="[0-9]{6,10}" autoComplete="one-time-code"
              className="mt-2 font-mono-num tracking-widest" maxLength={10} />
          </label>
        ) : (
          <label className="block text-sm font-medium" key="email">Email admin
            <Input required type="email" autoComplete="email" className="mt-2" value={email}
              onChange={event => setEmail(event.target.value)} maxLength={254} />
          </label>
        )}
        {error && <p role="alert" className="text-sm text-[var(--owe)]">{error}</p>}
        <Button disabled={busy} className="w-full" size="lg">{busy ? "Sebentar…" : verify ? "Masuk" : "Kirim kode"}</Button>
        {verify && <Button variant="ghost" type="button" className="w-full" disabled={busy}
          onClick={() => { setVerify(false); setError(""); }}><ArrowLeft /> Kembali ke email</Button>}
      </form>
    </main>
  );
}

type InboxData = { rows: FeedbackRow[]; total: number; fresh: number };

export function AdminPanel({ remainingMs }: { remainingMs: number }) {
  React.useEffect(() => {
    if (!remainingMs) return;
    const timer = setTimeout(() => location.reload(), remainingMs + 500);
    return () => clearTimeout(timer);
  }, [remainingMs]);
  return remainingMs ? <Reports /> : <Login />;
}

function Reports() {
  const [filter, setFilter] = React.useState(initial);
  const [data, setData] = React.useState<InboxData | null>(null);
  const [selected, setSelected] = React.useState("");
  const [error, setError] = React.useState("");
  const [notice, setNotice] = React.useState("");
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    const id = idSchema.safeParse(location.hash.slice(1));
    if (id.success) setSelected(id.data);
    const reload = (event: PageTransitionEvent) => { if (event.persisted) location.reload(); };
    window.addEventListener("pageshow", reload);
    return () => window.removeEventListener("pageshow", reload);
  }, []);

  React.useEffect(() => {
    let stale = false;
    setLoading(true);
    setError("");
    run(listReports(filter)).then(result => {
      if (stale) return;
      if (result.ok) {
        setData(result.data);
        if (!result.data.rows.length && filter.page) setFilter({ ...filter, page: 0 });
      } else {
        setData(null);
        setError(result.error);
      }
      setLoading(false);
    });
    return () => { stale = true; };
  }, [filter]);

  function close(message?: string) {
    history.replaceState(history.state, "", "/admin");
    setSelected("");
    if (message) {
      setNotice(message);
      setFilter({ ...filter });
    }
  }
  function change(next: Partial<ReportFilter>) {
    setNotice("");
    setFilter({ ...filter, page: 0, ...next });
  }

  return (
    <main className="space-y-5 px-4 pt-4 pb-12">
      <header className="flex items-center justify-between">
        <BrandLogo size="sm" />
        <Button variant="ghost" size="sm" onClick={async () => {
          const result = await run(logoutAdmin());
          if (result.ok) location.replace("/admin");
          else setError(result.error);
        }}><LogOut /> Keluar</Button>
      </header>
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold">Kotak masukan</h1>
          {data && <button className="min-h-11 text-sm font-semibold text-[var(--primary)] tabular-nums"
            onClick={() => change({ ...initial, status: "new" })}>{data.fresh} laporan baru <ArrowRight className="inline size-4" /></button>}
        </div>
        <Button variant="outline" size="icon" aria-label="Muat ulang" disabled={loading} onClick={() => setFilter({ ...filter })}><RefreshCw /></Button>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <select aria-label="Jenis masukan" className={fieldClass + " mt-0! text-sm!"} value={filter.kind}
          onChange={e => change({ kind: e.target.value as ReportFilter["kind"] })}>
          <option value="">Semua jenis</option>{options(types)}
        </select>
        <select aria-label="Status" className={fieldClass + " mt-0! text-sm!"} value={filter.status}
          onChange={e => change({ status: e.target.value as ReportFilter["status"] })}>
          <option value="">Semua status</option>{options(statuses)}
        </select>
        <select aria-label="Topik" className={fieldClass + " col-span-2 mt-0! text-sm!"} value={filter.topic}
          onChange={e => change({ topic: e.target.value as ReportFilter["topic"] })}>
          <option value="">Semua topik</option>{options(topics)}
        </select>
      </div>
      {error && <p role="alert" className="text-sm text-[var(--owe)]">{error}</p>}
      {notice && <p role="status" className="text-sm text-[var(--primary)]">{notice}</p>}
      {loading ? <p role="status">Memuat laporan…</p> : data && (
        <>
          <div className="flex items-center justify-between text-xs font-medium text-[var(--ink-secondary)]">
            <span>{data.total} laporan</span>
            {(filter.status || filter.kind || filter.topic) && <Button size="sm" variant="ghost" onClick={() => change(initial)}>Hapus filter</Button>}
          </div>
          <div className="divide-y divide-[var(--border)] overflow-hidden rounded-2xl border border-[var(--border)] bg-white">
            {!data.rows.length && <div className="space-y-2 px-4 py-8 text-center text-sm text-[var(--ink-secondary)]">
              <Inbox className="mx-auto size-7" strokeWidth={1.5} />
              <p>{filter.status || filter.kind || filter.topic ? "Tidak ada laporan yang cocok." : "Belum ada masukan."}</p>
            </div>}
            {data.rows.map(row => (
              <button key={row.id} type="button" onClick={() => { setNotice(""); setSelected(row.id); }}
                className="block w-full space-y-2 p-4 text-left transition-colors hover:bg-[var(--primary-tint)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--primary)]">
                <span className="flex items-center justify-between gap-2 text-xs font-semibold">
                  <span>{types[row.kind]} · {topics[row.topic]}</span>
                  <span className={row.status === "new" ? "rounded-md bg-[var(--primary-soft)] px-2 py-1 text-[var(--primary-hover)]" : "text-[var(--ink-secondary)]"}>{statuses[row.status]}</span>
                </span>
                <span className="line-clamp-2 text-sm leading-relaxed wrap-anywhere">{row.message}</span>
                <span className="flex items-center gap-2 text-xs text-[var(--ink-secondary)]">
                  {stamp(row.created_at)} {row.attachment === "ready" && <Paperclip size={14} aria-label="Ada gambar" />}
                  {row.priority === "high" && <span className="text-[var(--warning)]">Prioritas tinggi</span>}
                  <ChevronRight className="ml-auto shrink-0" size={16} />
                </span>
              </button>
            ))}
          </div>
          {data.total > PAGE_SIZE && <div className="flex items-center justify-between text-sm">
            <Button variant="outline" size="icon" aria-label="Sebelumnya" disabled={!filter.page}
              onClick={() => change({ page: filter.page - 1 })}><ArrowLeft /></Button>
            {filter.page + 1} / {Math.ceil(data.total / PAGE_SIZE)}
            <Button variant="outline" size="icon" aria-label="Selanjutnya" disabled={(filter.page+1)*PAGE_SIZE >= data.total}
              onClick={() => change({ page: filter.page + 1 })}><ArrowRight /></Button>
          </div>}
        </>
      )}
      {selected && <ReportSheet id={selected} close={close} />}
    </main>
  );
}

function ReportSheet({ id, close }: { id: string; close: (message?: string) => void }) {
  const [row, setRow] = React.useState<FeedbackDetail | null>(null);
  const [error, setError] = React.useState("");
  const [deleting, setDeleting] = React.useState(false);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    let stale = false;
    run(getReport(id)).then(result => {
      if (stale) return;
      if (result.ok) setRow(result.data);
      else setError(result.error);
    });
    return () => { stale = true; };
  }, [id]);

  async function save(remove: boolean) {
    if (!row || busy) return;
    setBusy(true);
    const res = await run(remove ? deleteSpam(id) : updateReport({
      id, revision: row.revision, priority: row.priority, status: row.status, note: row.note,
    }));
    setBusy(false);
    if (!res.ok) setError(res.error);
    else close(remove ? "Spam dihapus." : "Perubahan disimpan.");
  }

  return (
    <BottomSheet open containFocus dismissible={!busy} onClose={() => close()} title={row ? types[row.kind] + " · " + topics[row.topic] : "Detail laporan"}>
      {!row && !error && <p role="status">Memuat…</p>}
      {row && (
        <div className="space-y-4 text-sm">
          <div className="rounded-xl bg-[var(--background)] p-4">
            <p className="text-xs text-[var(--ink-secondary)]"><span className="font-receipt-mono">#{id.slice(0,8)}</span> · {stamp(row.created_at)} · {contexts[row.context]}</p>
            <p className="my-3 leading-relaxed wrap-anywhere whitespace-pre-wrap">{row.message}</p>
            {row.email && <p className="mb-3 wrap-anywhere">{row.email}</p>}
            <p className="receipt-divider pt-3 text-xs text-[var(--ink-secondary)]">
              {[row.device, row.error_code, row.app_version].filter(Boolean).join(" · ")}
            </p>
          </div>
          {row.attachment === "ready" && Date.parse(row.created_at) > Date.now() - 30 * 86400000 &&
            <a href={"/admin/attachment?id=" + id} target="_blank" rel="noreferrer"
              className="flex min-h-11 items-center gap-2 font-medium text-[var(--primary)]"><Paperclip size={16} /> Buka gambar di tab baru</a>}
          <div className="grid grid-cols-2 gap-3">
            <label>Status<select disabled={busy} value={row.status} className={fieldClass}
              onChange={e => setRow({ ...row, status: e.target.value as FeedbackDetail["status"] })}>{options(statuses)}</select></label>
            <label>Prioritas<select disabled={busy} value={row.priority} className={fieldClass}
              onChange={e => setRow({ ...row, priority: e.target.value as FeedbackDetail["priority"] })}>{options(priorities)}</select></label>
          </div>
          <label className="block">Catatan internal
            <textarea disabled={busy} className={fieldClass} value={row.note} maxLength={2000} rows={3}
              placeholder="Langkah berikutnya atau nomor laporan terkait" onChange={e => setRow({ ...row, note: e.target.value })} />
          </label>
          {deleting ? (
            <div className="space-y-3">
              <p>Hapus laporan spam beserta gambarnya secara permanen?</p>
              <div className="flex gap-2">
                <Button variant="outline" disabled={busy} onClick={() => setDeleting(false)}>Batal</Button>
                <Button className="flex-1" variant="destructive" disabled={busy} onClick={() => save(true)}>Hapus permanen</Button>
              </div>
            </div>
          ) : (
            <div className="flex gap-2">
              <Button variant="ghost" disabled={busy} onClick={() => setDeleting(true)}><Trash2 /> Spam</Button>
              <Button className="flex-1" disabled={busy} onClick={() => save(false)}>{busy ? "Menyimpan…" : "Simpan"}</Button>
            </div>
          )}
        </div>
      )}
      {error && <p className="mt-2 text-sm text-[var(--owe)]" role="alert">{error}</p>}
    </BottomSheet>
  );
}
