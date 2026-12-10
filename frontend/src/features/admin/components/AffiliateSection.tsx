"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { api } from "@/shared/api/client";
import type { AffiliateLink, AffiliateMatch } from "@/shared/api/types";
import { useAdmin } from "../AdminContext";
import { Panel, SectionHeader } from "./ui";
import styles from "./admin.module.css";
import own from "./AffiliateSection.module.css";

const blank: AffiliateLink = { id: "", name: "", affiliateUrl: "", productId: null, manualPrice: null, priceUpdatedAt: null, category: "perfume", active: true };

export function AffiliateSection() {
  const { items, loadingCatalog } = useAdmin();
  const [links, setLinks] = useState<AffiliateLink[] | null>(null);
  const [report, setReport] = useState<AffiliateMatch[]>([]);
  const [draft, setDraft] = useState<AffiliateLink | null>(null);
  const [filter, setFilter] = useState("");
  const [productQuery, setProductQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const load = useCallback(async () => {
    try {
      const data = await api.adminAffiliateLinks();
      setLinks(data.links); setReport(data.report); setError("");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "No se pudieron cargar los enlaces."); }
  }, []);
  useEffect(() => { const timer = setTimeout(() => { void load(); }, 0); return () => clearTimeout(timer); }, [load]);
  const products = useMemo(() => {
    const query = productQuery.toLocaleLowerCase("es");
    const selected = items.find(item => item.product.id === draft?.productId);
    const matches = items.filter(item => `${item.product.brand} ${item.product.name} ${item.product.unit} ${item.product.id}`.toLocaleLowerCase("es").includes(query)).slice(0, 50);
    return selected && !matches.includes(selected) ? [selected, ...matches] : matches;
  }, [items, productQuery, draft?.productId]);
  const normalized = filter.toLocaleLowerCase("es");
  const visible = links?.filter(link => `${link.name} ${link.productId ?? ""}`.toLocaleLowerCase("es").includes(normalized));
  const suggestion = report.find(row => row.id === draft?.id);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft) return;
    setBusy(true); setError(""); setMessage("");
    try {
      await api.saveAffiliateLink({ ...draft, id: draft.id || undefined });
      setDraft(null); setMessage("Enlace guardado."); await load();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "No se pudo guardar el enlace."); }
    finally { setBusy(false); }
  }
  function edit(link: AffiliateLink) { setDraft({ ...link }); setProductQuery(""); setMessage(""); }

  return (
    <>
      <SectionHeader title="Mercado Libre" description="Enlaces de afiliado y precios manuales en CLP. Aparecen aparte de la comparación automática.">
        <button className={styles.primaryButton} onClick={() => edit(blank)} disabled={busy}>Agregar enlace</button>
      </SectionHeader>
      {error && <p role="alert">{error} <button className={styles.ghostButton} onClick={() => void load()}>Reintentar</button></p>}
      {message && <p role="status">{message}</p>}
      {draft && (
        <Panel title={draft.id ? "Editar enlace" : "Nuevo enlace"}>
          <form className={own.form} onSubmit={save}>
            <label>Nombre del producto<input required maxLength={300} value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })} /></label>
            <label>Enlace de afiliado<input required type="url" placeholder="https://meli.la/…" value={draft.affiliateUrl} onChange={e => setDraft({ ...draft, affiliateUrl: e.target.value })} /></label>
            <label>Categoría<select value={draft.category} onChange={e => setDraft({ ...draft, category: e.target.value as AffiliateLink["category"] })}>
              <option value="perfume">Perfume</option><option value="set">Set</option><option value="body mist">Body mist</option>
            </select></label>
            <label>Buscar producto del catálogo<input value={productQuery} onChange={e => setProductQuery(e.target.value)} placeholder="Marca, nombre, ml o ID" /></label>
            <label>Producto asociado<select value={draft.productId ?? ""} onChange={e => setDraft({ ...draft, productId: e.target.value || null })}>
              <option value="">Sin asociar</option>
              {draft.productId && !items.some(item => item.product.id === draft.productId) && <option value={draft.productId}>{draft.productId} (fuera del catálogo actual)</option>}
              {products.map(({ product }) => <option key={product.id} value={product.id}>{product.brand} · {product.name} · {product.unit} ({product.id})</option>)}
            </select></label>
            <small>{loadingCatalog ? "Cargando catálogo…" : "Hasta 50 resultados. Verifica nombre, concentración y ml antes de asociar."}</small>
            {suggestion && <p>Coincidencia automática: {suggestion.status === "matched" ? "única" : suggestion.status === "ambiguous" ? "ambigua" : "sin coincidencia"}.
              {suggestion.candidates.map(candidate => <button type="button" key={candidate.id} className={styles.ghostButton} onClick={() => setDraft({ ...draft, productId: candidate.id })}>Asociar {candidate.name} · {candidate.unit}</button>)}
            </p>}
            <label>Precio manual (CLP, vacío para quitar)<input type="number" min="1" max="999999999" step="1" value={draft.manualPrice ?? ""} onChange={e => setDraft({ ...draft, manualPrice: e.target.value === "" ? null : Number(e.target.value) })} /></label>
            {draft.priceUpdatedAt && <small>Última actualización del precio: {new Date(draft.priceUpdatedAt).toLocaleString("es-CL")}</small>}
            <label className={own.check}><input type="checkbox" checked={draft.active} onChange={e => setDraft({ ...draft, active: e.target.checked })} /> Activo</label>
            <div className={own.actions}><button className={styles.primaryButton} disabled={busy}>{busy ? "Guardando…" : "Guardar"}</button><button type="button" className={styles.ghostButton} disabled={busy} onClick={() => setDraft(null)}>Cancelar</button></div>
          </form>
        </Panel>
      )}
      <Panel title="Enlaces registrados" meta={links ? `${links.length} enlaces · ${links.filter(link => link.productId).length} asociados` : "Cargando…"}>
        <div className={own.filter}><label>Filtrar enlaces<input value={filter} onChange={e => setFilter(e.target.value)} placeholder="Nombre o ID del producto" /></label></div>
        {links === null ? <p className={styles.empty}>Cargando enlaces…</p> : <ul className={own.list}>
          {visible?.map(link => <li key={link.id}>
            <div><strong>{link.name}</strong><small>{link.category} · {link.active ? "Activo" : "Inactivo"} · {link.productId ? `Producto: ${link.productId}` : "Sin asociar"}</small>
              <a href={link.affiliateUrl} target="_blank" rel="sponsored noopener noreferrer">{link.affiliateUrl}</a>
              <small>{link.manualPrice === null ? "Sin precio manual" : `$${link.manualPrice.toLocaleString("es-CL")} · actualizado manualmente ${link.priceUpdatedAt ? new Date(link.priceUpdatedAt).toLocaleDateString("es-CL") : ""}`}</small></div>
            <button className={styles.ghostButton} disabled={busy} onClick={() => edit(link)}>Editar</button>
          </li>)}
        </ul>}
      </Panel>
    </>
  );
}
