// frontend/src/components/teams/TeamSplitPanel.jsx
// Admin panel: split teams of 8+ members into two sub-teams, or merge them.

import { useCallback, useEffect, useState } from "react";
import api from "../../services/api";
import { btn, C, inp, radius } from "../../styles/theme";
import ConfirmModal from "../common/ConfirmModal";

const L = {
  en: {
    title: "Teams to split",
    split: "Split team",
    merge: "Merge back",
    leader: "Leader",
    name: "Sub-team name",
    cancel: "Cancel",
    uneven: "Groups must be equal or differ by one.",
    pending: "This team has pending reports. Split anyway?",
    confirm: "Merge the two sub-teams?",
    confirmSplitTitle: "Pending reports",
    confirmSplitBtn: "Split anyway",
    confirmMergeTitle: "Merge sub-teams",
    confirmMergeBtn: "Merge back",
    splitSuccess: "Team split successfully",
    mergeSuccess: "Sub-teams merged successfully",
  },
  am: {
    title: "የሚከፈሉ ቡድኖች",
    split: "ቡድኑን ክፈል",
    merge: "መልሰህ አዋህድ",
    leader: "መሪ",
    name: "የንዑስ ቡድን ስም",
    cancel: "ሰርዝ",
    uneven: "ቡድኖቹ እኩል ወይም በአንድ ብቻ መለያየት አለባቸው።",
    pending: "ይህ ቡድን ያልተጠናቀቁ ሪፖርቶች አሉት። ይከፈል?",
    confirm: "ሁለቱ ንዑስ ቡድኖች ይዋሃዱ?",
    confirmSplitTitle: "ያልተጠናቀቁ ሪፖርቶች",
    confirmSplitBtn: "አሁንም ክፈል",
    confirmMergeTitle: "ንዑስ ቡድኖችን አዋህድ",
    confirmMergeBtn: "መልሰህ አዋህድ",
    splitSuccess: "ቡድኑ በተሳካ ሁኔታ ተከፍሏል",
    mergeSuccess: "ንዑስ ቡድኖቹ በተሳካ ሁኔታ ተዋህደዋል",
  },
  om: {
    title: "Gareewwan qoodaman",
    split: "Garee qoodi",
    merge: "Walitti deebisi",
    leader: "Hoogganaa",
    name: "Maqaa garee xiqqaa",
    cancel: "Haqi",
    uneven: "Gareewwan wal qixa ykn tokkoon qofa garaagarummaa qabaachuu qabu.",
    pending: "Gareen kun gabaasa hin xumuramne qaba. Haa qoodamuu?",
    confirm: "Gareewwan xiqqoo lamaan walitti haa makamanii?",
    confirmSplitTitle: "Gabaasawwan hin xumuramne",
    confirmSplitBtn: "Haa qoodamu",
    confirmMergeTitle: "Gareewwan xiqqoo walitti maki",
    confirmMergeBtn: "Walitti deebisi",
    splitSuccess: "Gareen milsoonni qoodameera",
    mergeSuccess: "Gareewwan xiqqoon milsoonni walitti makaman",
  },
};

const roster = (team) => {
  const map = new Map();
  [team.leader, ...(team.members || [])]
    .filter(Boolean)
    .forEach((m) => map.set(m._id, m));
  return [...map.values()];
};

export default function TeamSplitPanel({ lang = "en", onChanged }) {
  const t = L[lang] || L.en;
  const [teams, setTeams] = useState([]);
  const [draft, setDraft] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  // { type: "pending" | "merge", message, onConfirm }
  const [confirm, setConfirm] = useState(null);

  const load = useCallback(async () => {
    try {
      const res = await api.get("/teams");
      setTeams(res.data || []);
    } catch (e) {
      setError(e.response?.data?.message || e.message);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  // Low-level executor: busy + error handling, no confirm clearing.
  const exec = async (fn) => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await fn();
      await load();
      onChanged?.();
      return true;
    } catch (e) {
      setError(e.response?.data?.message || e.message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  // Proposed split: alternate members, so an odd count gives A one extra
  const open = (team) => {
    const people = roster(team);
    setError("");
    setNotice("");
    setDraft({
      team,
      people,
      side: Object.fromEntries(people.map((p, i) => [p._id, i % 2])),
      leaders: [people[0]._id, people[1]._id],
      names: ["A", "B"],
    });
  };

  const inGroup = (i) => draft.people.filter((p) => draft.side[p._id] === i);
  const leaderOf = (i) =>
    inGroup(i).some((p) => p._id === draft.leaders[i])
      ? draft.leaders[i]
      : inGroup(i)[0]?._id;

  const submit = async () => {
    const groups = [0, 1].map((i) => ({
      name: draft.names[i],
      leader: leaderOf(i),
      members: inGroup(i).map((p) => p._id),
    }));
    const url = `/teams/${draft.team._id}/split`;

    setBusy(true);
    setError("");
    setNotice("");
    try {
      await api.post(url, { groups });
      setDraft(null);
      await load();
      onChanged?.();
      setNotice(t.splitSuccess);
    } catch (e) {
      if (e.response?.data?.code === "PENDING_REPORTS") {
        // Open in-app confirm; do NOT close it in a finally block.
        setConfirm({
          type: "pending",
          message: t.pending,
          onConfirm: async () => {
            const ok = await exec(() => api.post(url, { groups, force: true }));
            if (ok) {
              setDraft(null);
              setNotice(t.splitSuccess);
            }
          },
        });
      } else {
        setError(e.response?.data?.message || e.message);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleConfirm = async () => {
    const pendingConfirm = confirm;
    if (!pendingConfirm?.onConfirm) {
      setConfirm(null);
      return;
    }
    setBusy(true);
    try {
      await pendingConfirm.onConfirm();
    } finally {
      setBusy(false);
      setConfirm(null);
    }
  };

  const large = teams.filter(
    (x) => !x.isSplit && !x.parentTeam && roster(x).length >= 8,
  );
  const split = teams.filter((x) => x.isSplit);
  if (!large.length && !split.length && !error) return null;

  const even = draft && Math.abs(inGroup(0).length - inGroup(1).length) <= 1;
  const field = { ...inp, padding: "6px 8px", fontSize: 13, width: "100%" };
  const row = {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
    marginBottom: 6,
    fontSize: 13,
  };

  return (
    <section
      style={{
        border: `1px solid ${C.border}`,
        borderRadius: radius.lg,
        padding: 14,
        marginBottom: 16,
        background: C.white,
      }}
    >
      <h3 style={{ margin: "0 0 10px", fontSize: 15, color: C.dark }}>
        {t.title}
      </h3>
      {error && <p style={{ color: "#B91C1C", fontSize: 12 }}>{error}</p>}
      {notice && <p style={{ color: "#15803D", fontSize: 12 }}>{notice}</p>}

      {[...large, ...split].map((team) => (
        <div key={team._id} style={row}>
          <span>
            {team.name}
            {!team.isSplit && ` (${roster(team).length})`}
          </span>
          <button
            type="button"
            style={btn.secondary}
            disabled={busy}
            onClick={() => {
              if (!team.isSplit) return open(team);
              setConfirm({
                type: "merge",
                message: t.confirm,
                onConfirm: async () => {
                  const ok = await exec(() =>
                    api.delete(`/teams/${team._id}/split`),
                  );
                  if (ok) setNotice(t.mergeSuccess);
                },
              });
            }}
          >
            {team.isSplit ? t.merge : t.split}
          </button>
        </div>
      ))}

      {draft && (
        <div style={{ borderTop: `1px solid ${C.border}`, paddingTop: 10 }}>
          <strong>{draft.team.name}</strong>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
            {[0, 1].map((i) => (
              <div key={i} style={{ flex: "1 1 180px" }}>
                <label style={{ fontSize: 12 }}>
                  {t.name} ({inGroup(i).length})
                  <input
                    style={field}
                    value={draft.names[i]}
                    onChange={(e) => {
                      const names = [...draft.names];
                      names[i] = e.target.value;
                      setDraft({ ...draft, names });
                    }}
                  />
                </label>
                <label style={{ fontSize: 12 }}>
                  {t.leader}
                  <select
                    style={field}
                    value={leaderOf(i) || ""}
                    onChange={(e) => {
                      const leaders = [...draft.leaders];
                      leaders[i] = e.target.value;
                      setDraft({ ...draft, leaders });
                    }}
                  >
                    {inGroup(i).map((p) => (
                      <option key={p._id} value={p._id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            ))}
          </div>

          <div style={{ marginTop: 10 }}>
            {draft.people.map((p) => (
              <label key={p._id} style={row}>
                {p.name}
                <select
                  style={{ ...field, width: 140 }}
                  value={draft.side[p._id]}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      side: { ...draft.side, [p._id]: Number(e.target.value) },
                    })
                  }
                >
                  {[0, 1].map((i) => (
                    <option key={i} value={i}>
                      {draft.names[i] || "AB"[i]}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>

          {!even && <p style={{ color: "#B45309" }}>{t.uneven}</p>}
          <div style={{ display: "flex", gap: 8 }}>
            <button
              type="button"
              style={btn.primary}
              disabled={busy || !even}
              onClick={submit}
            >
              {t.split}
            </button>
            <button
              type="button"
              style={btn.secondary}
              onClick={() => setDraft(null)}
            >
              {t.cancel}
            </button>
          </div>
        </div>
      )}

      <ConfirmModal
        isOpen={Boolean(confirm)}
        onClose={() => {
          if (!busy) setConfirm(null);
        }}
        onConfirm={handleConfirm}
        title={
          confirm?.type === "merge" ? t.confirmMergeTitle : t.confirmSplitTitle
        }
        message={confirm?.message || ""}
        confirmText={
          confirm?.type === "merge" ? t.confirmMergeBtn : t.confirmSplitBtn
        }
        cancelText={t.cancel}
        loading={busy}
      />
    </section>
  );
}
