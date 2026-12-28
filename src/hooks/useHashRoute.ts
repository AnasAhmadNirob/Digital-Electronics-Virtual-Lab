import { useEffect } from "react";
import { useUiStore, type AppRoute } from "../store/uiStore";

const ROUTE_HASH_MAP: Record<AppRoute, string> = {
  workbench: "#/workbench",
  projects: "#/projects",
  instruments: "#/instruments",
  library: "#/library",
  roadmap: "#/roadmap",
};

function parseHashRoute(hash: string): AppRoute {
  const cleaned = hash.replace(/^#\/?/, "").toLowerCase().trim();
  if (cleaned === "projects") return "projects";
  if (cleaned === "instruments" || cleaned === "waveform" || cleaned === "scope" || cleaned === "analyzer") {
    return "instruments";
  }
  if (cleaned === "library" || cleaned === "catalog") return "library";
  if (cleaned === "roadmap" || cleaned === "about") return "roadmap";
  return "workbench";
}

/** Sync active application route with URL hash for GitHub Pages compatibility. */
export function useHashRoute(): {
  activeRoute: AppRoute;
  navigate: (route: AppRoute) => void;
} {
  const activeRoute = useUiStore((s) => s.activeRoute);
  const setActiveRoute = useUiStore((s) => s.setActiveRoute);

  useEffect(() => {
    const syncFromHash = () => {
      setActiveRoute(parseHashRoute(window.location.hash));
    };

    if (!window.location.hash) {
      window.history.replaceState(null, "", ROUTE_HASH_MAP.workbench);
    } else {
      syncFromHash();
    }

    window.addEventListener("hashchange", syncFromHash);
    return () => window.removeEventListener("hashchange", syncFromHash);
  }, [setActiveRoute]);

  const navigate = (route: AppRoute) => {
    setActiveRoute(route);
    const targetHash = ROUTE_HASH_MAP[route];
    if (window.location.hash !== targetHash) {
      window.location.hash = targetHash;
    }
  };

  return { activeRoute, navigate };
}
