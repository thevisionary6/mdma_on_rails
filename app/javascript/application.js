import { App } from "mdma/app";

function boot() {
  const el = document.getElementById("mdma-root");
  if (!el) return;
  new App(el);
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", boot);
} else {
  boot();
}
