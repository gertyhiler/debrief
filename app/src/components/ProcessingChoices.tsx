import { open } from "@tauri-apps/plugin-dialog";
import { useState } from "react";
import { Button, Select } from "@/components/ui";
import { cmd, type Settings } from "@/lib/ipc";

export function WhisperFile({ label, path, onChange }: {
  label: string;
  path: string | null;
  onChange: (path: string | null) => Promise<void>;
}) {
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function choose() {
    setChecking(true);
    setError(null);
    try {
      const selected = await open({
        title: `Choose Whisper file for ${label.toLowerCase()}`,
        filters: [{ name: "Whisper model", extensions: ["bin"] }],
      });
      if (typeof selected === "string") {
        await onChange(await cmd.validateWhisperFile(selected));
      }
    } catch (error) {
      setError(String(error));
    } finally {
      setChecking(false);
    }
  }

  return (
    <div className="min-w-0">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" disabled={checking} onClick={() => void choose()}>
          {checking ? "Checking model…" : path ? "Change Whisper file" : "Use existing Whisper file"}
        </Button>
        {path && (
          <Button variant="ghost" size="sm" disabled={checking} onClick={() => {
            setError(null);
            void onChange(null).catch((error) => setError(String(error)));
          }}>
            Use catalog
          </Button>
        )}
      </div>
      {path && <p className="mt-1 truncate text-[12px] text-ink-3" title={path}>{path}</p>}
      {error && <p role="alert" className="mt-1 text-[12px] text-ember">{error}</p>}
    </div>
  );
}

export function SummaryProviderPick({ settings, onChange }: {
  settings: Settings;
  onChange: (patch: Partial<Settings>) => Promise<void>;
}) {
  return (
    <div className="grid gap-2">
      <label className="block">
        <span className="mb-1 block text-[12px] font-medium text-ink-2">Summary provider</span>
        <Select value={settings.summary_provider} onChange={(e) => void onChange({ summary_provider: e.target.value as Settings["summary_provider"] })}>
          <option value="assistant">Debrief AI assistant</option>
          <option value="codex_cli">Codex CLI</option>
        </Select>
      </label>
      {settings.summary_provider === "codex_cli" && (
        <>
          <label className="block">
            <span className="mb-1 block text-[12px] font-medium text-ink-2">Summary language</span>
            <Select value={settings.summary_language ?? ""} onChange={(e) => void onChange({ summary_language: e.target.value || null })}>
              <option value="">Match transcript</option>
              <option value="Russian">Russian</option>
              <option value="English">English</option>
            </Select>
          </label>
          <p className="text-[12px] text-ink-3">
            Codex uses your existing ChatGPT login and sends the transcript to OpenAI after recording or when you regenerate. Whisper processes audio locally.
          </p>
        </>
      )}
    </div>
  );
}
