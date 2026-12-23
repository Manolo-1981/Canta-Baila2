import { createFileRoute } from "@tanstack/react-router";
import { CantaApp } from "@/components/canta-app";

export const Route = createFileRoute("/")({ component: Home });

function Home() {
  return <CantaApp />;
}
