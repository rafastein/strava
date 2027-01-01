import type { MetadataRoute } from "next";

// Permite instalar o site na tela de início e abrir sem a barra do navegador.
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Corridas do Rafael",
    short_name: "Corridas",
    description: "Treinos, provas, carga e projeções de corrida.",
    lang: "pt-BR",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#0e0f11",
    theme_color: "#0e0f11",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Treinos", url: "/treinos" },
      { name: "Carga", url: "/carga" },
      { name: "Calendário do ano", url: "/calendario" },
    ],
  };
}
