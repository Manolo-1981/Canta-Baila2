import { createServerFn } from "@tanstack/react-start";

type Modo = "canto" | "baile" | "ambos";
type Phase = "base" | "extra";
type Estilo = "Bachata" | "Merengue" | "Cumbia" | "Rancheras" | "Navidad";

export type GenInput = {
  imageDataUrl: string;
  estilo: Estilo;
  tema: string;
  letra: string;
  cambio: string;
  modo: Modo;
  phase: Phase;
};

export type StartResult = { ok: true; requestId: string } | { ok: false; error: string };

export type PollResult =
  | { ok: true; status: "pending"; message: string }
  | { ok: true; status: "done"; url: string; message: string }
  | { ok: false; error: string };

const ESTILOS = new Set<Estilo>(["Bachata", "Merengue", "Cumbia", "Rancheras", "Navidad"]);

const STYLE_HINT: Record<Estilo, string> = {
  Bachata: "romantic bachata, a slow hip sway, warm club light and soft guitar",
  Merengue: "bright merengue, quick joyful steps and festive Caribbean energy",
  Cumbia: "cumbia groove, circular steps and warm night-party lamps",
  Rancheras: "ranchera feeling, mariachi mood and a golden stage light",
  Navidad: "Christmas joy, warm string lights and a cozy holiday glow, with no readable text",
};

function clean(value: string, max: number) {
  return value.replace(/\s+/g, " ").trim().slice(0, max);
}

function buildPrompt(input: GenInput) {
  const lock =
    "Keep the exact same person, face, age, clothes and place as the photo. Do not add people. Do not change who they are. Realistic, family-friendly, no logos, no subtitles, no on-screen text.";
  const style = STYLE_HINT[input.estilo];
  const tema = clean(input.tema, 80) || "un momento feliz";
  const letra = clean(input.letra, 800);
  const note = clean(input.cambio, 140) || "que sonría";
  const dance = input.modo === "baile" || (input.phase === "extra" && input.modo !== "canto");

  if (dance) {
    const lead =
      input.phase === "extra"
        ? "Continue seamlessly from this exact frame into a dance."
        : "The person starts dancing to the music.";
    return `${lock} ${lead} Style: ${style}. They smile and dance with natural full-body movement. Theme: ${tema}. Direction: ${note}.`;
  }

  const more =
    input.phase === "extra" ? "Continue the song from this exact frame." : "The person looks into the camera.";
  return `${lock} ${more} They smile and sing in Spanish with clear mouth movement and lip-sync. Style: ${style}. Song theme: ${tema}. They sing these words gently: "${letra}". Direction: ${note}.`;
}

function parseGen(input: GenInput): { ok: true; value: GenInput } | { ok: false; error: string } {
  if (!input || typeof input.imageDataUrl !== "string") {
    return { ok: false, error: "Falta la foto." };
  }
  if (!/^data:image\/(jpeg|jpg|png|webp);base64,[a-z0-9+/=]+$/i.test(input.imageDataUrl)) {
    return { ok: false, error: "La foto tiene que ser JPG, PNG o WebP." };
  }
  if (input.imageDataUrl.length > 1_800_000) {
    return { ok: false, error: "La foto es muy pesada. Prueba con otra." };
  }
  if (!ESTILOS.has(input.estilo)) return { ok: false, error: "Elige un estilo." };
  if (input.modo !== "canto" && input.modo !== "baile" && input.modo !== "ambos") {
    return { ok: false, error: "Elige un modo." };
  }
  if (input.phase !== "base" && input.phase !== "extra") {
    return { ok: false, error: "No se pudo preparar el video." };
  }
  if (input.modo !== "baile" && input.phase === "base" && clean(input.letra, 800).length < 8) {
    return { ok: false, error: "Escribe un poco de letra para cantar." };
  }
  return {
    ok: true,
    value: {
      ...input,
      tema: clean(input.tema, 80),
      letra: clean(input.letra, 800),
      cambio: clean(input.cambio, 140),
    },
  };
}

function readError(status: number, text: string) {
  if (status === 429) return "Grok está ocupado. Espera un momento e intenta otra vez.";
  if (status === 401 || status === 403) return "No se pudo autorizar la generación.";
  try {
    const body = JSON.parse(text) as { error?: { message?: string } | string; message?: string };
    const detail =
      typeof body.error === "string" ? body.error : body.error?.message || body.message || "";
    if (detail) return `No se pudo generar el video. ${String(detail).slice(0, 160)}`;
  } catch {
    /* ignore */
  }
  return "No se pudo generar el video. Intenta de nuevo.";
}

async function postVideo(apiKey: string, body: Record<string, unknown>) {
  const res = await fetch("https://api.x.ai/v1/videos/generations", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  });
  const text = await res.text();
  return { res, text };
}

export const startClip = createServerFn({ method: "POST" })
  .validator((input: GenInput) => input)
  .handler(async ({ data }): Promise<StartResult> => {
    const parsed = parseGen(data);
    if (!parsed.ok) return parsed;

    const apiKey = process.env.XAI_API_KEY;
    if (!apiKey) {
      return { ok: false, error: "Grok no está disponible para generar video en este momento." };
    }

    const duration = parsed.value.phase === "extra" ? 10 : 15;
    const prompt = buildPrompt(parsed.value);
    let payload: Record<string, unknown> = {
      model: "grok-imagine-video-1.5-lite",
      prompt,
      image: { url: parsed.value.imageDataUrl },
      duration,
      resolution: "720p",
      storage_options: {
        filename: `canta-baila-${parsed.value.phase}.mp4`,
        public_url: true,
      },
    };

    try {
      let { res, text } = await postVideo(apiKey, payload);
      if (!res.ok && (res.status === 400 || res.status === 404) && /storage|filename|public_url/i.test(text)) {
        delete payload.storage_options;
        ({ res, text } = await postVideo(apiKey, payload));
      }
      if (!res.ok && (res.status === 400 || res.status === 404) && /model|resolution/i.test(text)) {
        ({ res, text } = await postVideo(apiKey, {
          ...payload,
          model: "grok-imagine-video-1.5",
          resolution: "480p",
        }));
      }
      if (!res.ok) return { ok: false, error: readError(res.status, text) };

      const body = JSON.parse(text) as { request_id?: string; id?: string };
      const requestId = body.request_id || body.id;
      if (!requestId) return { ok: false, error: "Grok no devolvió el video. Intenta de nuevo." };
      return { ok: true, requestId };
    } catch {
      return { ok: false, error: "No hubo respuesta de Grok. Intenta de nuevo." };
    }
  });

export const pollClip = createServerFn({ method: "POST" })
  .validator((input: { requestId: string }) => input)
  .handler(async ({ data }): Promise<PollResult> => {
    if (!/^[\w-]{4,120}$/.test(data.requestId || "")) {
      return { ok: false, error: "No encuentro ese video." };
    }
    const apiKey = process.env.XAI_API_KEY;
    if (!apiKey) {
      return { ok: false, error: "Grok no está disponible para generar video en este momento." };
    }

    try {
      const res = await fetch(`https://api.x.ai/v1/videos/${data.requestId}`, {
        headers: { Authorization: `Bearer ${apiKey}` },
        signal: AbortSignal.timeout(20_000),
      });
      const text = await res.text();
      if (!res.ok) return { ok: false, error: readError(res.status, text) };

      const body = JSON.parse(text) as {
        status?: string;
        state?: string;
        progress?: number;
        error?: { message?: string } | string;
        video?: { url?: string; public_url?: string; file_output?: { public_url?: string } };
        url?: string;
        public_url?: string;
        file_output?: { public_url?: string };
      };
      const status = String(body.status || body.state || "").toLowerCase();
      const url =
        body.video?.file_output?.public_url ||
        body.video?.public_url ||
        body.file_output?.public_url ||
        body.public_url ||
        body.video?.url ||
        body.url ||
        "";
      if (["done", "completed", "succeeded", "success"].includes(status) && url.startsWith("https://")) {
        return { ok: true, status: "done", url, message: "Listo" };
      }
      if (["failed", "error", "expired"].includes(status)) {
        const detail = typeof body.error === "string" ? body.error : body.error?.message;
        return { ok: false, error: detail ? String(detail).slice(0, 160) : "La generación falló." };
      }
      const progress = typeof body.progress === "number" ? Math.round(body.progress) : null;
      return {
        ok: true,
        status: "pending",
        message: progress != null && progress > 0 ? `Generando tu video… ${progress}%` : "Generando tu video…",
      };
    } catch {
      return { ok: true, status: "pending", message: "Generando tu video…" };
    }
  });
