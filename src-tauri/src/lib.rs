use std::path::PathBuf;
use std::process::{Child, Command};
use std::sync::Mutex;
use std::net::TcpStream;

use tauri::{Manager, RunEvent};

#[derive(Default)]
struct ServerProcess(Mutex<Option<Child>>);

fn find_node() -> Option<PathBuf> {
    [
        "/opt/homebrew/bin/node",
        "/usr/local/bin/node",
        "/usr/bin/node",
        "/opt/homebrew/bin/bun",
        "/usr/local/bin/bun",
    ]
    .into_iter()
    .map(PathBuf::from)
    .find(|path| path.exists())
}

fn start_server(app: &tauri::AppHandle) -> Option<Child> {
    if TcpStream::connect_timeout(
        &"127.0.0.1:4173".parse().expect("valid loopback address"),
        std::time::Duration::from_millis(250),
    ).is_ok() {
        return None;
    }

    let node = find_node()?;
    let resource_dir = app.path().resource_dir().ok()
        .filter(|directory| directory.join("server.js").exists())
        .or_else(|| {
            PathBuf::from(env!("CARGO_MANIFEST_DIR"))
                .parent()
                .map(PathBuf::from)
                .filter(|directory| directory.join("server.js").exists())
        })?;

    Command::new(node)
        .arg(resource_dir.join("server.js"))
        .current_dir(resource_dir)
        .env("PORT", "4173")
        .env("NO_COLOR", "1")
        .spawn()
        .ok()
}

pub fn run() {
    tauri::Builder::default()
        .manage(ServerProcess::default())
        .setup(|app| {
            let process = start_server(app.handle());
            *app.state::<ServerProcess>().0.lock().unwrap() = process;
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building Local App Store")
        .run(|app_handle, event| {
            if let RunEvent::ExitRequested { .. } = event {
                if let Some(mut process) = app_handle.state::<ServerProcess>().0.lock().unwrap().take() {
                    let _ = process.kill();
                    let _ = process.wait();
                }
            }
        });
}
