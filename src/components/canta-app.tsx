import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import {
  Camera,
  Clapperboard,
  ClipboardPaste,
  Clock,
  Copy,
  Download,
  Film,
  Home,
  ImagePlus,
  Mic,
  Music,
  PersonStanding,
  Plus,
  Save,
  Share2,
  Smartphone,
  Sparkles,
  Trash2,
  UserRound,
} from "lucide-react";
import { lyricsSlice, pollClip, startClip, type GenInput } from "@/lib/canta.functions";
import { previewPathPrefix } from "@/lib/preview-path-prefix";
import {
  ESTILOS,
  useCanta,
  type SavedVideo,
  type Tab,
} from "@/lib/canta-store";

function fileToPhoto(file: File) {
  return new Promise<string>((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const max = 768;
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(2, Math.round(img.width * scale));
      canvas.height = Math.max(2, Math.round(img.height * scale));
      const ctx = canvas.getContext("2d");
      URL.revokeObjectURL(url);
      if (!ctx) {
        reject(new Error("No se pudo leer la foto."));
        return;
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL("image/jpeg", 0.82));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("No se pudo leer la foto."));
    };
    img.src = url;
  });
}

function clock(seconds: number) {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

async function waitForClip(requestId: string, onTick: (message: string) => void) {
  const started = Date.now();
  while (Date.now() - started < 4 * 60 * 1000) {
    const result = await pollClip({ data: { requestId } });
    if (!result.ok) throw new Error(result.error);
    if (result.status === "done") return result.url;
    onTick(result.message);
    await new Promise((resolve) => setTimeout(resolve, 4000));
  }
  throw new Error("Está tardando demasiado. Intenta otra vez en un momento.");
}

export function CantaApp() {
  const state = useCanta();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [clips, setClips] = useState<string[]>([]);
  const [clipIndex, setClipIndex] = useState(0);
  const [showExtend, setShowExtend] = useState(false);
  const [extended, setExtended] = useState(false);
  const [showSave, setShowSave] = useState(false);
  const [savedFlash, setSavedFlash] = useState(false);

  useEffect(() => {
    void useCanta.persist.rehydrate();
  }, []);

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    if (location.hostname === "127.0.0.1" || location.hostname === "localhost") return;
    const prefix = previewPathPrefix(location.hostname, location.pathname) ?? "";
    void navigator.serviceWorker.register(`${prefix}/sw.js`).catch(() => undefined);
  }, []);

  useEffect(() => {
    const node = videoRef.current;
    const url = clips[clipIndex];
    if (!node || !url) return;
    node.src = url;
    void node.play().catch(() => {
      setStatus("Tu video está listo. Toca play.");
    });
  }, [clips, clipIndex]);

  const segundos = state.segundos === 6 || state.segundos === 10 || state.segundos === 15 ? state.segundos : 15;
  const extra = state.extra === 6 || state.extra === 10 ? state.extra : 0;
  const extendOn = extra > 0;
  const total = segundos + extra;
  const together = state.modo === "ambos";
  const detail = together
    ? extendOn
      ? `${segundos}s cantando y bailando + ${extra}s desde el último fotograma`
      : `${segundos}s cantando y bailando juntos`
    : state.modo === "baile"
      ? extendOn
        ? `${segundos}s de baile + ${extra}s desde el último fotograma`
        : `${segundos}s de baile`
      : extendOn
        ? `${segundos}s de canto + ${extra}s desde el último fotograma`
        : `${segundos}s de canto`;

  function go(tab: Tab) {
    state.setTab(tab);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    if (file.type.startsWith("video/") || /\.(mp4|mov|webm|mkv|m4v)$/i.test(file.name)) {
      setStatus("Eso es un video. Elige una foto en Galería o tócala con Cámara.");
      return;
    }
    try {
      const photo = await fileToPhoto(file);
      state.setPhoto(photo);
      setStatus("Foto lista. Escribe el nombre, la letra y los segundos.");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "No se pudo leer la foto.");
    }
  }

  async function runClip(imageDataUrl: string, phase: GenInput["phase"], videoUrl?: string) {
    const started = await startClip({
      data: {
        imageDataUrl,
        videoUrl,
        estilo: state.estilo,
        tema: state.tema,
        letra: state.letra,
        cambio: state.cambio,
        modo: state.modo,
        phase,
        duration: phase === "extra" ? extra : segundos,
        letraOffset: phase === "extra" ? lyricsSlice(state.letra, segundos, 0).next : 0,
      },
    });
    if (!started.ok) throw new Error(started.error);
    return waitForClip(started.requestId, setStatus);
  }

  async function generar() {
    if (!state.photo) {
      setStatus("Primero sube tu foto.");
      return;
    }
    setBusy(true);
    setShowExtend(false);
    setExtended(false);
    setShowSave(false);
    setClips([]);
    setStatus(`Generando tus ${segundos}s… puede tardar uno o dos minutos.`);
    try {
      const url = await runClip(state.photo, "base");
      setClips([url]);
      setClipIndex(0);
      setShowSave(true);
      setStatus(
        extendOn
          ? together
            ? `Listo. Al terminar puedes sumar ${extra}s cantando y bailando desde el último fotograma.`
            : `Listo. Al terminar puedes sumar ${extra}s desde el último fotograma.`
          : `Listo. ${segundos}s.`,
      );
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "No se pudo generar.");
    } finally {
      setBusy(false);
    }
  }

  async function extender() {
    const source = clips[clips.length - 1];
    if (!source || !source.startsWith("https://")) {
      setStatus("No encuentro el video para continuar desde el último fotograma.");
      return;
    }
    setBusy(true);
    setShowExtend(false);
    setStatus(
      together
        ? `Extendiendo ${extra}s desde el último fotograma, cantando y bailando…`
        : state.modo === "baile"
          ? `Extendiendo ${extra}s de baile desde el último fotograma…`
          : `Extendiendo ${extra}s de canto desde el último fotograma…`,
    );
    try {
      const url = await runClip("", "extra", source);
      setClips([url]);
      setClipIndex(0);
      setExtended(true);
      setShowSave(true);
      setStatus(
        together
          ? `Listo. ${total}s seguidos: canto y baile juntos desde el último fotograma.`
          : `Listo. ${total}s seguidos desde el último fotograma.`,
      );
    } catch (error) {
      setShowExtend(true);
      setStatus(error instanceof Error ? error.message : "No se pudo extender.");
    } finally {
      setBusy(false);
    }
  }

  function onEnded() {
    if (clipIndex < clips.length - 1) {
      setClipIndex((index) => index + 1);
      return;
    }
    if (extendOn && !extended) {
      setShowExtend(true);
      setStatus(
        together
          ? `Se quedó en el último fotograma. ¿Sumas ${extra}s cantando y bailando?`
          : `Se quedó en el último fotograma. ¿Sumas ${extra}s?`,
      );
      return;
    }
    setShowSave(true);
    setStatus(extended ? `Listo. ${total}s en total.` : `Listo. ${segundos}s.`);
  }

  function guardar() {
    if (!clips.length) return;
    state.saveVideo({
      tema: state.tema.trim() || state.estilo,
      estilo: state.estilo,
      modo: state.modo,
      seconds: extended ? total : segundos,
      clips,
      photo: state.photo,
    });
    setSavedFlash(true);
    setStatus("Guardado en Mis Videos.");
    go("videos");
  }

  return (
    <div className="min-h-dvh bg-blush text-ink">
      <div className="mx-auto min-h-dvh w-full max-w-md bg-surface px-4 pt-4 pb-32">
        <header className="flex items-center gap-3">
          <div className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-primary text-on-primary">
            <Music className="size-6" strokeWidth={2.4} aria-hidden />
          </div>
          <div>
            <h1 className="font-display text-2xl leading-none font-bold tracking-tight">
              Canta <span className="text-primary">+ Baila</span>
            </h1>
            <p className="mt-1 text-xs text-muted">Tu foto, tu música, tu momento</p>
          </div>
        </header>

        <InstallPhone />

        {state.tab === "inicio" ? (
          <>
            <CreateView
              videoRef={videoRef}
              status={status}
              busy={busy}
              clips={clips}
              showExtend={showExtend}
              showSave={showSave}
              total={total}
              detail={detail}
              onFile={(file) => void onFile(file)}
              onGenerate={() => void generar()}
              onExtend={() => void extender()}
              onSave={guardar}
              onEnded={onEnded}
            />
            <VideoIndex />
          </>
        ) : null}

        {state.tab === "videos" ? <VideosView savedFlash={savedFlash} /> : null}
        {state.tab === "perfil" ? <ProfileView /> : null}

        <footer className="mt-6 text-center">
          <p className="font-display text-sm font-bold tracking-widest">MVB</p>
          <p className="mt-1 text-xs tracking-wide text-muted">CANTA · BAILA · BRILLA · v2.4</p>
        </footer>
      </div>

      <nav className="fixed bottom-0 left-1/2 z-20 flex w-full max-w-md -translate-x-1/2 justify-around border-t border-line bg-surface px-2 pt-2 pb-4 text-center text-xs font-semibold">
        <NavButton active={state.tab === "inicio"} label="Inicio" onClick={() => go("inicio")}>
          <Home className="mx-auto size-5" aria-hidden />
        </NavButton>
        <NavButton active={state.tab === "videos"} label="Mis Videos" onClick={() => go("videos")}>
          <Clapperboard className="mx-auto size-5" aria-hidden />
        </NavButton>
        <NavButton active={false} label="Crear" onClick={() => go("inicio")}>
          <Plus className="mx-auto size-5" aria-hidden />
        </NavButton>
        <NavButton active={state.tab === "perfil"} label="Perfil" onClick={() => go("perfil")}>
          <UserRound className="mx-auto size-5" aria-hidden />
        </NavButton>
      </nav>
    </div>
  );
}

function InstallPhone() {
  const [ready, setReady] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [note, setNote] = useState("");

  useEffect(() => {
    const nav = navigator as Navigator & { standalone?: boolean };
    const standalone = window.matchMedia("(display-mode: standalone)").matches || nav.standalone === true;
    if (standalone) setInstalled(true);

    function onPrompt(event: Event) {
      event.preventDefault();
      setReady(event as BeforeInstallPromptEvent);
    }
    function onInstalled() {
      setInstalled(true);
      setNote("Canta + Baila quedó en las aplicaciones del teléfono.");
    }
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  async function agregar() {
    if (ready) {
      await ready.prompt();
      const choice = await ready.userChoice;
      setReady(null);
      if (choice.outcome === "accepted") {
        setInstalled(true);
        setNote("Canta + Baila quedó en las aplicaciones del teléfono.");
      }
      return;
    }
    if (/iphone|ipad|ipod/i.test(navigator.userAgent)) {
      const prefix = previewPathPrefix(location.hostname, location.pathname) ?? "";
      window.location.assign(`${prefix}/?install=1&platform=ios`);
      return;
    }
    setNote(
      "En el menú del navegador elige Instalar aplicación o Agregar a pantalla de inicio.",
    );
  }

  return (
    <section className="mt-4 rounded-2xl border border-line bg-blush px-3 py-3">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-1 text-sm font-extrabold">
            <Smartphone className="size-4 text-primary" aria-hidden />
            Aplicaciones del teléfono
          </p>
          <p className="mt-1 text-xs text-muted">Instálala en la pantalla de inicio.</p>
        </div>
        <button
          type="button"
          onClick={() => void agregar()}
          disabled={installed}
          className="shrink-0 rounded-xl bg-primary px-3 py-2 text-xs font-extrabold text-on-primary disabled:opacity-60"
        >
          {installed ? "Instalada" : "Agregar"}
        </button>
      </div>
      {note ? <p className="mt-2 text-xs text-muted">{note}</p> : null}
    </section>
  );
}

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

function NavButton({
  active,
  label,
  onClick,
  children,
}: {
  active: boolean;
  label: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`min-w-16 rounded-xl px-3 py-1.5 ${active ? "bg-blush-2 text-primary" : "text-ink"}`}
    >
      {children}
      <span className="mt-0.5 block">{label}</span>
    </button>
  );
}

function CreateView({
  videoRef,
  status,
  busy,
  clips,
  showExtend,
  showSave,
  total,
  detail,
  onFile,
  onGenerate,
  onExtend,
  onSave,
  onEnded,
}: {
  videoRef: RefObject<HTMLVideoElement | null>;
  status: string;
  busy: boolean;
  clips: string[];
  showExtend: boolean;
  showSave: boolean;
  total: number;
  detail: string;
  onFile: (file: File | undefined) => void;
  onGenerate: () => void;
  onExtend: () => void;
  onSave: () => void;
  onEnded: () => void;
}) {
  const photo = useCanta((s) => s.photo);
  const modo = useCanta((s) => s.modo);
  const estilo = useCanta((s) => s.estilo);
  const tema = useCanta((s) => s.tema);
  const letra = useCanta((s) => s.letra);
  const cambio = useCanta((s) => s.cambio);
  const segundos = useCanta((s) => s.segundos);
  const extra = useCanta((s) => s.extra);
  const setModo = useCanta((s) => s.setModo);
  const setEstilo = useCanta((s) => s.setEstilo);
  const setTema = useCanta((s) => s.setTema);
  const setLetra = useCanta((s) => s.setLetra);
  const setCambio = useCanta((s) => s.setCambio);
  const setSegundos = useCanta((s) => s.setSegundos);
  const setExtra = useCanta((s) => s.setExtra);
  const [letraNota, setLetraNota] = useState("");
  const segundosOk = segundos === 6 || segundos === 10 || segundos === 15 ? segundos : 15;
  const extraOk = extra === 6 || extra === 10 ? extra : 0;
  const canto = lyricsSlice(letra, segundosOk, 0);
  const sigue = extraOk ? lyricsSlice(letra, extraOk, canto.next) : { text: "", next: canto.next };
  const cantoLine = canto.text.replace(/\s+/g, " ");
  const sigueLine = sigue.text.replace(/\s+/g, " ");

  async function copiarLetra() {
    const text = letra.trim();
    if (!text) {
      setLetraNota("Escribe la letra primero.");
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      setLetraNota("Letra copiada.");
      return;
    } catch {
      const node = document.getElementById("letra");
      if (node instanceof HTMLTextAreaElement) {
        node.focus();
        node.select();
        if (document.execCommand("copy")) {
          setLetraNota("Letra copiada.");
          return;
        }
      }
      setLetraNota("No se pudo copiar.");
    }
  }

  async function pegarLetra() {
    try {
      const text = (await navigator.clipboard.readText()).replace(/\r\n/g, "\n").trim();
      if (!text) {
        setLetraNota("No hay texto para pegar.");
        return;
      }
      setLetra(text.slice(0, 800));
      setLetraNota("Letra pegada.");
    } catch {
      document.getElementById("letra")?.focus();
      setLetraNota("Toca el recuadro y pega la letra ahí.");
    }
  }

  return (
    <section className="mt-4">
      <p className="text-sm font-extrabold">Tu foto</p>
      <p className="mt-1 text-xs text-muted">Galería abre fotos. Cámara toma una. No uses un video.</p>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <label className="flex cursor-pointer items-center justify-center gap-2 rounded-2xl bg-primary px-3 py-3 text-sm font-extrabold text-on-primary">
          <ImagePlus className="size-4" aria-hidden />
          Galería
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.jpg,.jpeg,.png,.webp,.heic"
            className="sr-only"
            onChange={(event) => {
              onFile(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
        </label>
        <label className="flex cursor-pointer items-center justify-center gap-2 rounded-2xl border-2 border-primary px-3 py-3 text-sm font-extrabold text-primary">
          <Camera className="size-4" aria-hidden />
          Cámara
          <input
            type="file"
            accept="image/*"
            capture="user"
            className="sr-only"
            onChange={(event) => {
              onFile(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
        </label>
      </div>

      <div className="relative mt-3 h-56 overflow-hidden rounded-2xl bg-blush">
        {photo ? (
          <img src={photo} alt="Tu foto" className="h-full w-full object-cover" />
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-muted">
            <ImagePlus className="size-8" aria-hidden />
            <p className="text-sm font-semibold">Tu foto aparece aquí</p>
          </div>
        )}
        <span className="absolute bottom-3 left-3 rounded-full bg-ink/70 px-3 py-1 text-xs font-semibold text-on-primary">
          {estilo}
        </span>
      </div>

      <label className="mt-4 block text-sm font-extrabold" htmlFor="tema">
        Nombre de la canción
      </label>
      <input
        id="tema"
        value={tema}
        onChange={(event) => setTema(event.target.value)}
        placeholder="Ej: Amor en Navidad"
        enterKeyHint="next"
        autoComplete="off"
        className="mt-2 w-full rounded-xl border border-line bg-surface px-3 py-3 text-base outline-none focus:border-primary"
      />

      <div className="mt-3 flex items-center justify-between gap-3">
        <label className="text-sm font-extrabold" htmlFor="letra">
          Letra de la canción
        </label>
        <span className="flex shrink-0 gap-3">
          <button
            type="button"
            onClick={() => void copiarLetra()}
            className="flex items-center gap-1 text-xs font-extrabold text-primary"
          >
            <Copy className="size-3.5" aria-hidden />
            Copiar
          </button>
          <button
            type="button"
            onClick={() => void pegarLetra()}
            className="flex items-center gap-1 text-xs font-extrabold text-primary"
          >
            <ClipboardPaste className="size-3.5" aria-hidden />
            Pegar
          </button>
        </span>
      </div>
      <textarea
        id="letra"
        value={letra}
        maxLength={800}
        placeholder="Escribe o pega aquí la letra"
        enterKeyHint="done"
        onChange={(event) => {
          setLetra(event.target.value);
          if (letraNota) setLetraNota("");
        }}
        onPaste={(event) => {
          const text = event.clipboardData.getData("text");
          if (!text) return;
          event.preventDefault();
          const start = event.currentTarget.selectionStart ?? letra.length;
          const end = event.currentTarget.selectionEnd ?? letra.length;
          setLetra((letra.slice(0, start) + text + letra.slice(end)).slice(0, 800));
          setLetraNota("Letra pegada.");
        }}
        className="mt-2 h-28 w-full resize-none rounded-xl border border-line bg-surface px-3 py-3 text-base outline-none select-text focus:border-primary"
      />
      {letraNota ? <p className="mt-1 text-xs text-muted">{letraNota}</p> : null}
      <p className="mt-1 text-xs text-muted">
        {modo !== "baile" && canto.text
          ? canto.next < letra.trim().length
            ? `En estos ${segundos}s se canta solo esto, tal cual: "${cantoLine}".`
            : "Se canta esta letra tal cual, sin cambiar palabras."
          : "Si la letra es larga, el video canta el comienzo, palabra por palabra."}
        {modo !== "baile" && sigueLine ? ` La extensión sigue con: "${sigueLine}".` : ""}
      </p>

      <h2 className="mt-4 flex items-center gap-1 text-sm font-extrabold">
        <Clock className="size-4 text-primary" aria-hidden />
        Segundos
      </h2>
      <div className="mt-2 grid grid-cols-3 gap-2">
        {([6, 10, 15] as const).map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => setSegundos(n)}
            className={`rounded-xl border-2 px-2 py-3 text-center text-sm font-extrabold ${
              segundos === n ? "border-primary bg-blush-2" : "border-line bg-surface"
            }`}
          >
            {n}s
          </button>
        ))}
      </div>
      <p className="mt-3 text-xs font-extrabold">Extensión desde el último fotograma</p>
      <div className="mt-2 grid grid-cols-3 gap-2">
        {([0, 6, 10] as const).map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => setExtra(n)}
            className={`rounded-xl border-2 px-2 py-3 text-center text-xs font-extrabold ${
              extra === n ? "border-primary bg-blush-2" : "border-line bg-surface"
            }`}
          >
            {n === 0 ? "Sin extra" : `+${n}s`}
          </button>
        ))}
      </div>

      <div className="mt-3 grid grid-cols-3 gap-2">
        <ModeButton
          active={modo === "canto"}
          title="Solo Canto"
          hint="Canta con tu foto"
          onClick={() => setModo("canto")}
        >
          <Mic className="mx-auto size-5" aria-hidden />
        </ModeButton>
        <ModeButton
          active={modo === "baile"}
          title="Solo Baile"
          hint="Baila al ritmo"
          onClick={() => setModo("baile")}
        >
          <PersonStanding className="mx-auto size-5" aria-hidden />
        </ModeButton>
        <ModeButton
          active={modo === "ambos"}
          title="Canto y Baile"
          hint="Las dos cosas"
          onClick={() => setModo("ambos")}
        >
          <span className="mx-auto flex items-center justify-center gap-0.5">
            <Mic className="size-4" aria-hidden />
            <PersonStanding className="size-4" aria-hidden />
          </span>
        </ModeButton>
      </div>

      <h2 className="mt-4 text-sm font-extrabold">Elige tu estilo</h2>
      <div className="mt-2 flex gap-3 overflow-x-auto pb-1">
        {ESTILOS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setEstilo(item.id)}
            className="w-16 shrink-0 text-center"
          >
            <span
              className={`mx-auto block size-16 overflow-hidden rounded-full border-4 ${
                estilo === item.id ? "border-primary" : "border-line"
              }`}
            >
              <img
                src={item.image}
                alt=""
                loading="lazy"
                decoding="async"
                className="h-full w-full object-cover"
              />
            </span>
            <span className="mt-1 block text-xs font-semibold">
              {item.id}
              {estilo === item.id ? " ✓" : ""}
            </span>
          </button>
        ))}
      </div>

      <label className="mt-3 block text-sm font-extrabold" htmlFor="cambio">
        Qué quieres cambiar
      </label>
      <input
        id="cambio"
        value={cambio}
        onChange={(event) => setCambio(event.target.value)}
        placeholder="Que sonría y baile"
        autoComplete="off"
        className="mt-2 w-full rounded-xl border border-line bg-surface px-3 py-3 text-base outline-none focus:border-primary"
      />

      <div className="mt-3 rounded-full bg-blush px-4 py-3 text-center text-sm font-extrabold">
        Total:{" "}
        <span className="rounded-full bg-primary px-3 py-1 text-on-primary">{total}s total</span>
        <span className="mt-1 block text-xs font-medium text-muted">{detail}</span>
      </div>

      <button
        type="button"
        onClick={onGenerate}
        disabled={busy}
        className="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl bg-primary px-4 py-3.5 text-base font-extrabold text-on-primary disabled:opacity-60"
      >
        <Sparkles className="size-5" aria-hidden />
        {busy ? "Generando…" : `Generar ${segundos}s`}
      </button>
      <p className="mt-2 text-center text-sm text-muted" aria-live="polite">
        {status || "Grok anima tu foto. El video puede tardar uno o dos minutos."}
      </p>

      {clips.length ? (
        <video
          ref={videoRef}
          controls
          playsInline
          onEnded={onEnded}
          className="mt-3 w-full rounded-2xl bg-ink"
        />
      ) : null}

      {clips.length ? (
        <ClipActions clips={clips} tema={tema.trim() || estilo} />
      ) : null}

      {showExtend ? (
        <button
          type="button"
          onClick={onExtend}
          disabled={busy}
          className="mt-3 w-full rounded-2xl bg-ink px-4 py-3.5 text-center text-base leading-snug font-extrabold text-on-primary disabled:opacity-60"
        >
          Extender +{extra}s desde el último fotograma
          {modo === "ambos" ? ", cantando y bailando" : ""}
        </button>
      ) : null}

      {showSave && clips.length ? (
        <button
          type="button"
          onClick={onSave}
          className="mt-2 flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-primary bg-surface px-4 py-3 text-sm font-extrabold text-primary"
        >
          <Save className="size-4" aria-hidden />
          Guardar en Mis Videos
        </button>
      ) : null}
    </section>
  );
}

function ModeButton({
  active,
  title,
  hint,
  onClick,
  children,
}: {
  active: boolean;
  title: string;
  hint: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-2xl border-2 px-1 py-3 text-center ${
        active ? "border-primary bg-blush-2" : "border-line bg-blush"
      }`}
    >
      {children}
      <span className="mt-1 block text-xs font-extrabold">{title}</span>
      <span className="mt-0.5 block text-xs leading-tight text-muted">{hint}</span>
    </button>
  );
}

function VideosView({ savedFlash }: { savedFlash: boolean }) {
  const videos = useCanta((s) => s.videos);
  const removeVideo = useCanta((s) => s.removeVideo);

  return (
    <section className="mt-5">
      <h2 className="flex items-center gap-2 text-base font-extrabold">
        <Film className="size-5 text-primary" aria-hidden />
        Mis videos guardados
      </h2>
      <p className="mt-1 text-sm text-muted">
        {savedFlash
          ? "Quedó en Mis Videos. Descárgalo: el archivo va a la carpeta Descargas."
          : "Los videos de esta app están aquí. Descárgalos o compártelos."}
      </p>
      {videos.length === 0 ? (
        <div className="mt-4 rounded-2xl bg-blush px-4 py-8 text-center">
          <Clapperboard className="mx-auto size-8 text-primary" aria-hidden />
          <p className="mt-2 text-sm font-semibold">Todavía no hay videos</p>
          <p className="mt-1 text-xs text-muted">Genera uno en Inicio y guárdalo.</p>
        </div>
      ) : (
        <ul className="mt-4 grid grid-cols-2 gap-3">
          {videos.map((video) => (
            <VideoCard key={video.id} video={video} onRemove={() => removeVideo(video.id)} />
          ))}
        </ul>
      )}
    </section>
  );
}

function clipName(tema: string, index: number, total: number) {
  const slug =
    tema
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 40) || "canta-baila";
  return total > 1 ? `${slug}-${index + 1}.mp4` : `${slug}.mp4`;
}

async function loadClipFile(url: string, name: string) {
  let blob: Blob | null = null;
  try {
    const direct = await fetch(url);
    if (direct.ok) blob = await direct.blob();
  } catch {
    blob = null;
  }
  if (!blob) {
    const prefix = previewPathPrefix(location.hostname, location.pathname) ?? "";
    const proxied = await fetch(`${prefix}/api/clip`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url }),
    });
    if (!proxied.ok) throw new Error("No se pudo preparar el video.");
    blob = await proxied.blob();
  }
  const type = blob.type.startsWith("video/") ? blob.type : "video/mp4";
  return new File([blob], name, { type });
}

function downloadFile(file: File) {
  const href = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = href;
  link.download = file.name;
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(href), 60_000);
}

type SavePicker = (options: {
  suggestedName?: string;
  types?: { description?: string; accept: Record<string, string[]> }[];
}) => Promise<{
  createWritable: () => Promise<{ write: (data: Blob) => Promise<void>; close: () => Promise<void> }>;
}>;

async function saveFiles(files: File[]) {
  const picker = (window as Window & { showSaveFilePicker?: SavePicker }).showSaveFilePicker;
  if (picker && files.length === 1) {
    try {
      const handle = await picker({
        suggestedName: files[0]?.name,
        types: [{ description: "Video MP4", accept: { "video/mp4": [".mp4"] } }],
      });
      const writable = await handle.createWritable();
      await writable.write(files[0] as Blob);
      await writable.close();
      return "picked" as const;
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return "cancel" as const;
    }
  }
  for (const file of files) downloadFile(file);
  return "downloaded" as const;
}

function ClipActions({ clips, tema }: { clips: string[]; tema: string }) {
  const [files, setFiles] = useState<File[]>([]);
  const [hrefs, setHrefs] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const hrefsRef = useRef<string[]>([]);

  useEffect(
    () => () => {
      for (const href of hrefsRef.current) URL.revokeObjectURL(href);
    },
    [],
  );

  async function prepare() {
    if (files.length) return files;
    setBusy(true);
    setNote("Preparando el archivo…");
    try {
      const next: File[] = [];
      for (let index = 0; index < clips.length; index += 1) {
        const clip = clips[index];
        if (!clip) continue;
        next.push(await loadClipFile(clip, clipName(tema, index, clips.length)));
      }
      if (!next.length) throw new Error("No hay video para guardar.");
      for (const href of hrefsRef.current) URL.revokeObjectURL(href);
      const urls = next.map((file) => URL.createObjectURL(file));
      hrefsRef.current = urls;
      setFiles(next);
      setHrefs(urls);
      return next;
    } catch (error) {
      setNote(error instanceof Error ? error.message : "No se pudo preparar el video.");
      return [];
    } finally {
      setBusy(false);
    }
  }

  async function descargar() {
    const ready = await prepare();
    if (!ready.length) return;
    const saved = await saveFiles(ready);
    const names = ready.map((file) => file.name).join(" y ");
    if (saved === "cancel") return;
    if (saved === "picked") {
      setNote(`Guardado: ${names}. Quedó en la carpeta que elegiste. También sigue en esta app.`);
      return;
    }
    setNote(`Descarga iniciada: ${names}. Búscalo en Descargas del teléfono. Sigue en Inicio y en Mis Videos.`);
  }

  async function compartir() {
    const ready = await prepare();
    if (!ready.length) return;
    if (navigator.canShare?.({ files: ready })) {
      try {
        await navigator.share({
          files: ready,
          title: tema,
          text: `${tema} · Canta + Baila`,
        });
        setNote("Elige WhatsApp u otra app en la hoja que se abrió.");
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
      }
    }
    const saved = await saveFiles(ready);
    if (saved === "cancel") return;
    setNote(
      saved === "picked"
        ? "No se abrió compartir. El archivo quedó en la carpeta que elegiste: envíalo desde ahí."
        : "No se abrió compartir. El archivo va a Descargas: ábrelo y envíalo desde ahí.",
    );
  }

  return (
    <div className="mt-3">
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => void descargar()}
          disabled={busy || clips.length === 0}
          className="flex items-center justify-center gap-1 rounded-2xl bg-primary px-3 py-3 text-xs font-extrabold text-on-primary disabled:opacity-60"
        >
          <Download className="size-4" aria-hidden />
          {busy ? "Preparando…" : "Descargar"}
        </button>
        <button
          type="button"
          onClick={() => void compartir()}
          disabled={busy || clips.length === 0}
          className="flex items-center justify-center gap-1 rounded-2xl border-2 border-primary px-3 py-3 text-xs font-extrabold text-primary disabled:opacity-60"
        >
          <Share2 className="size-4" aria-hidden />
          Compartir
        </button>
      </div>
      {hrefs.map((href, index) => (
        <a
          key={href}
          href={href}
          download={files[index]?.name || "canta-baila.mp4"}
          className="mt-2 block text-center text-xs font-extrabold text-primary underline"
        >
          Guardar {files[index]?.name || "video.mp4"}
        </a>
      ))}
      {note ? <p className="mt-2 text-center text-xs text-muted">{note}</p> : null}
    </div>
  );
}

function VideoIndex() {
  const videos = useCanta((s) => s.videos);
  const removeVideo = useCanta((s) => s.removeVideo);

  return (
    <section className="mt-6">
      <h2 className="text-sm font-extrabold">Videos en esta app</h2>
      <p className="mt-1 text-xs text-muted">
        El index está aquí y en Mis Videos. La descarga va a la carpeta Descargas del teléfono.
      </p>
      {videos.length === 0 ? (
        <p className="mt-3 rounded-2xl bg-blush px-3 py-4 text-center text-xs text-muted">
          Cuando generes un video, aparecerá en este index.
        </p>
      ) : (
        <ul className="mt-3 grid grid-cols-2 gap-3">
          {videos.map((video) => (
            <VideoCard key={video.id} video={video} onRemove={() => removeVideo(video.id)} />
          ))}
        </ul>
      )}
    </section>
  );
}

function VideoCard({ video, onRemove }: { video: SavedVideo; onRemove: () => void }) {
  const [play, setPlay] = useState(false);
  const [index, setIndex] = useState(0);
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const node = ref.current;
    if (!play || !node) return;
    node.src = video.clips[index] || "";
    void node.play().catch(() => undefined);
  }, [play, index, video.clips]);

  return (
    <li className="overflow-hidden rounded-2xl border border-line">
      {play ? (
        <video
          ref={ref}
          controls
          playsInline
          className="aspect-square w-full bg-ink object-cover"
          onEnded={() => {
            if (index < video.clips.length - 1) setIndex((value) => value + 1);
          }}
        />
      ) : (
        <button type="button" onClick={() => setPlay(true)} className="relative block w-full">
          <img src={video.photo} alt="" className="aspect-square w-full object-cover" />
          <span className="absolute inset-0 flex items-center justify-center bg-ink/25 text-on-primary">
            <Film className="size-6" aria-hidden />
          </span>
        </button>
      )}
      <div className="flex items-start justify-between gap-2 px-2 py-2">
        <div className="min-w-0 text-left">
          <p className="truncate text-xs font-extrabold">{video.tema}</p>
          <p className="text-xs text-muted">
            {video.estilo} · {clock(video.seconds)}
          </p>
        </div>
        <button type="button" onClick={onRemove} aria-label="Quitar video" className="text-muted">
          <Trash2 className="size-4" />
        </button>
      </div>
      <div className="px-2 pb-2">
        <ClipActions clips={video.clips} tema={video.tema} />
      </div>
    </li>
  );
}

function ProfileView() {
  const nombre = useCanta((s) => s.nombre);
  const photo = useCanta((s) => s.photo);
  const setNombre = useCanta((s) => s.setNombre);

  return (
    <section className="mt-5">
      <h2 className="text-base font-extrabold">Perfil</h2>
      <div className="mt-4 flex items-center gap-3">
        <div className="size-16 overflow-hidden rounded-full bg-blush-2">
          {photo ? (
            <img src={photo} alt="" className="h-full w-full object-cover" />
          ) : (
            <span className="flex h-full items-center justify-center text-primary">
              <UserRound className="size-7" aria-hidden />
            </span>
          )}
        </div>
        <div>
          <p className="font-display text-xl font-bold">{nombre || "Sin nombre"}</p>
          <p className="text-xs text-muted">MVB · Canta · Baila · Brilla</p>
        </div>
      </div>
      <label className="mt-4 block text-sm font-extrabold" htmlFor="nombre">
        Tu nombre
      </label>
      <input
        id="nombre"
        value={nombre}
        onChange={(event) => setNombre(event.target.value.slice(0, 40))}
        className="mt-2 w-full rounded-xl border border-line px-3 py-3 text-sm outline-none focus:border-primary"
      />
      <p className="mt-3 text-sm leading-relaxed text-muted">
        Sube una foto, elige el ritmo y Grok la convierte en un video corto donde cantas, bailas, o
        las dos cosas.
      </p>
    </section>
  );
}
