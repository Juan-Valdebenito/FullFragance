import { defineCloudflareConfig } from "@opennextjs/cloudflare";
// R2 en espera hasta habilitar R2 en Cloudflare Dashboard:
// import r2IncrementalCache from "@opennextjs/cloudflare/overrides/incremental-cache/r2-incremental-cache";
// import memoryQueue from "@opennextjs/cloudflare/overrides/queue/memory-queue";

// Las páginas de catálogo usan ISR (revalidate = 3600). R2 guarda las páginas
// y los fetch cacheados entre requests para no consultar Render en cada visita;
// la cola en memoria regenera en segundo plano las que vencieron.
export default defineCloudflareConfig({
  // incrementalCache: r2IncrementalCache,
  // queue: memoryQueue,
});
