"use client";
// Mesure d'audience sans cookie : une requête légère par page vue (chemin, provenance, campagne). Respecte « Ne pas suivre ».
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { CONFIG_PUBLIQUE } from "@/lib/pieges";

export function Audience() {
  const path = usePathname();
  const premier = useRef(true);
  // Appât (lib/pieges.ts) : configuration d'API factice visible dans la console, jamais utilisée par le site.
  useEffect(() => { try { (window as unknown as { __NAVIGOAL__?: unknown }).__NAVIGOAL__ = CONFIG_PUBLIQUE; } catch { /* sans effet */ } }, []);
  useEffect(() => {
    try {
      if (navigator.doNotTrack === "1" || path.startsWith("/admin")) return;
      const u = new URLSearchParams(window.location.search).get("utm_source");
      // La provenance n'a de sens que pour la première page ; ensuite, la navigation est interne.
      const r = premier.current ? document.referrer : window.location.origin + "/";
      premier.current = false;
      const body = JSON.stringify({ p: path, r, u });
      fetch("/api/vu/", { method: "POST", headers: { "content-type": "application/json" }, body, keepalive: true, credentials: "same-origin" }).catch(() => undefined);
    } catch { /* mesure facultative */ }
    // Présence en direct : un signal par minute tant que l'onglet est affiché (aucune page vue comptée).
    if (path.startsWith("/admin") || (typeof navigator !== "undefined" && navigator.doNotTrack === "1")) return;
    const t = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      fetch("/api/vu/", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ p: path, h: 1 }), keepalive: true, credentials: "same-origin" }).catch(() => undefined);
    }, 60000);
    return () => clearInterval(t);
  }, [path]);
  return null;
}
