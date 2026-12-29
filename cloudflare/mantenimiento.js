// Worker "fullfragance-mantenimiento": cierre temporal del sitio.
//
// Corre en las rutas fullfragance.cl/* y www.fullfragance.cl/*, delante del
// Worker "fullfragance-frontend", que no se modifica. Desde la fecha de UNTIL
// deja pasar todo. Para reabrir antes, borrar esas dos rutas en Cloudflare;
// para extender el cierre, cambiar UNTIL y volver a publicar este Worker.
const UNTIL = Date.parse("2027-01-01T00:00:00-03:00");

// El panel sigue abierto con sus recursos. robots.txt, ads.txt y la
// verificación de Google responden normal: un robots.txt con 503 frena el
// rastreo de todo el sitio.
const OPEN = /^\/((admin|session-api|api-proxy|_next)(\/|$)|(robots\.txt|ads\.txt|icon\.png|logo\.jpeg|favicon\.ico|google[0-9a-f]+(\.html)?)$)/;

const date = new Intl.DateTimeFormat("es-CL", { day: "numeric", month: "long", timeZone: "America/Santiago" }).format(UNTIL);
const HTML = `<!doctype html>
<html lang="es-CL">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Volvemos el ${date} | FullFragance</title>
<style>
*{box-sizing:border-box}
body{margin:0;min-height:100vh;display:flex;flex-direction:column;justify-content:center;padding:32px 24px;background:#15120f;color:#f3ece2;font:17px/1.6 "Segoe UI",Arial,sans-serif}
main{width:100%;max-width:620px;margin:0 auto}
.brand{margin:0 0 40px;letter-spacing:.2em;font-size:15px}
.brand b{color:#e2b97a}
h1{margin:0 0 16px;font-size:clamp(34px,8vw,56px);line-height:1.08;letter-spacing:-.02em;text-wrap:balance}
p{margin:0 0 16px;color:#cfc4b5}
.links{margin-top:32px;display:flex;flex-wrap:wrap;gap:8px 24px}
a{color:#e2b97a;padding:8px 0;text-underline-offset:4px}
a:focus-visible{outline:3px solid #e2b97a;outline-offset:3px}
</style>
</head>
<body>
<main>
<p class="brand">FULL<b>FRAGANCE</b></p>
<h1>Volvemos el ${date}</h1>
<p>Estamos mejorando la infraestructura del sitio. Hasta entonces el comparador de precios no está disponible.</p>
<p>Tu cuenta y tus favoritos no se borran.</p>
<div class="links"><a href="https://www.instagram.com/fullfragance67/">Instagram @fullfragance67</a><a href="mailto:fullfragance67@gmail.com">fullfragance67@gmail.com</a></div>
</main>
</body>
</html>`;

export default {
  async fetch(request) {
    if (Date.now() >= UNTIL || OPEN.test(new URL(request.url).pathname)) return fetch(request);
    // 503 + Retry-After le dice a Google que el cierre es temporal.
    return new Response(request.method === "HEAD" ? null : HTML, {
      status: 503,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Retry-After": new Date(UNTIL).toUTCString(),
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        "X-Frame-Options": "DENY",
      },
    });
  },
};
