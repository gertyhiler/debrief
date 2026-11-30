# Debrief fork roadmap

Work in this order.

## 1. Library and navigation

Keep the recording list visible to the left of the selected meeting. Reuse existing folders, tags, transcript search and deep links. Float the dock over the bottom of the window and hide it when it overlaps content until hovered or focused. Put the circular recording control before Library, Ask and Settings. Keep appearance settings in Settings. Decide the contents and hierarchy of the selected-meeting view separately, using client meetings, analyst discussions and meetings attended in the background.

## 2. Recording setup

Add a first-run recording check, also available in Settings for existing users. Check the mic and the same system-audio capture path used for real recordings. Ask for screen capture only when video is selected and test the real capture path. Prefer audio-only by default for new installs. Show missing or denied access and offer a route to the relevant macOS settings. Verify a clean install, the first test call and an update with consistent macOS signing identity.

## 3. Inference providers

Keep local Whisper transcription separate from the language-model provider. In Settings let the user choose an available model or agent runner as a provider. Evaluate a Codex adapter alongside the existing local model and HTTP backends. Check which callable interface is available for Codex, starting with the CLI; Xcode is a comparison point. Send only text, timestamps and a summary prompt when the user chooses a cloud-backed provider. Compare Codex and Qwen on the same sample transcripts for Russian output, factual accuracy, decisions, owners, deadlines, wall time and local CPU/GPU load. Define which automatic features use the selected provider before wiring it into the pipeline.

## 4. Agent handoff

Select or build a skill that turns meeting notes into a handoff for another agent. Include the goal, accepted decisions, constraints, ownership, open questions, next actions and transcript timestamps. Verify the format against a synthetic client meeting and an internal design discussion.
