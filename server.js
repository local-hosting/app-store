import { createServer } from "node:http";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { spawn, execFile } from "node:child_process";
import { extname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { readFileSync } from "node:fs";
import { getCatalog, recommendApps } from "./lib/catalog.js";

const root = fileURLToPath(new URL("./public/", import.meta.url));
const port = Number(process.env.PORT || 4173);
const mime = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
};

function json(response, status, value) {
  response.writeHead(status, { "content-type": "application/json" });
  response.end(JSON.stringify(value));
}

function getLinuxDistribution() {
  try {
    const osRelease = readFileSync("/etc/os-release", "utf8");
    const values = Object.fromEntries(
      osRelease.split("\n")
        .filter((line) => line.includes("="))
        .map((line) => {
          const separator = line.indexOf("=");
          return [line.slice(0, separator), line.slice(separator + 1).replaceAll('"', "")];
        })
    );
    return {
      id: (values.ID || "").toLowerCase(),
      idLike: (values.ID_LIKE || "").toLowerCase(),
      name: values.NAME || "Linux",
    };
  } catch {
    return { id: "", idLike: "", name: "Linux" };
  }
}

function podmanSetupGuide() {
  if (process.platform === "darwin") {
    return {
      platform: "macOS",
      title: "Install Podman on macOS",
      url: "https://podman.io/docs/installation",
      desktopLabel: "Podman Desktop for macOS",
      desktopUrl: "https://github.com/podman-desktop/podman-desktop/releases/download/v1.31.0/podman-desktop-1.31.0-universal.dmg",
      packageCommand: "brew install podman",
      initializeCommand: "podman machine init && podman machine start",
      note: "Podman Desktop is the recommended graphical installer. Initialize a Podman machine after installation.",
    };
  }
  if (process.platform === "win32") {
    return {
      platform: "Windows",
      title: "Install Podman on Windows",
      url: "https://podman.io/docs/installation",
      desktopLabel: "Podman Desktop for Windows",
      desktopUrl: "https://github.com/podman-desktop/podman-desktop/releases/download/v1.31.0/podman-desktop-1.31.0-setup.exe",
      packageCommand: "winget install --id RedHat.Podman-Desktop",
      initializeCommand: "podman machine init && podman machine start",
      note: "Podman Desktop is the recommended graphical installer. Use Windows Subsystem for Linux if Podman Desktop recommends it.",
    };
  }

  const distribution = getLinuxDistribution();
  let packageCommand = "Follow the Podman Linux installation guide";
  if (["ubuntu", "debian", "linuxmint", "pop"].includes(distribution.id) || distribution.idLike.includes("debian")) {
    packageCommand = "sudo apt update && sudo apt install -y podman";
  } else if (["fedora", "rhel", "centos", "rocky", "almalinux"].includes(distribution.id) || distribution.idLike.includes("rhel")) {
    packageCommand = "sudo dnf install -y podman";
  } else if (["arch", "manjaro", "endeavouros"].includes(distribution.id) || distribution.idLike.includes("arch")) {
    packageCommand = "sudo pacman -S --needed podman";
  } else if (["opensuse-tumbleweed", "opensuse-leap", "opensuse"].includes(distribution.id) || distribution.idLike.includes("suse")) {
    packageCommand = "sudo zypper install -y podman";
  }

  return {
    platform: "Linux",
    distribution: distribution.name,
    title: `Install Podman on ${distribution.name}`,
    url: "https://podman.io/docs/installation",
    desktopLabel: "Podman Desktop",
    desktopUrl: "https://podman-desktop.io/downloads",
    packageCommand,
    initializeCommand: "podman info",
    note: "Linux users can run Podman rootlessly. Review the package command before running it.",
  };
}

async function installApp(app) {
  const directory = join(process.cwd(), ".app-store", app.slug);
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, "compose.yaml"), app.compose);
  return new Promise((resolve, reject) => {
    const podman = spawn("podman", ["compose", "-f", join(directory, "compose.yaml"), "up", "-d"], {
      cwd: directory,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stderr = "";
    podman.stderr.on("data", (chunk) => { stderr += chunk; });
    podman.on("error", reject);
    podman.on("close", (code) => code === 0
      ? resolve({ status: "installed", directory })
      : reject(new Error(stderr.trim() || `Podman exited with code ${code}`)));
  });
}

export const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url, `http://${request.headers.host}`);
    if (url.pathname === "/catalog/apps.json") {
      return json(response, 200, await getCatalog());
    }
    if (url.pathname === "/api/runtime") {
      return new Promise((resolve) => {
        execFile("podman", ["info", "--format", "{{json .Host}}"], (error, stdout) => {
          resolve(json(response, 200, {
            ready: !error,
            runtime: "Podman",
            details: error ? null : stdout.trim(),
            setup: podmanSetupGuide(),
          }));
        });
      });
    }
    if (url.pathname === "/api/apps") {
      return json(response, 200, await getCatalog());
    }
    if (url.pathname === "/api/recommend") {
      const query = url.searchParams.get("q") || "";
      return json(response, 200, recommendApps(await getCatalog(), query));
    }

    const installMatch = url.pathname.match(/^\/api\/apps\/([a-z0-9-]+)\/install$/);
    if (request.method === "POST" && installMatch) {
      const app = (await getCatalog()).find((item) => item.slug === installMatch[1]);
      if (!app) return json(response, 404, { error: "App not found" });
      if (!app.trust.admitted) return json(response, 403, { error: "Installation is not approved for this app." });
      if (app.install.mode === "podman" && app.compose) {
        try {
          return json(response, 200, await installApp(app));
        } catch (error) {
          if (error.code === "ENOENT") {
            return json(response, 503, {
              error: "Podman is not installed yet.",
              setupRequired: true,
              setup: podmanSetupGuide(),
            });
          }
          return json(response, 503, { error: error.message });
        }
      }
      return json(response, 200, {
        status: "guide",
        mode: app.install.mode,
        runtime: app.install.runtime,
        url: app.install.url,
      });
    }

    let pathname = url.pathname === "/" ? "/index.html" : url.pathname;
    const relative = pathname.replace(/^\/+/, "").replace(/^(\.\.(\/|\\|$))+/, "");
    const filePath = join(root, relative);
    const content = await readFile(filePath);
    response.writeHead(200, { "content-type": mime[extname(filePath)] || "application/octet-stream" });
    response.end(content);
  } catch (error) {
    json(response, error.code === "ENOENT" ? 404 : 500, { error: error.message });
  }
});

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  server.listen(port, "127.0.0.1", () => {
    console.log(`App Store listening on http://127.0.0.1:${port}`);
  });
}
