import { create } from "zustand";
import { persist } from "zustand/middleware";

export const ESTILOS = [
  { id: "Bachata", image: "/estilos/bachata.jpg" },
  { id: "Merengue", image: "/estilos/merengue.jpg" },
  { id: "Cumbia", image: "/estilos/cumbia.jpg" },
  { id: "Rancheras", image: "/estilos/rancheras.jpg" },
  { id: "Navidad", image: "/estilos/navidad.jpg" },
] as const;

export type EstiloId = (typeof ESTILOS)[number]["id"];
export type Modo = "canto" | "baile" | "ambos";
export type Tab = "inicio" | "videos" | "perfil";

export type SavedVideo = {
  id: string;
  tema: string;
  estilo: EstiloId;
  modo: Modo;
  seconds: number;
  createdAt: number;
  clips: string[];
  photo: string;
};

type CantaState = {
  tab: Tab;
  nombre: string;
  photo: string;
  modo: Modo;
  estilo: EstiloId;
  tema: string;
  letra: string;
  cambio: string;
  segundos: 6 | 10 | 15;
  extra: 0 | 6 | 10;
  videos: SavedVideo[];
  setTab: (tab: Tab) => void;
  setNombre: (nombre: string) => void;
  setPhoto: (photo: string) => void;
  setModo: (modo: Modo) => void;
  setEstilo: (estilo: EstiloId) => void;
  setTema: (tema: string) => void;
  setLetra: (letra: string) => void;
  setCambio: (cambio: string) => void;
  setSegundos: (segundos: 6 | 10 | 15) => void;
  setExtra: (extra: 0 | 6 | 10) => void;
  saveVideo: (video: Omit<SavedVideo, "id" | "createdAt">) => void;
  removeVideo: (id: string) => void;
};

export const useCanta = create<CantaState>()(
  persist(
    (set) => ({
      tab: "inicio",
      nombre: "Manolo",
      photo: "",
      modo: "ambos",
      estilo: "Navidad",
      tema: "Amor en Navidad",
      letra: "Feliz Navidad, amor en Navidad, baila conmigo esta noche.",
      cambio: "Que sonría y baile",
      segundos: 15,
      extra: 10,
      videos: [],
      setTab: (tab) => set({ tab }),
      setNombre: (nombre) => set({ nombre }),
      setPhoto: (photo) => set({ photo }),
      setModo: (modo) => set({ modo }),
      setEstilo: (estilo) => set({ estilo }),
      setTema: (tema) => set({ tema }),
      setLetra: (letra) => set({ letra }),
      setCambio: (cambio) => set({ cambio }),
      setSegundos: (segundos) => set({ segundos }),
      setExtra: (extra) => set({ extra }),
      saveVideo: (video) =>
        set((state) => ({
          videos: [
            {
              ...video,
              id: crypto.randomUUID(),
              createdAt: Date.now(),
            },
            ...state.videos,
          ].slice(0, 8),
        })),
      removeVideo: (id) =>
        set((state) => ({ videos: state.videos.filter((video) => video.id !== id) })),
    }),
    { name: "canta-baila-v1", skipHydration: true },
  ),
);
