import { createFileRoute } from "@tanstack/react-router";

const MAX_BYTES = 40 * 1024 * 1024;

function allowedHost(hostname: string) {
  return hostname === "x.ai" || hostname.endsWith(".x.ai");
}

export const Route = createFileRoute("/api/clip")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        let urlText = "";
        try {
          const body = (await request.json()) as { url?: string };
          urlText = typeof body.url === "string" ? body.url : "";
        } catch {
          return new Response("Pedido inválido", { status: 400 });
        }

        let target: URL;
        try {
          target = new URL(urlText);
        } catch {
          return new Response("Enlace inválido", { status: 400 });
        }
        if (target.protocol !== "https:" || !allowedHost(target.hostname)) {
          return new Response("Ese video no se puede preparar", { status: 400 });
        }

        try {
          let current = target;
          let upstream: Response | null = null;
          for (let hop = 0; hop < 3; hop += 1) {
            upstream = await fetch(current, {
              redirect: "manual",
              signal: AbortSignal.timeout(60_000),
            });
            if (upstream.status < 300 || upstream.status >= 400) break;
            const location = upstream.headers.get("location");
            if (!location) break;
            const next = new URL(location, current);
            if (next.protocol !== "https:" || !allowedHost(next.hostname)) {
              return new Response("El video cambió de sitio", { status: 502 });
            }
            current = next;
          }
          if (!upstream || !upstream.ok || !upstream.body) {
            return new Response("No se pudo leer el video", { status: 502 });
          }
          const length = Number(upstream.headers.get("content-length") || 0);
          if (length > MAX_BYTES) {
            return new Response("El video es demasiado pesado", { status: 413 });
          }
          const type = upstream.headers.get("content-type") || "video/mp4";
          return new Response(upstream.body, {
            headers: {
              "Content-Type": type.startsWith("video/") ? type : "video/mp4",
              "Cache-Control": "private, max-age=300",
            },
          });
        } catch {
          return new Response("No se pudo leer el video", { status: 502 });
        }
      },
    },
  },
});
