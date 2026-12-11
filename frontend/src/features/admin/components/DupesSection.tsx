"use client";
import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { api } from "@/shared/api/client";
import type { DupeRelation } from "@/shared/api/types";
import { useAdmin } from "../AdminContext";
import { Panel, SectionHeader } from "./ui";
import styles from "./admin.module.css";
import own from "./AffiliateSection.module.css";

const blank: DupeRelation = { id: "", originalProductId: "", dupeProductId: "", source: "tienda", verified: false, active: true };

export function DupesSection() {
  const { items, loadingCatalog } = useAdmin();
  const [relations, setRelations] = useState<DupeRelation[] | null>(null);
  const [draft, setDraft] = useState<DupeRelation | null>(null);
  const [queries, setQueries] = useState({ originalProductId: "", dupeProductId: "" });
  const [filter, setFilter] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const load = useCallback(async () => {
    try { setRelations((await api.adminDupes()).relations); setError(""); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "No se pudieron cargar los dupes."); }
  }, []);
  useEffect(() => { const timer = setTimeout(() => { void load(); }, 0); return () => clearTimeout(timer); }, [load]);
  const name = (id: string) => {
    const product = items.find(item => item.product.id === id || item.product.aliases?.includes(id))?.product;
    return product ? `${product.brand} · ${product.name} · ${product.unit}` : `${id} (fuera del catálogo actual)`;
  };
  function edit(row: DupeRelation) { setDraft({ ...row }); setQueries({ originalProductId: "", dupeProductId: "" }); setMessage(""); }
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!draft) return;
    setBusy(true); setError("");
    try { await api.saveDupe(draft); setDraft(null); await load(); setMessage("Relación guardada."); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "No se pudo guardar."); }
    finally { setBusy(false); }
  }
  return <>
    <SectionHeader title="Dupes" description="Referencias editoriales de tiendas y pares verificados por FullFragance.">
      <button className={styles.primaryButton} onClick={() => edit(blank)} disabled={busy}>Agregar par</button>
    </SectionHeader>
    {error && <p role="alert">{error} <button onClick={() => void load()}>Reintentar</button></p>}
    {message && <p role="status">{message}</p>}
    {draft && <Panel title={draft.id ? "Editar relación" : "Nuevo par"}>
      <form className={own.form} onSubmit={save}>
        {(["originalProductId", "dupeProductId"] as const).map(field => {
          const label = field === "originalProductId" ? "original" : "dupe";
          const matches = items.filter(({ product }) => product.id === draft[field] || `${product.brand} ${product.name} ${product.unit} ${product.id}`.toLocaleLowerCase("es").includes(queries[field].toLocaleLowerCase("es")));
          const selected = matches.find(({ product }) => product.id === draft[field]);
          const options = [...(selected ? [selected] : []), ...matches.filter(item => item !== selected).slice(0, 50)];
          return <div key={field}>
            <label>Buscar {label}<input value={queries[field]} onChange={e => setQueries({ ...queries, [field]: e.target.value })} placeholder="Marca, nombre, ml o ID" /></label>
            <label>Perfume {label}<select required value={draft[field]} onChange={e => setDraft({ ...draft, [field]: e.target.value })}>
              <option value="">Seleccionar perfume</option>
              {draft[field] && !selected && <option value={draft[field]}>{name(draft[field])}</option>}
              {options.map(({ product }) => <option key={product.id} value={product.id}>{name(product.id)}</option>)}
            </select></label>
          </div>;
        })}
        <small>{loadingCatalog ? "Cargando catálogo…" : "Hasta 50 resultados por búsqueda. Revisa versión, concentración y tamaño."}</small>
        <label className={own.check}><input type="checkbox" checked={draft.verified} onChange={e => setDraft({ ...draft, verified: e.target.checked, source: e.target.checked ? "verificado" : "tienda" })} /> Verificado por FullFragance</label>
        <label className={own.check}><input type="checkbox" checked={draft.active} onChange={e => setDraft({ ...draft, active: e.target.checked })} /> Activo</label>
        <div className={own.actions}><button className={styles.primaryButton} disabled={busy || loadingCatalog}>{busy ? "Guardando…" : "Guardar"}</button><button type="button" className={styles.ghostButton} onClick={() => setDraft(null)} disabled={busy}>Cancelar</button></div>
      </form>
    </Panel>}
    <Panel title="Relaciones registradas" meta={relations ? `${relations.length} pares` : "Cargando…"}>
      <div className={own.filter}><label>Buscar relaciones<input value={filter} onChange={e => setFilter(e.target.value)} placeholder="Original o dupe" /></label></div>
      <ul className={own.list}>{relations?.filter(row => `${name(row.originalProductId)} ${name(row.dupeProductId)}`.toLocaleLowerCase("es").includes(filter.toLocaleLowerCase("es"))).map(row => <li key={row.id}>
        <div><strong>{name(row.dupeProductId)}</strong><small>Inspirado en {name(row.originalProductId)}</small><small>{row.active ? "Activo" : "Inactivo"} · {row.verified ? "Verificado por FullFragance" : "Dato de la tienda"}</small>
          {row.updatedAt && <small>Actualizado: {new Date(row.updatedAt).toLocaleString("es-CL")}</small>}</div>
        <button className={styles.ghostButton} onClick={() => edit(row)} disabled={busy}>Editar</button>
      </li>)}</ul>
      {relations?.length === 0 && <p>Sin relaciones registradas.</p>}
    </Panel>
  </>;
}
