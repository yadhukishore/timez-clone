use std::fs;
use std::path::Path;

fn read_env_value(path: &Path, key: &str) -> Option<String> {
    let contents = fs::read_to_string(path).ok()?;

    for line in contents.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() || trimmed.starts_with('#') {
            continue;
        }

        let (current_key, value) = trimmed.split_once('=')?;
        if current_key.trim() != key {
            continue;
        }

        return Some(value.trim().trim_matches('"').trim_matches('\'').to_string());
    }

    None
}

fn main() {
    let root_env_path = Path::new("..").join(".env");
    println!("cargo:rerun-if-changed={}", root_env_path.display());

    let api_base_url = read_env_value(&root_env_path, "TAURI_API_BASE_URL")
        .or_else(|| std::env::var("TAURI_API_BASE_URL").ok())
        .unwrap_or_else(|| "http://127.0.0.1:8000".to_string());

    println!("cargo:rustc-env=TAURI_API_BASE_URL={api_base_url}");

    tauri_build::build()
}
