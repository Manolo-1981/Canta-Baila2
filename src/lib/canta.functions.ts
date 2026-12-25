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

function buildPrompt(input: GenInput) {
  const lock =
    "Keep the exact same person, face, age, clothes and place. Do not add people. Do not change who they are. Realistic, no logos, no subtitles, no on-screen text.";
  const style = STYLE_HINT[input.estilo];
  const tema = clean(input.tema, 80) || "un momento feliz";
  const letra = lyricsText(input.letra, 800);
  const note = clean(input.cambio, 140) || "que sonría";
  const sung = letra
    ? ` Title: "${tema}". The title is not lyrics. Sing only the Spanish words below, in this exact order, word for word. Do not rewrite, translate, censor, paraphrase, shorten by changing words, or invent any other line. Do not swap in a different song. If time runs out, stop. Never replace a word. Direction does not change the words. LYRICS: """${letra}"""`
    : ` Title: "${tema}".`;

  if (input.phase === "extra") {
    const from =
      "Continue seamlessly from the exact last frame of this video, with no cut and no reset.";
    if (input.modo === "baile") {
      return `${lock} ${from} The same person keeps dancing, full body, natural steps. Style: ${style}. Mood: ${tema}. Direction: ${note}.`;
    }
    if (input.modo === "canto") {
      return `${lock} ${from} The same person keeps singing in Spanish with clear mouth movement and lip-sync. Style: ${style}.${sung} Direction: ${note}.`;
    }
    return `${lock} ${from} The same person keeps singing in Spanish with clear mouth movement and lip-sync AND dancing at the same time, full body. Do not stop the song. Do not stop the dance. Both happen together for the whole extension. Style: ${style}.${sung} Direction: ${note}.`;
  }

  if (input.modo === "baile") {
    return `${lock} The person smiles and dances to the music with natural full-body movement. Style: ${style}. Mood: ${tema}. Direction: ${note}.`;
  }
  if (input.modo === "ambos") {
    return `${lock} The person looks into the camera, smiles, and sings in Spanish with clear mouth movement and lip-sync while dancing at the same time with natural full-body movement. Do not only sing. Do not only dance. Both happen together. Style: ${style}.${sung} Direction: ${note}.`;
  }
  return `${lock} The person looks into the camera, smiles and sings in Spanish with clear mouth movement and lip-sync. Style: ${style}.${sung} Direction: ${note}.`;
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
      storage_options: {
        filename: "canta-baila-base.mp4",
        public_url: true,
      },
    };

    try {
      let { res, text } = await postVideo(apiKey, "https://api.x.ai/v1/videos/generations", payload);
      if (!res.ok && (res.status === 400 || res.status === 404) && /storage|filename|public_url/i.test(text)) {
        delete payload.storage_options;
        ({ res, text } = await postVideo(apiKey, "https://api.x.ai/v1/videos/generations", payload));
      }
      if (!res.ok && (res.status === 400 || res.status === 404) && /model|resolution/i.test(text)) {
        ({ res, text } = await postVideo(apiKey, "https://api.x.ai/v1/videos/generations", {
          ...payload,
          model: "grok-imagine-video-1.5",
          resolution: "480p",
        }));
      }
      if (!res.ok) return { ok: false, error: readError(res.status, text) };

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
