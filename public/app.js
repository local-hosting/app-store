const state = { apps: [], category: "All Apps", query: "" };
const grid = document.querySelector("#app-grid");
const search = document.querySelector("#search");
const dialog = document.querySelector("#install-dialog");
const runtimeDialog = document.querySelector("#runtime-dialog");
let selectedApp = null;
let runtimeSetup = null;

async function load() {
  try {
    const response = await fetch("/api/apps");
    if (!response.ok) throw new Error(`Catalog request failed (${response.status})`);
    const apps = await response.json();
    if (!Array.isArray(apps)) throw new Error("Invalid catalog response");
    state.apps = apps.filter((app) => Number.isFinite(Date.parse(app.listing?.validUntil)) &&
      Date.parse(app.listing.validUntil) > Date.now());
  } catch (error) {
    state.apps = [];
    document.querySelector("#catalog-error").textContent = `Catalog unavailable: ${error.message}`;
  }
  renderCategories();
  render();

  let runtime;
  try {
    const response = await fetch("/api/runtime");
    if (!response.ok) throw new Error(`Runtime check failed (${response.status})`);
    runtime = await response.json();
  } catch (error) {
    runtime = { ready: false };
    document.querySelector("#system-status").textContent = `Runtime unavailable: ${error.message}`;
    return;
  }
  const dot = document.querySelector(".status-dot");
  const status = document.querySelector("#system-status");
  dot.classList.toggle("ready", runtime.ready);
  status.textContent = runtime.ready ? "Podman ready" : "Podman setup needed";
  runtimeSetup = runtime.setup;
}

function renderCategories() {
  const categories = ["All Apps", ...new Set(state.apps.map((app) => app.category))];
  document.querySelector("#category-nav").innerHTML = categories
    .map((category) => `<button class="category ${category === state.category ? "active" : ""}" data-category="${escapeHtml(category)}">${escapeHtml(category)}</button>`)
    .join("");
  document.querySelectorAll(".category").forEach((button) => {
    button.addEventListener("click", () => {
      state.category = button.dataset.category;
      state.query = "";
      search.value = "";
      renderCategories();
      render();
    });
  });
}

function filteredApps() {
  const query = state.query.trim().toLowerCase();
  return state.apps.filter((app) =>
    (state.category === "All Apps" || app.category === state.category) &&
    (!query || [app.name, app.tagline, app.description, app.category, ...app.tags].join(" ").toLowerCase().includes(query)));
}

function appIcon(app, extraClass = "") {
  const accent = /^#[a-f0-9]{6}$/i.test(app.accent) || /^hsl\(\d{1,3} \d{1,3}% \d{1,3}%\)$/.test(app.accent)
    ? app.accent : "#666666";
  return `<div class="app-icon ${extraClass}" style="background:${accent}">${escapeHtml(app.icon)}</div>`;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]);
}

function render() {
  state.apps = state.apps.filter((app) => Date.parse(app.listing.validUntil) > Date.now());
  for (const app of state.apps) {
    if (app.trust.admitted && Date.parse(app.trust.validUntil) <= Date.now()) {
      app.trust = { ...app.trust, admitted: false, score: null };
    }
    if (!app.trust.admitted) continue;
    const components = app.trust.components.map((component) =>
      component.score !== null && Date.parse(component.checkedAt) + 30 * 24 * 60 * 60 * 1000 <= Date.now()
        ? { ...component, score: null, checkedAt: null, url: null }
        : component);
    const available = components.filter((component) => component.score !== null);
    const coverage = available.reduce((sum, component) => sum + component.weight, 0);
    app.trust = {
      ...app.trust,
      components,
      coverage,
      score: Math.round(available.reduce((sum, component) => sum + component.score * component.weight, 0) / coverage),
    };
  }
  if (dialog.open && selectedApp) {
    const current = state.apps.find((app) => app.slug === selectedApp.slug);
    if (current) renderTrust(current);
    else dialog.close();
  }
  const apps = filteredApps();
  document.querySelector("#section-title").textContent = state.category;
  document.querySelector("#section-count").textContent = `${apps.length} app${apps.length === 1 ? "" : "s"}`;
  document.querySelector("#grid-title").textContent = state.query ? "Search Results" : (state.category === "All Apps" ? "All Apps" : state.category);
  document.querySelector("#result-count").textContent = `${apps.length} result${apps.length === 1 ? "" : "s"}`;

  const featured = apps[0];
  document.querySelector("#featured").hidden = !featured;
  if (featured) {
  document.querySelector("#featured").style.background = "#485bc1";
  document.querySelector("#featured").innerHTML = `
    <div class="featured-copy">
      <p class="eyebrow">FEATURED</p>
      <h2>${escapeHtml(featured.name)}</h2>
      <p>${escapeHtml(featured.tagline)}</p>
      <div class="featured-actions">
        <button class="primary" style="width:auto;padding:0 18px" data-install="${escapeHtml(featured.slug)}">Details</button>
      </div>
    </div>
    ${appIcon(featured)}
  `;
  document.querySelector("#featured [data-install]").addEventListener("click", () => openInstall(featured));
  } else {
    document.querySelector("#featured").innerHTML = "";
  }

  grid.innerHTML = apps.map((app) => `
    <article class="app-card" data-app="${escapeHtml(app.slug)}">
      ${appIcon(app)}
      <div>
        <h3>${escapeHtml(app.name)}</h3>
        <p>${escapeHtml(app.tagline)}</p>
        <p>${app.trust.admitted ? "Verified & Trusted" : "Trusted source check"}</p>
      </div>
      <button class="install-small" data-install="${escapeHtml(app.slug)}" aria-label="Details for ${escapeHtml(app.name)}">DETAILS</button>
    </article>
  `).join("") || `<p>${state.apps.length ? "No apps match this search." : "No apps currently have a valid OSV Git-commit lookup."}</p>`;

  grid.querySelectorAll("[data-install]").forEach((button) => {
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      openInstall(state.apps.find((app) => app.slug === button.dataset.install));
    });
  });
  grid.querySelectorAll(".app-card").forEach((card) => {
    card.addEventListener("click", () => openInstall(state.apps.find((app) => app.slug === card.dataset.app)));
  });
}

function openRuntimeSetup() {
  const setup = runtimeSetup || {
    platform: navigator.platform || "Your system",
    title: "Install Podman",
    desktopLabel: "Download Podman Desktop",
    desktopUrl: "https://podman-desktop.io/downloads",
    packageCommand: "Visit the official Podman installation guide",
    initializeCommand: "podman info",
    note: "Choose the package or installer for your operating system.",
    url: "https://podman.io/docs/installation",
  };
  document.querySelector("#runtime-title").textContent = setup.title;
  document.querySelector("#runtime-platform").textContent =
    `${setup.platform}${setup.distribution ? ` · ${setup.distribution}` : ""}`;
  document.querySelector("#runtime-desktop-label").textContent = setup.desktopLabel || "Download Podman Desktop";
  document.querySelector("#runtime-desktop-link").href = setup.desktopUrl || "https://podman-desktop.io/downloads";
  document.querySelector("#runtime-package-command").textContent = setup.packageCommand;
  document.querySelector("#runtime-init-command").textContent = setup.initializeCommand;
  document.querySelector("#runtime-desktop-note").textContent = setup.note;
  document.querySelector("#runtime-cli-note").textContent = setup.note;
  activateRuntimeTab("desktop");
  runtimeDialog.showModal();
}

function activateRuntimeTab(tabName) {
  const desktopTab = document.querySelector("#desktop-tab");
  const cliTab = document.querySelector("#cli-tab");
  const desktopPanel = document.querySelector("#desktop-panel");
  const cliPanel = document.querySelector("#cli-panel");
  const desktopActive = tabName === "desktop";

  desktopTab.classList.toggle("active", desktopActive);
  desktopTab.setAttribute("aria-selected", String(desktopActive));
  cliTab.classList.toggle("active", !desktopActive);
  cliTab.setAttribute("aria-selected", String(!desktopActive));
  desktopPanel.hidden = !desktopActive;
  cliPanel.hidden = desktopActive;
}

async function copyText(selector, button) {
  const text = document.querySelector(selector).textContent;
  await navigator.clipboard.writeText(text);
  const original = button.textContent;
  button.textContent = "Copied";
  setTimeout(() => { button.textContent = original; }, 1500);
}

function openInstall(app) {
  render();
  app = state.apps.find((item) => item.slug === app.slug);
  if (!app) return;
  selectedApp = app;
  document.querySelector("#dialog-icon").style.background = app.accent;
  document.querySelector("#dialog-icon").textContent = app.icon;
  document.querySelector("#dialog-name").textContent = app.name;
  document.querySelector("#dialog-description").textContent = app.description;
  document.querySelector("#dialog-port").textContent = app.install.runtime;
  document.querySelector("#dialog-status").textContent = app.trust.admitted ? "VERIFIED & TRUSTED" : "TRUSTED SOURCE CHECK";
  const source = document.querySelector("#source-link");
  source.href = app.listing.repository;
  source.textContent = "Open unverified candidate source repository";
  renderTrust(app);
  document.querySelector("#install-message").textContent = "";
  const button = document.querySelector("#install-button");
  button.disabled = !app.trust.admitted;
  button.textContent = app.install.mode === "podman" && app.compose
    ? "Install with Podman"
    : "Installation not approved";
  dialog.showModal();
}

function renderTrust(app) {
  const trust = document.querySelector("#trust-details");
  trust.replaceChildren();
  const summary = document.createElement("p");
  if (!app.trust.admitted) {
    summary.textContent = `OSV Git-commit lookup found no matches for ${app.listing.commit}, checked ${new Date(app.listing.checkedAt).toLocaleString()}. Repository mapping is unverified. Dependencies and images were not scanned; OSV may have no coverage. Composite trust score unavailable. This is not a safety assessment.`;
    trust.append(summary);
    return;
  }
  summary.textContent = `Trust signals: ${app.trust.score}/100; ${app.trust.coverage}% of signal weight available. Informational, not a safety guarantee. Valid until ${new Date(app.trust.validUntil).toLocaleString()}.`;
  trust.append(summary);
  for (const component of app.trust.components) {
    const row = document.createElement("div");
    row.className = "trust-row";
    const label = document.createElement("span");
    label.textContent = `${component.label} (${component.weight}%)`;
    if (component.score === null) {
      const missing = document.createElement("span");
      missing.textContent = "Unavailable";
      row.append(label, missing);
      trust.append(row);
      continue;
    }
    const meter = document.createElement("meter");
    meter.min = 0;
    meter.max = 100;
    meter.value = component.score;
    meter.setAttribute("aria-label", `${component.label}: ${component.score} out of 100`);
    const link = document.createElement("a");
    link.href = component.url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = `${component.score}/100`;
    row.append(label, meter, link);
    trust.append(row);
  }
}

document.querySelector("#install-button").addEventListener("click", async () => {
  const button = document.querySelector("#install-button");
  const message = document.querySelector("#install-message");
  button.disabled = true;
  message.textContent = "Preparing a Docker-free install.";
  try {
    const response = await fetch(`/api/apps/${selectedApp.slug}/install`, { method: "POST" });
    const result = await response.json();
    if (!response.ok) {
      if (result.setupRequired) {
        runtimeSetup = result.setup;
        dialog.close();
        openRuntimeSetup();
        return;
      }
      throw new Error(result.error);
    }
    if (result.status === "guide" && result.url) {
      window.open(result.url, "_blank", "noopener,noreferrer");
      button.textContent = "Opened safely";
      message.textContent = "Download and install only from the official vendor page.";
    } else if (result.status === "installed") {
      button.textContent = "Installed";
      message.textContent = `Running locally. Open http://localhost:${selectedApp.ports[0].split(":")[0]}`;
    } else {
      throw new Error("This app does not provide an install plan.");
    }
  } catch (error) {
    button.disabled = false;
    button.textContent = "Try again";
    message.textContent = error.message;
  }
});

search.addEventListener("input", () => {
  state.query = search.value;
  render();
});

document.querySelector("#runtime-help").addEventListener("click", openRuntimeSetup);
document.querySelector("#runtime-help-top").addEventListener("click", openRuntimeSetup);
document.querySelector("#desktop-tab").addEventListener("click", () => activateRuntimeTab("desktop"));
document.querySelector("#cli-tab").addEventListener("click", () => activateRuntimeTab("cli"));
document.querySelector("#copy-package-command").addEventListener("click", (event) => {
  copyText("#runtime-package-command", event.currentTarget).catch(() => {});
});
document.querySelector("#copy-init-command").addEventListener("click", (event) => {
  copyText("#runtime-init-command", event.currentTarget).catch(() => {});
});

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("/sw.js").catch(() => {});
}

window.addEventListener("offline", () => {
  document.querySelector(".status-dot").className = "status-dot";
  document.querySelector("#system-status").textContent = "Offline mode";
});

window.addEventListener("focus", render);
setInterval(render, 60_000);
load();
