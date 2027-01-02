"use client";
import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowRight, CheckCircle2, Download, Loader2, Pause, Play, RefreshCw, Trash2, Upload } from "lucide-react";
import toast from "react-hot-toast";
import { AdminLayout } from "@/components/layout/admin-layout";
import { Badge, Button, Input, Modal, Pagination } from "@/components/ui";
import { apiClient } from "@/lib/apiClient";

/*
  Catalogue intake: upload a supplier's product list, review the cleaned-up
  version next to the original, resolve duplicates, approve, then export the
  approved rows. Nothing here changes the live catalogue — the export is
  uploaded through "Upload CSV File" as before.
*/

const BASE = "/catalogue-intake";

/** Ticked when the page opens; "Select all" still ticks every box. */
const DEFAULT_TICKS = ["spelling", "company", "categories", "composition", "description", "pageIntro", "faq", "seo"];

const REASON_LABELS: Record<string, string> = {
  AI_UNSURE: "AI unsure",
  MISSING_FIELDS: "Missing details",
  UNKNOWN_CATEGORY: "Category not on site",
  DUP_IN_FILE: "Duplicate in file",
  DUP_EXISTING: "Already on website",
  DUP_OTHER_SELLER: "Also from another seller",
  EMPTY_NAME: "No product name",
  NO_DRAFT: "No draft found",
  DESC_SIMILAR: "Opening too similar to another",
  AI_WRITTEN: "Filled by AI - check",
  JUNK_NAME: "Random name - rejected",
};

const FILTERS: { key: string; label: string }[] = [
  { key: "all", label: "All" },
  { key: "needs_review", label: "Needs review" },
  { key: "ready", label: "Ready" },
  { key: "duplicates", label: "Duplicates" },
  { key: "other_seller", label: "Other seller" },
  { key: "approved", label: "Approved" },
  { key: "rejected", label: "Rejected" },
  { key: "failed", label: "Failed" },
];

const STATUS_VARIANT: Record<string, "default" | "success" | "warning" | "error" | "info"> = {
  PENDING: "default", PROCESSING: "info", READY: "success", NEEDS_REVIEW: "warning",
  APPROVED: "success", REJECTED: "default", FAILED: "error",
};

function errorText(e: any, fallback: string) {
  const m = e?.response?.data?.message;
  return (Array.isArray(m) ? m.join(", ") : m) || fallback;
}

export default function CatalogueIntakePage() {
  const [batchId, setBatchId] = useState<string | null>(null);
  return (
    <AdminLayout>
      {batchId ? <BatchView id={batchId} onBack={() => setBatchId(null)} /> : <BatchList onOpen={setBatchId} />}
    </AdminLayout>
  );
}

// ─── List + upload ────────────────────────────────────

function BatchList({ onOpen }: { onOpen: (id: string) => void }) {
  const qc = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [name, setName] = useState("");
  const [chosen, setChosen] = useState<string[] | null>(null); // null = the default ticks
  const [checkDuplicates, setCheckDuplicates] = useState(true);
  const [draftCount, setDraftCount] = useState("20");

  const { data: status } = useQuery({ queryKey: ["intake", "status"], queryFn: async () => (await apiClient.get(`${BASE}/status`)).data });
  const { data: coverage } = useQuery({ queryKey: ["intake", "desc-coverage"], queryFn: async () => (await apiClient.get(`${BASE}/description-coverage`)).data as { total: number; missing: number } });
  const draft = useMutation({
    mutationFn: async () => (await apiClient.post(`${BASE}/batches/from-catalogue`, { name: "Missing descriptions", limit: Number(draftCount) || undefined }, { timeout: 300_000 })).data,
    onSuccess: (b) => {
      toast.success(`Drafting ${b.totalRows} description(s) - nothing on the website changes`);
      void qc.invalidateQueries({ queryKey: ["intake", "batches"] });
      onOpen(b.id);
    },
    onError: (e) => toast.error(errorText(e, "Could not start")),
  });
  const { data: batches, isLoading } = useQuery({
    queryKey: ["intake", "batches"],
    queryFn: async () => (await apiClient.get(`${BASE}/batches`)).data as any[],
    refetchInterval: 4000,
  });

  const options: { key: string; label: string; hint: string; medical?: boolean }[] = status?.options ?? [];
  const picked = chosen ?? options.map((o) => o.key).filter((k) => DEFAULT_TICKS.includes(k));
  const toggle = (k: string) => setChosen(picked.includes(k) ? picked.filter((x) => x !== k) : [...picked, k]);

  const upload = useMutation({
    mutationFn: async () => {
      const fd = new FormData();
      fd.append("file", file!);
      fd.append("generate", JSON.stringify(picked));
      fd.append("checkDuplicates", checkDuplicates ? "1" : "0");
      if (name.trim()) fd.append("name", name.trim());
      return (await apiClient.post(`${BASE}/batches`, fd, { timeout: 300_000 })).data;
    },
    onSuccess: (b) => {
      toast.success(`Uploaded ${b.totalRows} rows - processing started`);
      setFile(null); setName("");
      if (fileRef.current) fileRef.current.value = "";
      void qc.invalidateQueries({ queryKey: ["intake", "batches"] });
      onOpen(b.id);
    },
    onError: (e) => toast.error(errorText(e, "Upload failed")),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Catalogue Intake</h1>
        <p className="text-sm text-muted-foreground">Clean up a supplier's product list, check duplicates, approve, then export. Nothing here changes the live website.</p>
      </div>

      {status && !status.aiConfigured && (
        <div className="flex gap-2 rounded-xl border border-yellow-200 bg-yellow-50 p-3 text-sm text-yellow-800">
          <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
          <span>The AI is not switched on (no API key on the server yet). Uploads are still cleaned with spelling-form rules and checked for duplicates; company, categories, composition and description stay blank for you to fill in.</span>
        </div>
      )}

      <div className="rounded-2xl border border-border p-5 space-y-3">
        <h2 className="font-semibold">Upload a list</h2>
        <p className="text-xs text-muted-foreground">CSV with columns: Seller, SKU, Product, Company, Category 1, Category 2, Category 3, Chemical Composition, Description, Image Path. Only Product is required; leave SKU blank and the next free one (gaps first) is assigned. Excel? Use Save As &gt; CSV (UTF-8) first.</p>
        <div className="flex flex-wrap items-end gap-3">
          <input ref={fileRef} type="file" accept=".csv,text/csv" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="text-sm" />
          <div className="w-64"><Input placeholder="Batch name (optional)" value={name} onChange={(e) => setName(e.target.value)} /></div>
          <Button onClick={() => upload.mutate()} disabled={!file || upload.isPending}>
            {upload.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />} Upload &amp; process
          </Button>
        </div>

        {options.length > 0 && (
          <div className="border-t border-border pt-3 space-y-2">
            <div className="flex flex-wrap items-center gap-3">
              <p className="text-sm font-medium">What should the AI write? <span className="text-xs font-normal text-muted-foreground">Anything you untick is left exactly as in your file.</span></p>
              <button type="button" className="text-xs text-primary underline" onClick={() => setChosen(options.map((o) => o.key))}>Select all</button>
              <button type="button" className="text-xs text-primary underline" onClick={() => setChosen([])}>Select none</button>
            </div>
            <div className="grid gap-x-6 gap-y-1.5 sm:grid-cols-2 lg:grid-cols-3">
              {options.map((o) => (
                <label key={o.key} className="flex items-start gap-2 text-sm cursor-pointer">
                  <input type="checkbox" className="mt-1" checked={picked.includes(o.key)} onChange={() => toggle(o.key)} />
                  <span>{o.label}{o.medical && <span className="ml-1 text-[10px] uppercase text-yellow-700">medical</span>}<span className="block text-xs text-muted-foreground">{o.hint}</span></span>
                </label>
              ))}
              <label className="flex items-start gap-2 text-sm cursor-pointer">
                <input type="checkbox" className="mt-1" checked={checkDuplicates} onChange={() => setCheckDuplicates(!checkDuplicates)} />
                <span>Check duplicates<span className="block text-xs text-muted-foreground">Skip products already on the website. Untick to process them again; uploading them as new can create second copies.</span></span>
              </label>
            </div>
            <p className="text-xs text-muted-foreground">Composition and product text are looked up on trusted websites (paid web search, roughly $12 per 1,000 products); anything not found is left blank. Check them before you press Approve. Anything the supplier already filled in your file is never overwritten.</p>
          </div>
        )}
      </div>

      <div className="rounded-2xl border border-border p-5 space-y-3">
        <h2 className="font-semibold">Write missing descriptions for products already on the website</h2>
        <p className="text-sm text-muted-foreground">
          {coverage ? <><b>{coverage.missing.toLocaleString()}</b> of {coverage.total.toLocaleString()} products have no description. </> : null}
          This drafts a description for each one from trusted websites, written in original words. Products that already have a description are never included.
          Nothing on the website changes: you review the drafts here, and publishing them is a separate step that is not switched on yet.
        </p>
        <div className="flex flex-wrap items-end gap-3">
          <div className="w-44">
            <label className="text-xs font-medium text-muted-foreground">Draft the first (how many)</label>
            <Input value={draftCount} onChange={(e) => setDraftCount(e.target.value.replace(/[^0-9]/g, ""))} />
          </div>
          <Button onClick={() => { if (confirm(`Draft ${draftCount || "all"} description(s)? Each one uses paid web search (roughly $12 per 1,000).`)) draft.mutate(); }} disabled={draft.isPending || (coverage ? coverage.missing === 0 : false)}>
            {draft.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Draft descriptions
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">Start with 20 and read them. Estimated cost: about ${((Number(draftCount) || coverage?.missing || 0) * 0.012).toFixed(2)} (paid web search; check your Anthropic usage page for the real figure).</p>
      </div>

      <div className="rounded-2xl border border-border overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-muted/30 text-xs uppercase text-muted-foreground">
            <tr><th className="px-4 py-3 text-left">Batch</th><th className="px-4 py-3 text-left">Status</th><th className="px-4 py-3 text-left">Rows</th><th className="px-4 py-3 text-left">Needs review</th><th className="px-4 py-3 text-left">Approved</th><th className="px-4 py-3 text-left">Uploaded</th></tr>
          </thead>
          <tbody className="divide-y divide-border/40">
            {isLoading ? (
              <tr><td colSpan={6} className="p-8 text-center text-muted-foreground">Loading...</td></tr>
            ) : !batches?.length ? (
              <tr><td colSpan={6} className="p-8 text-center text-muted-foreground">No uploads yet.</td></tr>
            ) : batches.map((b) => (
              <tr key={b.id} className="hover:bg-accent/30 cursor-pointer" onClick={() => onOpen(b.id)}>
                <td className="px-4 py-3 font-medium">{b.name}<div className="text-xs text-muted-foreground">{b.fileName}</div></td>
                <td className="px-4 py-3"><Badge variant={b.status === "READY_FOR_REVIEW" ? "success" : b.status === "PAUSED" ? "error" : "info"}>{b.status.replace(/_/g, " ").toLowerCase()}</Badge></td>
                <td className="px-4 py-3">{b.totalRows.toLocaleString()}</td>
                <td className="px-4 py-3">{(b.rowCounts?.NEEDS_REVIEW ?? 0).toLocaleString()}</td>
                <td className="px-4 py-3">{(b.rowCounts?.APPROVED ?? 0).toLocaleString()}</td>
                <td className="px-4 py-3 text-muted-foreground">{new Date(b.createdAt).toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ─── One batch ────────────────────────────────────────

function BatchView({ id, onBack }: { id: string; onBack: () => void }) {
  const qc = useQueryClient();
  const [filter, setFilter] = useState("needs_review");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<any>(null);
  const limit = 50;

  const { data: batch } = useQuery({
    queryKey: ["intake", "batch", id],
    queryFn: async () => (await apiClient.get(`${BASE}/batches/${id}`)).data,
    refetchInterval: (query) => (["PROCESSING", "UPLOADED"].includes((query.state.data as any)?.status) ? 2000 : 8000),
  });
  const { data: rowsData, isLoading } = useQuery({
    queryKey: ["intake", "rows", id, filter, q, page],
    queryFn: async () => (await apiClient.get(`${BASE}/batches/${id}/rows`, { params: { filter, q: q || undefined, page, limit } })).data,
    placeholderData: (prev: any) => prev,
    refetchInterval: batch?.status === "PROCESSING" ? 4000 : false,
  });

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["intake", "batch", id] });
    void qc.invalidateQueries({ queryKey: ["intake", "rows", id] });
  };
  const act = useMutation({
    mutationFn: async (p: { path: string; method?: "post" | "delete"; ok?: (d: any) => string }) => {
      const res = await (apiClient as any)[p.method ?? "post"](`${BASE}/batches/${id}/${p.path}`.replace(/\/$/, ""));
      return { data: res.data, ok: p.ok };
    },
    onSuccess: ({ data, ok }) => { if (ok) toast.success(ok(data)); refresh(); },
    onError: (e) => toast.error(errorText(e, "That did not work")),
  });
  const rowAct = useMutation({
    mutationFn: async (p: { rowId: string; body: Record<string, any> }) => (await apiClient.patch(`${BASE}/rows/${p.rowId}`, p.body)).data,
    onSuccess: () => { refresh(); setEditing(null); },
    onError: (e) => toast.error(errorText(e, "Could not update the row")),
  });

  const status: Record<string, number> = batch?.rowCounts ?? {};
  const total = batch?.totalRows ?? 0;
  const waiting = (status.PENDING ?? 0) + (status.PROCESSING ?? 0);
  const done = total - waiting;
  const pct = total ? Math.round((done / total) * 100) : 0;
  const state = typeof batch?.status === "string" ? batch.status : "";

  const exportCsv = async () => {
    try {
      const res = await apiClient.get(`${BASE}/batches/${id}/export`, { responseType: "blob", timeout: 180_000 });
      const url = URL.createObjectURL(new Blob([res.data], { type: "text/csv;charset=utf-8" }));
      const a = document.createElement("a");
      a.href = url; a.download = "catalogue-intake-approved.csv";
      document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
    } catch { toast.error("Export failed"); }
  };

  return (
    <div className="space-y-5">
      <button onClick={onBack} className="text-sm text-muted-foreground hover:text-foreground">&larr; All uploads</button>
      {!batch ? <p className="text-muted-foreground">Loading...</p> : (
        <>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h1 className="text-2xl font-bold">{batch.name}</h1>
              <p className="text-sm text-muted-foreground">{batch.fileName} &middot; {total.toLocaleString()} rows &middot; {state.replace(/_/g, " ").toLowerCase()}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {state === "PROCESSING" && <Button variant="outline" onClick={() => act.mutate({ path: "pause" })}><Pause className="h-4 w-4" /> Pause</Button>}
              {state === "PAUSED" && <Button onClick={() => act.mutate({ path: "resume" })}><Play className="h-4 w-4" /> Resume</Button>}
              {(status.FAILED ?? 0) > 0 && <Button variant="outline" onClick={() => act.mutate({ path: "retry-failed", ok: (d) => `Retrying ${d.retried} row(s)` })}><RefreshCw className="h-4 w-4" /> Retry {status.FAILED} failed</Button>}
              <Button variant="outline" onClick={() => { if (confirm("Approve all Ready rows? This includes what the AI filled (company, category, composition and other text), so check a few first.")) act.mutate({ path: "approve-clean?includeAiWritten=1", ok: (d) => `Approved ${d.approved} row(s)` }); }}><CheckCircle2 className="h-4 w-4" /> Approve ({(status.READY ?? 0).toLocaleString()})</Button>
              {batch.kind === "CATALOGUE_DESCRIPTIONS"
                ? <span className="self-center text-xs text-muted-foreground">Drafts only - publishing to the website is not switched on yet.</span>
                : <Button onClick={exportCsv}><Download className="h-4 w-4" /> Export approved ({(status.APPROVED ?? 0).toLocaleString()})</Button>}
              <Button variant="outline" onClick={() => { if (confirm("Delete this upload and all its rows? The live catalogue is not affected.")) act.mutate({ path: "", method: "delete" }, { onSuccess: onBack }); }}><Trash2 className="h-4 w-4" /></Button>
            </div>
          </div>

          {batch.lastError && (
            <div className="flex gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700"><AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" /><span>{batch.lastError}</span></div>
          )}
          {!batch.aiConfigured && (
            <div className="rounded-xl border border-yellow-200 bg-yellow-50 p-3 text-sm text-yellow-800">AI is off (no API key on the server). Names are cleaned by rules only; other details are left blank.</div>
          )}

          <div>
            <div className="h-2 rounded-full bg-muted overflow-hidden"><div className="h-full bg-primary transition-all" style={{ width: `${pct}%` }} /></div>
            <p className="mt-1 text-xs text-muted-foreground">{done.toLocaleString()} of {total.toLocaleString()} processed ({pct}%){waiting > 0 && state === "PROCESSING" ? " - running in the background, you can leave this page" : ""}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {FILTERS.map((f) => {
              const n = f.key === "all" ? total
                : f.key === "needs_review" ? status.NEEDS_REVIEW
                : f.key === "ready" ? status.READY
                : f.key === "approved" ? status.APPROVED
                : f.key === "rejected" ? status.REJECTED
                : f.key === "failed" ? status.FAILED
                : f.key === "duplicates" ? (batch.dupCounts?.IN_BATCH ?? 0) + (batch.dupCounts?.EXISTING ?? 0)
                : batch.dupCounts?.OTHER_SELLER;
              return (
                <button key={f.key} onClick={() => { setFilter(f.key); setPage(1); }}
                  className={`px-3 py-1.5 rounded-full text-sm border ${filter === f.key ? "bg-primary text-white border-primary" : "border-border hover:bg-accent/40"}`}>
                  {f.label} <span className="opacity-70">{(n ?? 0).toLocaleString()}</span>
                </button>
              );
            })}
            <div className="ml-auto w-64"><Input placeholder="Search name or SKU" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} /></div>
          </div>

          <div className="rounded-2xl border border-border overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/30 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-3 py-3 text-left">#</th><th className="px-3 py-3 text-left">Original &rarr; Cleaned name</th>
                  <th className="px-3 py-3 text-left">SKU / Seller</th><th className="px-3 py-3 text-left">Company</th>
                  <th className="px-3 py-3 text-left">Category</th><th className="px-3 py-3 text-left">Composition</th>
                  <th className="px-3 py-3 text-left">Flags</th><th className="px-3 py-3 text-left">Status</th><th className="px-3 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-border/40">
                {isLoading ? <tr><td colSpan={9} className="p-8 text-center text-muted-foreground">Loading...</td></tr>
                  : !rowsData?.rows?.length ? <tr><td colSpan={9} className="p-8 text-center text-muted-foreground">Nothing here.</td></tr>
                  : rowsData.rows.map((r: any) => (
                    <tr key={r.id} className="align-top hover:bg-accent/20">
                      <td className="px-3 py-3 text-muted-foreground">{r.rowNumber}</td>
                      <td className="px-3 py-3 min-w-[220px]">
                        {r.originalName !== r.name ? (
                          <div><div className="text-xs text-muted-foreground line-through">{r.originalName}</div>
                            <div className="font-medium flex items-center gap-1"><ArrowRight className="h-3 w-3 text-muted-foreground" />{r.name}</div></div>
                        ) : <div className="font-medium">{r.name}</div>}
                        {r.description && <div className="mt-1 text-xs text-muted-foreground line-clamp-3 max-w-md">{r.description}</div>}
                        {r.dupOfProduct && <div className="mt-1 text-xs text-red-600">On website: {r.dupOfProduct.name} {r.dupOfProduct.sku ? `(${r.dupOfProduct.sku})` : ""}</div>}
                        {r.dupType === "IN_BATCH" && <div className="mt-1 text-xs text-red-600">Same as row {r.dupOfRowNumber}</div>}
                        {r.dupType === "OTHER_SELLER" && <div className="mt-1 text-xs text-yellow-700">Also in row {r.dupOfRowNumber} (other seller)</div>}
                      </td>
                      <td className="px-3 py-3"><div>{r.sku ?? <span className="text-red-500">no SKU yet</span>}</div><div className="text-xs text-muted-foreground">{r.seller}</div></td>
                      <td className="px-3 py-3">{r.company ?? "—"}</td>
                      <td className="px-3 py-3">{[r.category1, r.category2, r.category3].filter(Boolean).join(" / ") || "—"}</td>
                      <td className="px-3 py-3 max-w-[220px]">{r.composition ?? "—"}</td>
                      <td className="px-3 py-3"><div className="flex flex-wrap gap-1">{(r.reasons ?? []).map((x: string) => <Badge key={x} variant={x.startsWith("DUP_EXISTING") || x === "DUP_IN_FILE" ? "error" : "warning"}>{REASON_LABELS[x] ?? x}</Badge>)}</div>{r.lastError && <div className="text-xs text-red-600 mt-1">{r.lastError}</div>}</td>
                      <td className="px-3 py-3"><Badge variant={STATUS_VARIANT[r.status] ?? "default"}>{r.status.replace("_", " ").toLowerCase()}</Badge></td>
                      <td className="px-3 py-3"><Button size="sm" variant="outline" onClick={() => setEditing({ ...r })}>Review</Button></td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
          <Pagination page={page} totalPages={Math.ceil((rowsData?.total ?? 0) / limit)} onPageChange={setPage} />
        </>
      )}

      <Modal open={!!editing} onClose={() => setEditing(null)} title={`Row ${editing?.rowNumber ?? ""}`} maxWidth="max-w-3xl">
        {editing && <RowEditor row={editing} busy={rowAct.isPending} onChange={setEditing} onSubmit={(action) => {
          const { id: rowId, name, sku, seller, company, category1, category2, category3, composition, description, imageUrl,
            pageIntro, faq, directionsForUse, safetyAdvice, sideEffects, therapeuticClass, packSize, storageAndHandling, metaTitle, metaDescription } = editing;
          rowAct.mutate({ rowId, body: { name, sku, seller, company, category1, category2, category3, composition, description, imageUrl,
            pageIntro, faq: faq ?? [], directionsForUse, safetyAdvice, sideEffects, therapeuticClass, packSize, storageAndHandling, metaTitle, metaDescription, action } });
        }} onDup={(action) => rowAct.mutate({ rowId: editing.id, body: { action } })} />}
      </Modal>
    </div>
  );
}

function RowEditor({ row, busy, onChange, onSubmit, onDup }: { row: any; busy: boolean; onChange: (r: any) => void; onSubmit: (action?: string) => void; onDup: (a: string) => void }) {
  const f = (key: string, label: string, wide = false) => (
    <div className={wide ? "col-span-2" : ""}>
      <label className="text-xs font-medium text-muted-foreground">{label}</label>
      <Input value={row[key] ?? ""} onChange={(e) => onChange({ ...row, [key]: e.target.value })} />
    </div>
  );
  const flaggedDup = row.dupType === "IN_BATCH" || row.dupType === "EXISTING";
  const faqs: { question: string; answer: string }[] = Array.isArray(row.faq) ? row.faq : [];
  const setFaq = (i: number, v: { question: string; answer: string }) => onChange({ ...row, faq: faqs.map((x, j) => (j === i ? v : x)) });
  const area = (key: string, label: string, rows: number, wide = false) => (
    <div className={wide ? "col-span-2" : "col-span-2"}>
      <label className="text-xs font-medium text-muted-foreground">{label}</label>
      <textarea className="w-full rounded-lg border border-border bg-transparent px-3 py-2 text-sm" rows={rows} value={row[key] ?? ""} onChange={(e) => onChange({ ...row, [key]: e.target.value })} />
    </div>
  );
  return (
    <div className="space-y-4">
      <p className="text-xs text-muted-foreground">Originally uploaded as: <span className="font-medium text-foreground">{row.originalName}</span></p>
      {/^https?:\/\//.test(row.sourceUrl ?? "") && (
        <p className="text-xs break-all">Source: <a className="text-primary underline" href={row.sourceUrl} target="_blank" rel="noopener noreferrer">{row.sourceUrl}</a></p>
      )}
      {flaggedDup && row.dupDecision !== "NOT_DUPLICATE" && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700 space-y-2">
          <p>{row.dupType === "EXISTING" ? `This looks the same as a product already on the website${row.dupOfProduct ? `: ${row.dupOfProduct.name}` : ""}.` : `This looks the same as row ${row.dupOfRowNumber} from the same seller.`}</p>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" disabled={busy} onClick={() => onDup("not_duplicate")}>Not a duplicate - keep</Button>
            <Button size="sm" variant="outline" disabled={busy} onClick={() => onDup("confirm_duplicate")}>It is a duplicate - reject</Button>
          </div>
        </div>
      )}
      <div className="grid grid-cols-2 gap-3">
        {f("name", "Product name", true)}
        {f("sku", "SKU")}{f("seller", "Seller")}
        {f("company", "Company")}{f("composition", "Chemical composition")}
        {f("category1", "Category 1 (type)")}{f("category2", "Category 2 (form)")}
        {f("category3", "Category 3 (therapeutic class)")}{f("imageUrl", "Image")}
        {area("description", "Description", 2)}
      </div>

      <div className="rounded-xl border border-border p-3 space-y-3">
        <p className="text-sm font-semibold">Product page content</p>
        {(row.reasons ?? []).includes("AI_WRITTEN") && (
          <p className="text-xs text-yellow-800 bg-yellow-50 border border-yellow-200 rounded-lg p-2">Parts of this row were filled by AI. Please check it against the source before approving.</p>
        )}
        <div className="grid grid-cols-2 gap-3">
          {area("pageIntro", "About this product (intro)", 3, true)}
          {f("therapeuticClass", "Therapeutic class")}{f("packSize", "Pack size")}
          {area("directionsForUse", "Directions for use", 2, true)}
          {area("safetyAdvice", "Safety advice", 3, true)}
          {area("sideEffects", "Side effects", 2, true)}
          {area("storageAndHandling", "Storage and handling", 2, true)}
          {f("metaTitle", "SEO title (max 60)", true)}
          {area("metaDescription", "SEO description (max 155)", 2, true)}
        </div>
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-xs font-medium text-muted-foreground">FAQs</label>
            <button type="button" className="text-xs text-primary underline" onClick={() => onChange({ ...row, faq: [...faqs, { question: "", answer: "" }] })}>+ Add question</button>
          </div>
          {faqs.length === 0 && <p className="text-xs text-muted-foreground">None. The website will generate its own FAQs for this product.</p>}
          {faqs.map((p: any, i: number) => (
            <div key={i} className="rounded-lg border border-border p-2 space-y-1.5">
              <Input value={p.question} placeholder="Question" onChange={(e) => setFaq(i, { ...p, question: e.target.value })} />
              <textarea className="w-full rounded-lg border border-border bg-transparent px-3 py-2 text-sm" rows={2} value={p.answer} placeholder="Answer" onChange={(e) => setFaq(i, { ...p, answer: e.target.value })} />
              <button type="button" className="text-xs text-red-600" onClick={() => onChange({ ...row, faq: faqs.filter((_: any, j: number) => j !== i) })}>Remove</button>
            </div>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">Blank intro, FAQs and SEO fields are generated automatically by the website. Blank directions, safety advice, side effects, pack size and storage simply leave that section off the page.</p>
      </div>
      <div className="flex justify-end gap-2">
        <Button variant="outline" disabled={busy} onClick={() => onSubmit("reject")}>Reject</Button>
        <Button variant="outline" disabled={busy} onClick={() => onSubmit()}>Save</Button>
        <Button disabled={busy} onClick={() => onSubmit("approve")}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Save &amp; approve</Button>
      </div>
    </div>
  );
}
