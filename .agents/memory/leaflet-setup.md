---
name: Leaflet setup
description: Leaflet in React/Vite requires dynamic CSS import and icon fix before creating markers
---

Two required steps when using Leaflet in a React/Vite component:

**1. Fix default icon before creating markers:**
```typescript
import("leaflet").then((L) => {
  L.Icon.Default.mergeOptions({
    iconRetinaUrl: new URL("leaflet/dist/images/marker-icon-2x.png", import.meta.url).href,
    iconUrl: new URL("leaflet/dist/images/marker-icon.png", import.meta.url).href,
    shadowUrl: new URL("leaflet/dist/images/marker-shadow.png", import.meta.url).href,
  });
  // now safe to create map and markers
});
```

**2. Import CSS dynamically inside useEffect:**
```typescript
import("leaflet/dist/leaflet.css"); // inside the useEffect that runs L.map()
```

**Why:** Vite doesn't handle Leaflet's default icon paths correctly (they use `__dirname`-relative URLs that break in bundled output). The `new URL(..., import.meta.url)` pattern makes Vite bundle the images correctly. CSS must load after the div is mounted.

**How to apply:** Every map component in this project initializes Leaflet inside a `useEffect` with `import("leaflet")`. Always include both icon fix and CSS import before calling `L.map()`.
