//! Summary generation stage (separate file to keep pipeline.rs focused).

use crate::events::{self, ProcessingPayload};
use crate::recorder::notice;
use crate::state::AppState;
use hark_llm::LlmBackend;
use std::sync::Arc;
use tauri::{AppHandle, Emitter, Manager};

/// Generate the summary for a meeting with `template_id` (or the default) and store it.
pub fn run_summary(app: &AppHandle, meeting_id: &str, template_id: Option<&str>) {
    let state = app.state::<AppState>();
    let _busy = state.busy_guard();
    if !state.summary_jobs.lock().insert(meeting_id.to_owned()) {
        return;
    }
    let settings = state.settings.read().clone();
    let emit = |stage: &'static str, progress: f32, error: Option<String>| {
        let _ = app.emit(
            events::PROCESSING,
            ProcessingPayload {
                meeting_id: meeting_id.to_string(),
                stage,
                progress,
                error,
            },
        );
    };
    emit("summary", 0.9, None);
    let result = generate(&state, &settings, meeting_id, template_id, &emit);
    let error = match result {
        Ok(()) => {
            if let Ok(Some(meeting)) = state.store.get_meeting(meeting_id) {
                if meeting.error.as_deref().is_some_and(|error| {
                    error.starts_with("summary:") || error.starts_with("no-llm:")
                }) {
                    let _ = state.store.set_meeting_error(meeting_id, None);
                }
            }
            None
        }
        Err(error) => {
            log::warn!("summary failed: {error}");
            let stored = if error == crate::pipeline::NO_LLM {
                error.clone()
            } else {
                format!("summary: {error}")
            };
            let _ = state.store.set_meeting_error(meeting_id, Some(&stored));
            notice(app, "warning", error.clone());
            Some(error)
        }
    };
    state.summary_jobs.lock().remove(meeting_id);
    emit("done", 1.0, error);
}

fn generate(
    state: &AppState,
    settings: &crate::settings::Settings,
    meeting_id: &str,
    template_id: Option<&str>,
    emit: impl Fn(&'static str, f32, Option<String>),
) -> Result<(), String> {
    let tid = template_id.unwrap_or(settings.default_template_id.as_str());
    let template = state
        .store
        .get_template(tid)
        .map_err(|e| e.to_string())?
        .or_else(|| state.store.get_template("general").ok().flatten())
        .ok_or("No summary template.")?;
    let meeting = state
        .store
        .get_meeting(meeting_id)
        .map_err(|e| e.to_string())?
        .ok_or("Meeting not found.")?;
    let segs = state
        .store
        .segments(meeting_id)
        .map_err(|e| e.to_string())?;
    if segs.iter().all(|segment| segment.text.trim().is_empty()) {
        return Err("This meeting has no transcript yet.".into());
    }
    let backend: Arc<dyn LlmBackend> = if settings.uses_codex() {
        Arc::new(
            hark_llm::codex::CodexSummary::new(settings.summary_language.clone())
                .map_err(|e| e.to_string())?,
        )
    } else {
        state.llm().ok_or(crate::pipeline::NO_LLM)?
    };
    let mut participants: Vec<String> = meeting.participants.clone();
    for s in &segs {
        if let Some(sp) = &s.speaker {
            if !participants.contains(sp) {
                participants.push(sp.clone());
            }
        }
    }
    let transcript = segs
        .iter()
        .map(|s| {
            hark_llm::summary::transcript_line(
                s.start_ms,
                s.speaker.as_deref(),
                s.clean_text.as_deref().unwrap_or(&s.text),
            )
        })
        .collect::<Vec<_>>()
        .join("\n");
    let highlights: Vec<u64> = state
        .store
        .get_setting(&format!("highlights:{meeting_id}"))
        .ok()
        .flatten()
        .unwrap_or_default();
    let vars = hark_llm::summary::TemplateVars {
        title: meeting.title.clone(),
        date: meeting
            .started_at
            .with_timezone(&chrono::Local)
            .format("%b %-d, %Y")
            .to_string(),
        duration: hark_llm::summary::fmt_stamp(meeting.duration_ms),
        participants: if participants.is_empty() {
            "unknown".into()
        } else {
            participants.join(", ")
        },
        transcript,
        highlights: highlights
            .iter()
            .map(|h| format!("[{}]", hark_llm::summary::fmt_stamp(*h as i64)))
            .collect::<Vec<_>>()
            .join(", "),
    };
    // Auto-title from the opening minutes, unless the user already named the meeting.
    if meeting.title_auto && !settings.uses_codex() {
        let app_label = meeting.app.as_deref().map(app_label);
        match hark_llm::title::generate(backend.as_ref(), &vars.transcript, app_label) {
            Ok(Some(t)) => {
                let _ = state.store.set_title(meeting_id, &t, false);
                emit("title", 0.9, None);
            }
            Ok(None) => {}
            Err(e) => log::warn!("auto-title failed: {e}"),
        }
    }

    // ~24k chars (~6k tokens) per model call keeps 8k-context models safe; longer
    // transcripts are condensed block by block first (see hark_llm::chunked).
    let progress = |done: usize, total: usize| {
        emit(
            "summary",
            0.9 + 0.08 * (done as f32 / total.max(1) as f32),
            None,
        )
    };
    let result = hark_llm::summary::generate_with_progress(
        backend.as_ref(),
        &template.body,
        &vars,
        24_000,
        progress,
    )
    .map_err(|e| e.to_string())?;
    if result.markdown.trim().is_empty() {
        return Err("The summary was empty.".into());
    }
    let summary = hark_store::Summary {
        meeting_id: meeting_id.to_string(),
        template_id: template.id,
        markdown: result.markdown,
        structured: serde_json::to_value(&result.structured).map_err(|e| e.to_string())?,
        model: backend.name(),
        created_at: chrono::Utc::now(),
    };
    state.store.set_summary(&summary).map_err(|e| e.to_string())
}

/// Human label for a detected app id ("zoom" -> "Zoom").
fn app_label(app: &str) -> &str {
    match app {
        "zoom" => "Zoom",
        "teams" => "Microsoft Teams",
        "meet" => "Google Meet",
        "webex" => "Webex",
        "discord" => "Discord",
        "slack" => "Slack",
        "facetime" => "FaceTime",
        "import" => "an imported file",
        other => other,
    }
}
