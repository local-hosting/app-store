import AppKit

@main
struct LocalAppStoreMenuBar {
    static func main() {
        NSApplication.shared.setActivationPolicy(.accessory)
        let delegate = AppDelegate()
        NSApplication.shared.delegate = delegate
        NSApplication.shared.run()
    }
}

final class AppDelegate: NSObject, NSApplicationDelegate {
    private var statusItem: NSStatusItem!
    private var serverProcess: Process?
    private var healthTimer: Timer?
    private let storeURL = URL(string: "http://127.0.0.1:4173")!

    func applicationDidFinishLaunching(_ notification: Notification) {
        statusItem = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength)
        configureStatusIcon()
        rebuildMenu(running: false)
        startServer()
        openStore()

        healthTimer = Timer.scheduledTimer(withTimeInterval: 2, repeats: true) { [weak self] _ in
            self?.checkHealth()
        }
    }

    func applicationWillTerminate(_ notification: Notification) {
        stopServer()
    }

    private func rebuildMenu(running: Bool) {
        let menu = NSMenu()

        let state = NSMenuItem(
            title: running ? "App Store Running" : "App Store Stopped",
            action: nil,
            keyEquivalent: ""
        )
        state.isEnabled = false
        menu.addItem(state)
        menu.addItem(.separator())

        let open = NSMenuItem(title: "Open App Store", action: #selector(openStore), keyEquivalent: "")
        open.target = self
        menu.addItem(open)

        let setup = NSMenuItem(title: "Install Podman Desktop...", action: #selector(setupPodman), keyEquivalent: "")
        setup.target = self
        menu.addItem(setup)

        let startStopTitle = running ? "Stop App Store" : "Start App Store"
        let startStop = NSMenuItem(
            title: startStopTitle,
            action: #selector(toggleServer),
            keyEquivalent: ""
        )
        startStop.target = self
        menu.addItem(startStop)
        menu.addItem(.separator())

        let quit = NSMenuItem(title: "Quit", action: #selector(quit), keyEquivalent: "q")
        quit.target = self
        menu.addItem(quit)

        statusItem.menu = menu
        configureStatusIcon()
    }

    private func configureStatusIcon() {
        guard let url = Bundle.main.resourceURL?.appendingPathComponent("menubar-template.png"),
              let image = NSImage(contentsOf: url) else {
            statusItem.button?.title = "LAS"
            return
        }
        image.isTemplate = true
        image.size = NSSize(width: 18, height: 18)
        statusItem.button?.image = image
        statusItem.button?.title = ""
        statusItem.button?.toolTip = "Local App Store"
    }

    @objc private func openStore() {
        NSWorkspace.shared.open(storeURL)
    }

    @objc private func toggleServer() {
        if serverProcess?.isRunning == true {
            stopServer()
        } else {
            startServer()
        }
    }

    @objc private func setupPodman() {
        guard let url = URL(string: "https://github.com/podman-desktop/podman-desktop/releases/download/v1.31.0/podman-desktop-1.31.0-universal.dmg") else { return }
        NSWorkspace.shared.open(url)
    }

    @objc private func quit() {
        stopServer()
        NSApplication.shared.terminate(nil)
    }

    private func findNode() -> String? {
        let candidates = [
            "/opt/homebrew/bin/node",
            "/usr/local/bin/node",
            "/usr/bin/node",
            "/opt/homebrew/bin/bun",
            "/usr/local/bin/bun",
        ]
        return candidates.first(where: { FileManager.default.isExecutableFile(atPath: $0) })
    }

    private func findServerDirectory() -> URL? {
        if let resources = Bundle.main.resourceURL,
           FileManager.default.fileExists(atPath: resources.appendingPathComponent("server.js").path) {
            return resources
        }
        var directory = URL(fileURLWithPath: CommandLine.arguments[0]).deletingLastPathComponent()
        for _ in 0..<12 {
            let package = directory.appendingPathComponent("package.json")
            if FileManager.default.fileExists(atPath: package.path),
               let data = try? Data(contentsOf: package),
               let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
               json["name"] as? String == "@local-hosting/app-store" {
                return directory
            }
            directory.deleteLastPathComponent()
        }
        return nil
    }

    private func startServer() {
        guard serverProcess?.isRunning != true,
              let node = findNode(),
              let directory = findServerDirectory() else {
            rebuildMenu(running: false)
            return
        }

        let process = Process()
        process.executableURL = URL(fileURLWithPath: node)
        process.arguments = [directory.appendingPathComponent("server.js").path]
        process.currentDirectoryURL = directory
        process.environment = ProcessInfo.processInfo.environment.merging([
            "PORT": "4173",
            "NO_COLOR": "1",
        ]) { _, new in new }
        try? process.run()
        serverProcess = process
        rebuildMenu(running: true)
    }

    private func stopServer() {
        serverProcess?.terminate()
        serverProcess?.waitUntilExit()
        serverProcess = nil
        rebuildMenu(running: false)
    }

    private func checkHealth() {
        var request = URLRequest(url: storeURL)
        request.timeoutInterval = 1
        URLSession.shared.dataTask(with: request) { [weak self] _, response, _ in
            let running = (response as? HTTPURLResponse)?.statusCode == 200
            DispatchQueue.main.async {
                self?.rebuildMenu(running: running)
                self?.statusItem.button?.title = running ? "LAS" : "LAS"
            }
        }.resume()
    }
}
