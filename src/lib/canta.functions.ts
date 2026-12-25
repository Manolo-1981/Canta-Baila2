import { createServerFn } from "@tanstack/react-start";

type Modo = "canto" | "baile" | "ambos";
type Phase = "base" | "extra";
type Estilo = "Bachata" | "Merengue" | "Cumbia" | "Rancheras" | "Navidad";

export type GenInput = {
  imageDataUrl: string;
  videoUrl?: string;
  estilo: Estilo;
  tema: string;
  letra: string;
  cambio: string;
  modo: Modo;
  phase: Phase;
  duration: number;
  letraOffset?: number;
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

function lyricsText(value: string, max: number) {
  return value
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, max);
}

export function lyricsSlice(value: string, duration: number, offset = 0) {
  const full = lyricsText(value, 800);
  const start = Math.min(Math.max(0, Math.floor(offset) || 0), full.length);
  const raw = full.slice(start);
  const rest = raw.replace(/^\s+/, "");
  const skipped = raw.length - rest.length;
  const budget = duration >= 15 ? 220 : duration >= 10 ? 150 : 90;
  if (!rest) return { text: "", next: full.length };
  if (rest.length <= budget) return { text: rest, next: full.length };
  let cut = rest.lastIndexOf("\n", budget);
  if (cut < 24) cut = rest.lastIndexOf(" ", budget);
  if (cut < 24) cut = budget;
  const text = rest.slice(0, cut).trim();
  return { text, next: Math.min(full.length, start + skipped + cut) };
}

function spoken(letra: string, tema: string) {
  const line = letra.replace(/"/g, "'").replace(/\s+/g, " ").trim();
  if (!line) return ` The song is called "${tema}". Do not invent new lyrics.`;
  return ` The person sings only these Spanish words, in this order, with clear lip-sync, and says no other words: "${line}". The song is called "${tema}".`;
}

function buildPrompt(input: GenInput) {
  const lock =
    "Keep the exact same person, face, age, clothes and place. Do not add people. Realistic, no logos, no subtitles, no on-screen text.";
  const style = STYLE_HINT[input.estilo];
  const tema = clean(input.tema, 80) || "un momento feliz";
  const letra = lyricsSlice(input.letra, input.duration, input.letraOffset || 0).text;
  const note = clean(input.cambio, 140) || "que sonría";
  const words = spoken(letra, tema);

  if (input.phase === "extra") {
    const from = "Continue from the exact last frame, with no cut.";
    if (input.modo === "baile") {
      return `${lock} ${from} The same person keeps dancing, full body. Style: ${style}. Mood: ${tema}. ${note}.`;
    }
    if (input.modo === "canto") {
      return `${lock} ${from} The same person keeps singing in Spanish.${words} Style: ${style}. ${note}.`;
    }
    return `${lock} ${from} The same person keeps singing in Spanish and dancing at the same time.${words} Style: ${style}. ${note}.`;
  }

  if (input.modo === "baile") {
    return `${lock} The person smiles and dances, full body. Style: ${style}. Mood: ${tema}. ${note}.`;
  }
  if (input.modo === "ambos") {
    return `${lock} The person sings in Spanish and dances at the same time, full body.${words} Style: ${style}. ${note}.`;
  }
  return `${lock} The person looks into the camera and sings in Spanish.${words} Style: ${style}. ${note}.`;
}

function isPublicVideoUrl(value: string) {
  if (!value || value.length > 2048) return false;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password) return false;
    const host = url.hostname.toLowerCase();
    if (host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) return false;
    if (/^(127\.|10\.|192\.168\.|0\.0\.0\.0|\[)/.test(host)) return false;
    return true;
  } catch {
    return false;
  }
}

function parseGen(input: GenInput): { ok: true; value: GenInput } | { ok: false; error: string } {
  if (!input) return { ok: false, error: "No se pudo preparar el video." };
  if (input.phase !== "base" && input.phase !== "extra") {
    return { ok: false, error: "No se pudo preparar el video." };
  }
  if (!ESTILOS.has(input.estilo)) return { ok: false, error: "Elige un estilo." };
  if (input.modo !== "canto" && input.modo !== "baile" && input.modo !== "ambos") {
    return { ok: false, error: "Elige un modo." };
  }

  if (input.phase === "extra") {
    if (!isPublicVideoUrl(input.videoUrl || "")) {
      return { ok: false, error: "Falta el video para continuar desde el último fotograma." };
    }
    if (input.duration !== 6 && input.duration !== 10) {
      return { ok: false, error: "La extensión puede ser de 6 o 10 segundos." };
    }
  } else {
    if (typeof input.imageDataUrl !== "string") return { ok: false, error: "Falta la foto." };
    if (!/^data:image\/(jpeg|jpg|png|webp);base64,[a-z0-9+/=]+$/i.test(input.imageDataUrl)) {
      return { ok: false, error: "La foto tiene que ser JPG, PNG o WebP." };
    }
    if (input.imageDataUrl.length > 1_800_000) {
      return { ok: false, error: "La foto es muy pesada. Prueba con otra." };
    }
    if (input.duration !== 6 && input.duration !== 10 && input.duration !== 15) {
      return { ok: false, error: "Elige 6, 10 o 15 segundos." };
    }
    if (input.modo !== "baile" && lyricsText(input.letra, 800).length < 8) {
      return { ok: false, error: "Escribe un poco de letra para cantar." };
    }
  }

  return {
    ok: true,
    value: {
      ...input,
      imageDataUrl: input.phase === "extra" ? "" : input.imageDataUrl,
      videoUrl: input.phase === "extra" ? input.videoUrl : undefined,
      tema: clean(input.tema, 80),
      letra: lyricsText(input.letra, 800),
      cambio: clean(input.cambio, 140),
    },
  };
}

function readError(status: number, text: string) {
  if (status === 429) return "Grok está ocupado. Espera un momento e intenta otra vez.";
  if (status === 401 || status === 403) return "No se pudo autorizar la generación.";
  const detail = readDetail(text);
  if (detail) return friendly(detail);
  return "No se pudo generar el video. Intenta de nuevo.";
}

function readDetail(text: string) {
  try {
    const body = JSON.parse(text) as { error?: { message?: string } | string; message?: string };
    const detail =
      typeof body.error === "string" ? body.error : body.error?.message || body.message || "";
    return String(detail || "").trim();
  } catch {
    return "";
  }
}

function friendly(detail: string) {
  const text = detail.toLowerCase();
  if (/construct|unable to|could not|internal/.test(text)) {
    return "No se pudo armar el video. Prueba con el comienzo de la letra, o elige 10 o 15 segundos.";
  }
  if (/moderat|content|policy|safety|violat|blocked/.test(text)) {
    return "Esa letra o esa foto no se pudo usar. Prueba con otras palabras.";
  }
  if (/too long|prompt/.test(text) && /long|length|large/.test(text)) {
    return "La letra es muy larga para ese video. Deja solo el comienzo.";
  }
  return `No se pudo generar el video. ${detail.slice(0, 140)}`;
}

async function postVideo(apiKey: string, url: string, body: Record<string, unknown>) {
  const res = await fetch(url, {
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

function readRequestId(text: string) {
  try {
    const body = JSON.parse(text) as { request_id?: string; id?: string };
    return body.request_id || body.id || "";
  } catch {
    return "";
  }
}

async function startExtension(
  apiKey: string,
  prompt: string,
  videoUrl: string,
  duration: number,
): Promise<StartResult> {
  const attempts: { url: string; body: Record<string, unknown> }[] = [
    {
      url: "https://api.x.ai/v1/videos/extensions",
      body: { model: "grok-imagine-video", prompt, duration, video: { url: videoUrl } },
    },
    {
      url: "https://api.x.ai/v1/videos/extensions",
      body: { model: "grok-imagine-video", prompt, duration, video_url: videoUrl },
    },
    {
      url: "https://api.x.ai/v1/videos/extend",
      body: { model: "grok-imagine-video", prompt, duration, video: { url: videoUrl } },
    },
    {
      url: "https://api.x.ai/v1/videos/extensions",
      body: { model: "grok-imagine-video-1.5", prompt, duration, video: { url: videoUrl } },
    },
  ];

  let lastStatus = 500;
  let lastText = "";
  for (const attempt of attempts) {
    const { res, text } = await postVideo(apiKey, attempt.url, attempt.body);
    lastStatus = res.status;
    lastText = text;
    if (res.ok) {
      const requestId = readRequestId(text);
      if (!requestId) return { ok: false, error: "Grok no devolvió la extensión. Intenta de nuevo." };
      return { ok: true, requestId };
    }
    if (res.status === 401 || res.status === 403 || res.status === 429) {
      return { ok: false, error: readError(res.status, text) };
    }
    if (res.status !== 400 && res.status !== 404) break;
  }
  return { ok: false, error: readError(lastStatus, lastText) };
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

    const prompt = buildPrompt(parsed.value);

    if (parsed.value.phase === "extra") {
      try {
        return await startExtension(apiKey, prompt, parsed.value.videoUrl || "", parsed.value.duration);
      } catch {
        return { ok: false, error: "No hubo respuesta de Grok. Intenta de nuevo." };
      }
    }

    let payload: Record<string, unknown> = {
      model: "grok-imagine-video-1.5-lite",
      prompt,
      image: { url: parsed.value.imageDataUrl },
      duration: parsed.value.duration,
      resolution: "720p",
    };

    try {
      let { res, text } = await postVideo(apiKey, "https://api.x.ai/v1/videos/generations", payload);
      if (!res.ok && (res.status === 400 || res.status === 404) && /model|resolution/i.test(text)) {
        ({ res, text } = await postVideo(apiKey, "https://api.x.ai/v1/videos/generations", {
          ...payload,
          model: "grok-imagine-video-1.5",
          resolution: "480p",
        }));
      }
      if (!res.ok) {
        console.error("[canta] start failed", res.status, text.slice(0, 240));
        return { ok: false, error: readError(res.status, text) };
      }

      const requestId = readRequestId(text);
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
        console.error("[canta] poll failed", status, String(detail || "").slice(0, 240));
        return { ok: false, error: detail ? friendly(String(detail)) : "No se pudo armar el video. Intenta otra vez." };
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
