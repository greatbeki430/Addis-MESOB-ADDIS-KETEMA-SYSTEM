// Run from the frontend folder:  node apply-forum-changes.cjs
// Writes the complete updated ForumReport.jsx and keeps ForumReport.jsx.bak.
// If any location is not found, nothing is written.
const fs = require("fs");
const file = process.argv[2] || "src/pages/ForumReport.jsx";
const read = (f) => fs.readFileSync(f, "utf8").replace(/\r\n/g, "\n");
const original = read(file);
if (original.includes("useFormDraft")) {
  console.log("Already applied. Nothing changed.");
  process.exit(0);
}
const lines = original.split("\n");

const locate = (block, from = 0) => {
  const want = block.split("\n").map((s) => s.trim());
  const hits = [];
  for (let i = from; i <= lines.length - want.length; i++)
    if (want.every((w, j) => lines[i + j].trim() === w)) hits.push(i);
  return { hits, size: want.length };
};

const spec = read(__filename).split("\n/*PATCH\n")[1].split("\nPATCH*/")[0];
for (const part of spec.split(/^=== FIND\n/m).filter(Boolean)) {
  const [, find, to, put] = part.match(
    /^([\s\S]*?)\n(?:=== TO\n([\s\S]*?)\n)?=== PUT\n([\s\S]*?)\n?$/,
  );
  const start = locate(find);
  if (start.hits.length !== 1) {
    console.error(`Stopped: found ${start.hits.length} matches for:\n${find}`);
    process.exit(1);
  }
  let end = start.hits[0] + start.size;
  if (to) {
    const last = locate(to, end);
    if (!last.hits.length) {
      console.error(`Stopped: could not find:\n${to}`);
      process.exit(1);
    }
    end = last.hits[0] + last.size;
  }
  lines.splice(start.hits[0], end - start.hits[0], ...put.split("\n"));
}

fs.writeFileSync(`${file}.bak`, original);
fs.writeFileSync(file, lines.join("\n"));
console.log(`Updated ${file}. Original saved as ${file}.bak`);

/*PATCH
=== FIND
import { useTimerBeep } from "../hooks/useTimerBeep";
=== PUT
import { useTimerBeep } from "../hooks/useTimerBeep";
import { useFormDraft } from "../hooks/useFormDraft";
import TeamSplitPanel from "../components/teams/TeamSplitPanel";
=== FIND
// English fallbacks for the "what is still missing" labels
=== PUT
const blankForm = () => ({
  date: new Date().toISOString().split("T")[0],
  timeStart: "",
  timeEnd: "",
  present: [""],
  absent: [{ name: "", reason: "" }],
  prevResults: [""],
  topics: [""],
  explanation: "",
  gaps: [""],
  agreements: [""],
  signatures: [""],
});

// English fallbacks for the "what is still missing" labels
=== FIND
const [loadingTeams, setLoadingTeams] = useState(false);
=== PUT
  const [loadingTeams, setLoadingTeams] = useState(false);
  const [teamsVersion, setTeamsVersion] = useState(0);
=== FIND
const skipRosterResetRef = useRef(false);
=== PUT
  const skipRosterResetRef = useRef(false);
  const incomingReportRef = useRef(null); // server report being continued
  const saveQueueRef = useRef(Promise.resolve()); // one autosave at a time
  const sessionRef = useRef(0); // changes on reset or team switch
  const autoSaveRef = useRef(null);
=== FIND
const handleAutoSave = useCallback(async () => {
=== TO
}, [buildReportPayload, tf, showToast, isReportLocked]);
=== PUT
  const handleAutoSave = useCallback(() => {
    if (isReportLocked) return Promise.resolve(null);
    const payload = buildReportPayload();
    const session = sessionRef.current;
    const run = saveQueueRef.current
      .catch(() => {})
      .then(async () => {
        if (session !== sessionRef.current) return null;
        try {
          const response = await forumReportService.autoSave({
            ...payload,
            // read here so a queued save reuses the first save's id
            meetingId:
              editingIdRef.current || savedProgressIdRef.current || undefined,
            isAutoSave: true,
            status: "in_progress",
          });
          if (session !== sessionRef.current) return response;
          setLastAutoSaveTime(new Date());
          const id = response?.meeting?._id || response?._id || null;
          if (id) {
            savedProgressIdRef.current = id;
            setSavedProgressId(id);
          }
          return response;
        } catch (error) {
          console.error("Auto-save failed:", error);
          if (error.response?.status === 404) {
            savedProgressIdRef.current = null;
            editingIdRef.current = null;
            setSavedProgressId(null);
            setEditingId(null);
          }
          showToast(tf("autoSaveError", "Auto-save failed"), "error");
          throw error;
        }
      });
    saveQueueRef.current = run;
    return run;
  }, [buildReportPayload, tf, showToast, isReportLocked]);
=== FIND
const autoSaveTimerRef = useRef(null);
useEffect(() => {
=== PUT
  const autoSaveTimerRef = useRef(null);
  useEffect(() => {
    autoSaveRef.current = handleAutoSave;
  }, [handleAutoSave]);
  useEffect(() => {
=== FIND
autoSaveTimerRef.current = setTimeout(() => {
=== TO
}, [form, roster, attendanceMode, isReportLocked, submitted, handleAutoSave]);
=== PUT
    autoSaveTimerRef.current = setTimeout(() => {
      autoSaveRef.current?.().catch(() => {});
    }, 3_000);
    return () => clearTimeout(autoSaveTimerRef.current);
  }, [form, roster, attendanceMode, signatureMap, isReportLocked, submitted]);
=== FIND
const formattedTeams = response.data.map((team) => ({
=== PUT
            const openTeams = response.data.filter((team) => !team.isSplit);
            const formattedTeams = openTeams.map((team) => ({
=== FIND
}, [selectedTeam, tf, isAdmin, user]);
=== PUT
  }, [selectedTeam, tf, isAdmin, user, teamsVersion]);
=== FIND
}, [teamId, loadRoster]);
=== PUT
  }, [teamId, loadRoster]);

  // ─── Local draft (saved while typing) ──────────────────────
  const userId = user?._id || user?.id;
  const draftKey =
    teamId && userId ? `forum_report_draft_${teamId}:${userId}` : null;

  const draftData = useMemo(
    () => ({
      form,
      roster,
      signatureMap,
      attendanceMode,
      aiGeneratedContent,
      loadedStatus,
      reportId: editingId || savedProgressId,
    }),
    [
      form,
      roster,
      signatureMap,
      attendanceMode,
      aiGeneratedContent,
      loadedStatus,
      editingId,
      savedProgressId,
    ],
  );

  const hasDraftContent =
    hasReportContent(form) ||
    !!form.timeStart ||
    form.present.some((p) => p?.trim()) ||
    form.absent.some((a) => a?.name?.trim() || a?.reason?.trim()) ||
    form.signatures.some(Boolean) ||
    Object.keys(signatureMap).length > 0 ||
    roster.some((r) => r.status === "absent" || r.source === "manual");

  const applyDraftState = (d) => {
    const id = d?.reportId || null;
    sessionRef.current += 1;
    editingIdRef.current = id;
    savedProgressIdRef.current = id;
    setEditingId(id);
    setSavedProgressId(id);
    setForm(d?.form || blankForm());
    setSignatureMap(d?.signatureMap || {});
    setAttendanceMode(d?.attendanceMode || "sync");
    setAiGeneratedContent(d?.aiGeneratedContent || null);
    setLoadedStatus(d?.loadedStatus || null);
    setIsReportLocked(false);
    setExtensionRequested(false);
    setOriginals({});
    if (d) setRoster(d.roster || []);
  };

  const { draftSavedAt, clearDraft } = useFormDraft({
    storageKey: draftKey,
    data: draftData,
    hasContent: hasDraftContent,
    enabled: !isReportLocked && !submitted,
    onRestore: applyDraftState,
    onEmpty: () => applyDraftState(null),
    incomingRef: incomingReportRef,
  });
=== FIND
if (tid !== String(teamId || "")) skipRosterResetRef.current = true;
=== PUT
    if (tid !== String(teamId || "")) skipRosterResetRef.current = true;
    incomingReportRef.current = {
      id: report._id,
      updatedAt: Date.parse(report.updatedAt) || 0,
    };
=== FIND
const resetForm = useCallback(() => {
=== PUT
  const resetForm = useCallback(() => {
    sessionRef.current += 1;
    editingIdRef.current = null;
    clearDraft();
=== FIND
}, [STORAGE_KEY, resetTimer]);
=== PUT
  }, [STORAGE_KEY, resetTimer, clearDraft]);
=== FIND
const targetId = editingId || savedProgressId;
=== PUT
      await saveQueueRef.current.catch(() => {});
      const targetId = editingIdRef.current || savedProgressIdRef.current;
=== FIND
if (onReportSaved) onReportSaved(selectedTeam?.id, form);
=== PUT
      if (onReportSaved) onReportSaved(selectedTeam?.id, form);
      clearDraft();
=== FIND
<AutoSaveIndicator
=== TO
/>
=== PUT
            <AutoSaveIndicator
              isSaving={saving}
              isSaved={Boolean(draftSavedAt)}
              lastSavedAt={draftSavedAt || lastAutoSaveTime}
              t={{
                saving: tf("saving", "Saving..."),
                saved: {
                  am: "ረቂቁ በዚህ መሣሪያ ላይ ተቀምጧል",
                  om: "Wixineen meeshaa kana irratti olkaa'ameera",
                  en: "Draft saved on this device",
                }[currentLang],
                autoSaveReady: tf("autoSaveReady", "Auto-save ready"),
              }}
            />
=== FIND
<TeamSelector
=== PUT
          {isAdmin && (
            <TeamSplitPanel
              lang={currentLang}
              onChanged={() => setTeamsVersion((v) => v + 1)}
            />
          )}
          <TeamSelector
PATCH*/
