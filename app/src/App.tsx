import { useEffect, useMemo, useState } from "react";
import { createHashRouter, Navigate, RouterProvider, useParams } from "react-router-dom";
import { Shell } from "@/components/Shell";
import { Spinner } from "@/components/ui";
import { cmd } from "@/lib/ipc";
import { installTheme } from "@/lib/theme";
import { AskPage } from "@/routes/Ask";
import { Library, LibraryIndex } from "@/routes/Library";
import { MeetingPage } from "@/routes/Meeting";
import { Onboarding } from "@/routes/Onboarding";
import { SettingsPage } from "@/routes/Settings";
import { Popup } from "@/windows/Popup";
import { RecordBar } from "@/windows/RecordBar";

installTheme();

const windowKind = new URLSearchParams(window.location.search).get("window");

export default function App() {
  if (windowKind === "popup" || windowKind === "recordbar") {
    document.body.classList.add("transparent");
    return windowKind === "popup" ? <Popup /> : <RecordBar />;
  }
  return <MainApp />;
}

function MainApp() {
  const [onboarded, setOnboarded] = useState<boolean | null>(null);
  useEffect(() => {
    cmd.getSettings().then((s) => setOnboarded(s.onboarded), () => setOnboarded(true));
  }, []);
  // Onboarding flips this when it finishes, otherwise "/" would bounce straight back to it.
  const router = useMemo(
    () =>
      createHashRouter([
        { path: "/onboarding", element: <Onboarding onDone={() => setOnboarded(true)} /> },
        {
          path: "/",
          element: onboarded ? <Shell /> : <Navigate to="/onboarding" replace />,
          children: [
            {
              element: <Library />,
              children: [
                { index: true, element: <LibraryIndex /> },
                { path: "meeting/:id", element: <MeetingRoute /> },
              ],
            },
            { path: "ask", element: <AskPage /> },
            { path: "settings", element: <SettingsPage /> },
          ],
        },
      ]),
    [onboarded],
  );
  if (onboarded === null) return <div className="grid h-full place-items-center"><Spinner /></div>;
  return <RouterProvider router={router} />;
}

function MeetingRoute() {
  const { id } = useParams();
  return <MeetingPage key={id} />;
}
