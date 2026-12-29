#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    if std::env::args().any(|arg| arg == "--check") {
        let paths = scorebridge_omr_lib::paths::resolve_app_paths();
        let report =
            scorebridge_omr_lib::check::run_check_report(&paths, scorebridge_omr_lib::APP_VERSION);
        let ok = report["ok"].as_bool().unwrap_or(false);
        println!("{report}");
        std::process::exit(if ok { 0 } else { 1 });
    }

    scorebridge_omr_lib::run();
}
