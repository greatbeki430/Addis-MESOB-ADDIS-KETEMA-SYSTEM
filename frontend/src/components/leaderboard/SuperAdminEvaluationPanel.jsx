// frontend/src/components/leaderboard/SuperAdminEvaluationPanel.jsx
import { useEffect, useState, useCallback, useMemo } from "react";
import {
  FiShield,
  FiUsers,
  FiUser,
  FiCheckCircle,
  FiSave,
  FiTrash2,
  FiSearch,
  FiLoader,
  FiAlertCircle,
  FiSliders,
  FiAward,
  FiFileText,
  FiMessageSquare,
  FiSend,
  FiInfo,
} from "react-icons/fi";
import { useLanguage } from "../../hooks/useLanguage";
import { useToast } from "../../hooks/useToast";
import { leaderboardAPI } from "../../services/api";
import { C, F, SPACING, FONT_SIZES, radius } from "../../styles/theme";
import ConfirmModal from "../common/ConfirmModal";

const DEFAULT_CRITERIA = [
  {
    key: "serviceDelivery",
    maxPoints: 25,
    label: "Service Delivery & Citizen Impact",
  },
  {
    key: "workDiscipline",
    maxPoints: 20,
    label: "Work Discipline & Ethics",
  },
  {
    key: "qualityExecution",
    maxPoints: 25,
    label: "Task Quality & Target Execution",
  },
  {
    key: "teamworkCollaboration",
    maxPoints: 15,
    label: "Cooperation & Peer Forum",
  },
  {
    key: "innovationAccountability",
    maxPoints: 15,
    label: "Innovation & Accountability",
  },
];

const BADGE_PRESETS = [
  "Top Performer",
  "Service Champion",
  "Innovation Star",
  "Team Pillar",
  "Excellence Award",
];

const emptyCriteriaObj = () => ({
  serviceDelivery: "",
  workDiscipline: "",
  qualityExecution: "",
  teamworkCollaboration: "",
  innovationAccountability: "",
});

const sumCriteria = (criteriaList, scoresObj) => {
  let hasAny = false;
  let total = 0;
  for (const c of criteriaList) {
    const raw = scoresObj?.[c.key];
    if (raw !== "" && raw !== null && raw !== undefined) {
      const n = Number(raw);
      if (Number.isFinite(n)) {
        hasAny = true;
        total += Math.max(0, Math.min(c.maxPoints, n));
      }
    }
  }
  return hasAny ? Math.round(total * 10) / 10 : "";
};

const StatusPill = ({ status, t }) => {
  const cfg =
    status === "published"
      ? {
          bg: "#DCFCE7",
          fg: "#15803D",
          label: t("leaderboard.saStatusPublished") || "Published",
        }
      : status === "draft"
        ? {
            bg: "#FEF3C7",
            fg: "#92400E",
            label: t("leaderboard.saStatusDraft") || "Draft",
          }
        : {
            bg: C.bg,
            fg: C.muted,
            label: t("leaderboard.saStatusUnscored") || "Not Scored",
          };
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 4,
        padding: "2px 9px",
        borderRadius: radius.pill,
        background: cfg.bg,
        color: cfg.fg,
        fontSize: 10,
        fontWeight: 700,
      }}
    >
      {cfg.label}
    </span>
  );
};

const SuperAdminEvaluationPanel = ({
  period,
  initialSubTab = "teams",
  refreshKey = 0,
  onEvaluationsSaved,
}) => {
  const { t } = useLanguage();
  const { showToast } = useToast();

  const [subTab, setSubTab] = useState(initialSubTab); // "teams" | "people"
  const [scoringMode, setScoringMode] = useState("criteria"); // "criteria" | "direct"

  // ─── Team Scoring State ──────────────────────────────────
  const [teamsLoading, setTeamsLoading] = useState(true);
  const [teamsError, setTeamsError] = useState("");
  const [criteriaList, setCriteriaList] = useState(DEFAULT_CRITERIA);
  const [teamRows, setTeamRows] = useState([]);
  const [teamDrafts, setTeamDrafts] = useState({});
  const [teamPeriodWindow, setTeamPeriodWindow] = useState({
    from: "",
    to: "",
  });
  const [savingTeams, setSavingTeams] = useState(false);

  // ─── People Scoring State ────────────────────────────────
  const [peopleLoading, setPeopleLoading] = useState(true);
  const [peopleError, setPeopleError] = useState("");
  const [peopleRows, setPeopleRows] = useState([]);
  const [peopleDrafts, setPeopleDrafts] = useState({});
  const [peoplePeriodWindow, setPeoplePeriodWindow] = useState({
    from: "",
    to: "",
  });
  const [savingPeople, setSavingPeople] = useState(false);

  const [peopleSearch, setPeopleSearch] = useState("");
  const [peopleTeamFilter, setPeopleTeamFilter] = useState("all");
  const [peopleViewFilter, setPeopleViewFilter] = useState("all"); // "all" | "scored" | "internal"

  // ─── Confirm Clear Modal State ───────────────────────────
  const [confirmClear, setConfirmClear] = useState({
    open: false,
    kind: null, // "team" | "person"
    id: null,
    name: "",
    loading: false,
  });

  useEffect(() => {
    const timer = setTimeout(() => {
      if (initialSubTab === "teams" || initialSubTab === "people") {
        setSubTab(initialSubTab);
      }
    }, 0);
    return () => clearTimeout(timer);
  }, [initialSubTab]);

  const periodFromParam = period?.from;
  const periodToParam = period?.to;

  // ─── Load Team Reference + Existing Evals ────────────────
  const loadTeams = useCallback(async () => {
    setTeamsLoading(true);
    setTeamsError("");
    try {
      const params = {};
      if (periodFromParam) params.from = periodFromParam;
      if (periodToParam) params.to = periodToParam;
      const res = await leaderboardAPI.getSuperAdminTeamScoring(params);
      const list = res.data.teams || [];
      const criteria = res.data.criteria || DEFAULT_CRITERIA;
      setCriteriaList(criteria);
      setTeamRows(list);
      setTeamPeriodWindow({
        from: res.data.period?.from || periodFromParam || "",
        to: res.data.period?.to || periodToParam || "",
      });

      const initialDrafts = {};
      let detectedMode = null;
      for (const row of list) {
        const ev = row.evaluation;
        if (ev) {
          if (!detectedMode) detectedMode = ev.scoringMode;
          const cs = {};
          for (const c of criteria) {
            const v = ev.criteriaScores?.[c.key];
            cs[c.key] =
              ev.scoringMode === "criteria" && v !== undefined && v !== null
                ? String(v)
                : "";
          }
          initialDrafts[row.teamId] = {
            scoringMode: ev.scoringMode || "criteria",
            criteriaScores: cs,
            totalScore:
              ev.totalScore !== undefined && ev.totalScore !== null
                ? String(ev.totalScore)
                : "",
            remarks: ev.remarks || "",
            status: ev.status || "published",
          };
        } else {
          initialDrafts[row.teamId] = {
            scoringMode: "criteria",
            criteriaScores: emptyCriteriaObj(),
            totalScore: "",
            remarks: "",
            status: "unscored",
          };
        }
      }
      setTeamDrafts(initialDrafts);
      if (detectedMode) setScoringMode(detectedMode);
    } catch (e) {
      if (e?.response?.status === 404) {
        setTeamsError(
          "Super Admin scoring endpoint (/api/leaderboard/superadmin/teams) returned 404. The backend server is still running an older build — please deploy the latest backend.",
        );
      } else {
        setTeamsError(
          e?.response?.data?.message ||
            t("leaderboard.loadError") ||
            "Failed to load team scoring workspace.",
        );
      }
    } finally {
      setTeamsLoading(false);
    }
  }, [periodFromParam, periodToParam, t]);

  // ─── Load People Reference + Existing Evals ──────────────
  const loadPeople = useCallback(async () => {
    setPeopleLoading(true);
    setPeopleError("");
    try {
      const params = {};
      if (periodFromParam) params.from = periodFromParam;
      if (periodToParam) params.to = periodToParam;
      const res = await leaderboardAPI.getSuperAdminPeopleScoring(params);
      const list = res.data.people || [];
      setPeopleRows(list);
      setPeoplePeriodWindow({
        from: res.data.period?.from || periodFromParam || "",
        to: res.data.period?.to || periodToParam || "",
      });

      const initialDrafts = {};
      for (const p of list) {
        const ev = p.evaluation;
        initialDrafts[p.userId] = {
          score:
            ev && ev.score !== undefined && ev.score !== null
              ? String(ev.score)
              : "",
          badge: ev?.badge || "",
          remarks: ev?.remarks || "",
          status: ev?.status || "unscored",
        };
      }
      setPeopleDrafts(initialDrafts);
    } catch (e) {
      if (e?.response?.status === 404) {
        setPeopleError(
          "Super Admin scoring endpoint (/api/leaderboard/superadmin/people) returned 404. The backend server is still running an older build — please deploy the latest backend.",
        );
      } else {
        setPeopleError(
          e?.response?.data?.message ||
            t("leaderboard.loadError") ||
            "Failed to load individual scoring workspace.",
        );
      }
    } finally {
      setPeopleLoading(false);
    }
  }, [periodFromParam, periodToParam, t]);

  useEffect(() => {
    const t1 = setTimeout(loadTeams, 0);
    const t2 = setTimeout(loadPeople, 0);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [loadTeams, loadPeople, refreshKey]);

  // ─── Mode switch (Criteria <-> Direct) ───────────────────
  const handleModeSwitch = (nextMode) => {
    setScoringMode(nextMode);
    setTeamDrafts((prev) => {
      const updated = {};
      for (const [tid, draft] of Object.entries(prev)) {
        let nextTotal = draft.totalScore;
        if (nextMode === "criteria") {
          const summed = sumCriteria(criteriaList, draft.criteriaScores);
          nextTotal = summed !== "" ? String(summed) : "";
        }
        updated[tid] = {
          ...draft,
          scoringMode: nextMode,
          totalScore: nextTotal,
        };
      }
      return updated;
    });
  };

  // ─── Team Field Updaters ─────────────────────────────────
  const updateTeamCriterion = (teamId, cKey, maxPts, rawValue) => {
    setTeamDrafts((prev) => {
      const cur = prev[teamId] || {
        scoringMode,
        criteriaScores: emptyCriteriaObj(),
        totalScore: "",
        remarks: "",
        status: "unscored",
      };
      let cleaned = rawValue;
      if (rawValue !== "") {
        const num = Number(rawValue);
        if (Number.isFinite(num)) {
          cleaned = String(Math.max(0, Math.min(maxPts, num)));
        }
      }
      const nextCriteria = { ...cur.criteriaScores, [cKey]: cleaned };
      const summed = sumCriteria(criteriaList, nextCriteria);
      return {
        ...prev,
        [teamId]: {
          ...cur,
          scoringMode: "criteria",
          criteriaScores: nextCriteria,
          totalScore: summed !== "" ? String(summed) : "",
        },
      };
    });
  };

  const updateTeamDirectScore = (teamId, rawValue) => {
    setTeamDrafts((prev) => {
      const cur = prev[teamId] || {
        scoringMode: "direct",
        criteriaScores: emptyCriteriaObj(),
        totalScore: "",
        remarks: "",
        status: "unscored",
      };
      let cleaned = rawValue;
      if (rawValue !== "") {
        const num = Number(rawValue);
        if (Number.isFinite(num)) {
          cleaned = String(Math.max(0, Math.min(100, num)));
        }
      }
      return {
        ...prev,
        [teamId]: {
          ...cur,
          scoringMode: "direct",
          totalScore: cleaned,
        },
      };
    });
  };

  const updateTeamRemarks = (teamId, remarks) => {
    setTeamDrafts((prev) => ({
      ...prev,
      [teamId]: {
        ...(prev[teamId] || {}),
        remarks,
      },
    }));
  };

  // ─── Live Projected Ranks for Team Scoring ───────────────
  const projectedTeamRanks = useMemo(() => {
    const scored = [];
    for (const row of teamRows) {
      const d = teamDrafts[row.teamId];
      if (!d) continue;
      const effectiveScore =
        scoringMode === "criteria"
          ? sumCriteria(criteriaList, d.criteriaScores)
          : d.totalScore !== ""
            ? Number(d.totalScore)
            : "";
      if (effectiveScore !== "" && Number.isFinite(Number(effectiveScore))) {
        scored.push({
          teamId: row.teamId,
          teamName: row.teamName,
          score: Math.round(Number(effectiveScore) * 10) / 10,
        });
      }
    }
    scored.sort(
      (a, b) => b.score - a.score || a.teamName.localeCompare(b.teamName),
    );
    const rankMap = new Map();
    scored.forEach((item, idx) =>
      rankMap.set(item.teamId, { rank: idx + 1, score: item.score }),
    );
    return { ordered: scored, rankMap };
  }, [teamRows, teamDrafts, scoringMode, criteriaList]);

  // ─── Save Team Evaluations ───────────────────────────────
  const handleSaveTeams = async (status) => {
    const payloadEvals = [];
    for (const row of teamRows) {
      const d = teamDrafts[row.teamId];
      if (!d) continue;
      if (scoringMode === "criteria") {
        const summed = sumCriteria(criteriaList, d.criteriaScores);
        if (summed === "") continue;
        const cs = {};
        for (const c of criteriaList) {
          const val = d.criteriaScores?.[c.key];
          cs[c.key] = val === "" || val === undefined ? 0 : Number(val);
        }
        payloadEvals.push({
          teamId: row.teamId,
          scoringMode: "criteria",
          criteriaScores: cs,
          totalScore: summed,
          remarks: d.remarks || "",
        });
      } else {
        if (d.totalScore === "" || d.totalScore === undefined) continue;
        const num = Number(d.totalScore);
        if (!Number.isFinite(num)) continue;
        payloadEvals.push({
          teamId: row.teamId,
          scoringMode: "direct",
          totalScore: Math.max(0, Math.min(100, num)),
          remarks: d.remarks || "",
        });
      }
    }

    if (payloadEvals.length === 0) {
      showToast(
        t("leaderboard.saNeedOneScore") ||
          "Enter a score for at least one entry before saving.",
        "warning",
      );
      return;
    }

    setSavingTeams(true);
    try {
      await leaderboardAPI.saveSuperAdminTeamEvaluations({
        from: teamPeriodWindow.from || periodFromParam || undefined,
        to: teamPeriodWindow.to || periodToParam || undefined,
        status,
        evaluations: payloadEvals,
      });
      showToast(
        status === "published"
          ? t("leaderboard.saSaveSuccess") ||
              "Official rankings published successfully!"
          : t("leaderboard.saDraftSuccess") || "Draft evaluations saved!",
        "success",
      );
      await loadTeams();
      onEvaluationsSaved?.();
    } catch (e) {
      showToast(
        e?.response?.data?.message || "Failed to save team evaluations.",
        "error",
      );
    } finally {
      setSavingTeams(false);
    }
  };

  // ─── People Draft Updaters ───────────────────────────────
  const updatePersonField = (userId, field, value) => {
    setPeopleDrafts((prev) => {
      const cur = prev[userId] || {
        score: "",
        badge: "",
        remarks: "",
        status: "unscored",
      };
      let nextVal = value;
      if (field === "score" && value !== "") {
        const num = Number(value);
        if (Number.isFinite(num)) {
          nextVal = String(Math.max(0, Math.min(100, num)));
        }
      }
      return {
        ...prev,
        [userId]: {
          ...cur,
          [field]: nextVal,
        },
      };
    });
  };

  const handleSavePeople = async (status) => {
    const payloadEvals = [];
    for (const p of peopleRows) {
      const d = peopleDrafts[p.userId];
      if (!d || d.score === "" || d.score === undefined) continue;
      const num = Number(d.score);
      if (!Number.isFinite(num)) continue;
      payloadEvals.push({
        userId: p.userId,
        score: Math.max(0, Math.min(100, num)),
        badge: d.badge || "",
        remarks: d.remarks || "",
      });
    }

    if (payloadEvals.length === 0) {
      showToast(
        t("leaderboard.saNeedOneScore") ||
          "Enter a score for at least one entry before saving.",
        "warning",
      );
      return;
    }

    setSavingPeople(true);
    try {
      await leaderboardAPI.saveSuperAdminIndividualEvaluations({
        from: peoplePeriodWindow.from || periodFromParam || undefined,
        to: peoplePeriodWindow.to || periodToParam || undefined,
        status,
        evaluations: payloadEvals,
      });
      showToast(
        status === "published"
          ? t("leaderboard.saSaveSuccess") ||
              "Official rankings published successfully!"
          : t("leaderboard.saDraftSuccess") || "Draft evaluations saved!",
        "success",
      );
      await loadPeople();
      onEvaluationsSaved?.();
    } catch (e) {
      showToast(
        e?.response?.data?.message || "Failed to save individual evaluations.",
        "error",
      );
    } finally {
      setSavingPeople(false);
    }
  };

  // ─── Clear Single Saved Evaluation ───────────────────────
  const executeClear = async () => {
    const { kind, id } = confirmClear;
    if (!kind || !id) return;
    setConfirmClear((prev) => ({ ...prev, loading: true }));
    try {
      if (kind === "team") {
        await leaderboardAPI.deleteSuperAdminTeamEvaluation(id, {
          from: teamPeriodWindow.from || periodFromParam || undefined,
          to: teamPeriodWindow.to || periodToParam || undefined,
        });
        await loadTeams();
      } else {
        await leaderboardAPI.deleteSuperAdminIndividualEvaluation(id, {
          from: peoplePeriodWindow.from || periodFromParam || undefined,
          to: peoplePeriodWindow.to || periodToParam || undefined,
        });
        await loadPeople();
      }
      showToast(
        t("leaderboard.saClearedSuccess") || "Evaluation cleared.",
        "success",
      );
      onEvaluationsSaved?.();
    } catch (e) {
      showToast(
        e?.response?.data?.message || "Failed to clear evaluation.",
        "error",
      );
    } finally {
      setConfirmClear({
        open: false,
        kind: null,
        id: null,
        name: "",
        loading: false,
      });
    }
  };

  const uniqueTeams = useMemo(() => {
    const set = new Set(
      peopleRows.map((p) => p.teamName).filter((n) => n && n !== "Unassigned"),
    );
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [peopleRows]);

  const filteredPeople = useMemo(() => {
    const q = peopleSearch.trim().toLowerCase();
    return peopleRows.filter((p) => {
      if (peopleTeamFilter !== "all" && p.teamName !== peopleTeamFilter) {
        return false;
      }
      const d = peopleDrafts[p.userId];
      if (peopleViewFilter === "scored") {
        if (!d || d.score === "" || d.score === undefined) return false;
      } else if (peopleViewFilter === "internal") {
        if (!p.reference?.internalEvalCount) return false;
      }
      if (!q) return true;
      return (
        (p.name || "").toLowerCase().includes(q) ||
        (p.teamName || "").toLowerCase().includes(q) ||
        (p.position || "").toLowerCase().includes(q)
      );
    });
  }, [
    peopleRows,
    peopleDrafts,
    peopleSearch,
    peopleTeamFilter,
    peopleViewFilter,
  ]);

  return (
    <div style={{ fontFamily: F.sans }}>
      {/* Header Banner */}
      <div
        style={{
          padding: SPACING.lg,
          borderRadius: radius.xl,
          background: `linear-gradient(135deg, ${C.purple}10, ${C.primary}0d)`,
          border: `1px solid ${C.purple}30`,
          marginBottom: SPACING.md,
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: SPACING.md,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <div
            style={{
              width: 42,
              height: 42,
              borderRadius: radius.lg,
              background: `linear-gradient(135deg, ${C.purple}, ${C.primary})`,
              color: "#fff",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            <FiShield size={20} />
          </div>
          <div>
            <h2
              style={{
                margin: 0,
                fontSize: FONT_SIZES.h3,
                fontWeight: 800,
                fontFamily: F.serif,
                color: C.dark,
              }}
            >
              {t("leaderboard.saTitle") ||
                "Super Admin Comparative Evaluation"}
            </h2>
            <p
              style={{
                margin: "3px 0 0",
                fontSize: FONT_SIZES.tiny,
                color: C.muted,
              }}
            >
              {t("leaderboard.saSubtitle") ||
                "Evaluate teams against each other and award unbiased org-wide individual points using objective activity as reference."}
            </p>
          </div>
        </div>

        {/* Sub-tab switcher */}
        <div
          style={{
            display: "inline-flex",
            gap: 6,
            padding: 4,
            background: "#fff",
            border: `1px solid ${C.border}`,
            borderRadius: radius.lg,
          }}
        >
          <button
            type="button"
            onClick={() => setSubTab("teams")}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              padding: "7px 14px",
              borderRadius: radius.md,
              border: "none",
              background: subTab === "teams" ? C.purple : "transparent",
              color: subTab === "teams" ? "#fff" : C.muted,
              fontSize: FONT_SIZES.tiny,
              fontWeight: 700,
              fontFamily: F.sans,
              cursor: "pointer",
            }}
          >
            <FiUsers size={13} />
            {t("leaderboard.saSubtabTeams") || "Team vs. Team Scoring"}
          </button>
          <button
            type="button"
            onClick={() => setSubTab("people")}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              padding: "7px 14px",
              borderRadius: radius.md,
              border: "none",
              background: subTab === "people" ? C.purple : "transparent",
              color: subTab === "people" ? "#fff" : C.muted,
              fontSize: FONT_SIZES.tiny,
              fontWeight: 700,
              fontFamily: F.sans,
              cursor: "pointer",
            }}
          >
            <FiUser size={13} />
            {t("leaderboard.saSubtabPeople") ||
              "Individual Scoring & Recognition"}
          </button>
        </div>
      </div>

      {/* ════════════════════════════════════════════════════ */}
      {/* SUBTAB 1: TEAM VS TEAM SCORING                       */}
      {/* ════════════════════════════════════════════════════ */}
      {subTab === "teams" && (
        <>
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: SPACING.sm,
              marginBottom: SPACING.md,
            }}
          >
            <div
              style={{
                display: "inline-flex",
                gap: 6,
                padding: 4,
                background: C.cardBg,
                border: `1px solid ${C.border}`,
                borderRadius: radius.lg,
              }}
            >
              <button
                type="button"
                onClick={() => handleModeSwitch("criteria")}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "6px 12px",
                  borderRadius: radius.md,
                  border: "none",
                  background: scoringMode === "criteria" ? C.primary : "transparent",
                  color: scoringMode === "criteria" ? "#fff" : C.muted,
                  fontSize: FONT_SIZES.tiny,
                  fontWeight: 700,
                  fontFamily: F.sans,
                  cursor: "pointer",
                }}
              >
                <FiSliders size={12} />
                {t("leaderboard.saModeCriteria") ||
                  "Criteria Breakdown (100 pts)"}
              </button>
              <button
                type="button"
                onClick={() => handleModeSwitch("direct")}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "6px 12px",
                  borderRadius: radius.md,
                  border: "none",
                  background: scoringMode === "direct" ? C.primary : "transparent",
                  color: scoringMode === "direct" ? "#fff" : C.muted,
                  fontSize: FONT_SIZES.tiny,
                  fontWeight: 700,
                  fontFamily: F.sans,
                  cursor: "pointer",
                }}
              >
                <FiAward size={12} />
                {t("leaderboard.saModeDirect") || "Direct Score (0–100)"}
              </button>
            </div>

            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button
                type="button"
                disabled={savingTeams || teamsLoading}
                onClick={() => handleSaveTeams("draft")}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "8px 14px",
                  borderRadius: radius.md,
                  border: `1px solid ${C.border}`,
                  background: "#fff",
                  color: C.dark,
                  fontSize: FONT_SIZES.tiny,
                  fontWeight: 700,
                  fontFamily: F.sans,
                  cursor: savingTeams ? "not-allowed" : "pointer",
                  opacity: savingTeams ? 0.6 : 1,
                }}
              >
                <FiSave size={13} />
                {t("leaderboard.saSaveDraft") || "Save Draft"}
              </button>
              <button
                type="button"
                disabled={savingTeams || teamsLoading}
                onClick={() => handleSaveTeams("published")}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "8px 18px",
                  borderRadius: radius.md,
                  border: "none",
                  background: `linear-gradient(135deg, ${C.purple}, ${C.primary})`,
                  color: "#fff",
                  fontSize: FONT_SIZES.tiny,
                  fontWeight: 700,
                  fontFamily: F.sans,
                  cursor: savingTeams ? "not-allowed" : "pointer",
                  opacity: savingTeams ? 0.6 : 1,
                  boxShadow: `0 4px 12px ${C.purple}44`,
                }}
              >
                {savingTeams ? (
                  <FiLoader
                    size={13}
                    style={{ animation: "spin 1s linear infinite" }}
                  />
                ) : (
                  <FiSend size={13} />
                )}
                {savingTeams
                  ? t("leaderboard.saSaving") || "Saving…"
                  : t("leaderboard.saPublish") || "Save & Publish Rankings"}
              </button>
            </div>
          </div>

          {projectedTeamRanks.ordered.length > 0 && (
            <div
              style={{
                padding: "10px 14px",
                borderRadius: radius.lg,
                background: "#fff",
                border: `1px solid ${C.gold}88`,
                marginBottom: SPACING.md,
                display: "flex",
                alignItems: "center",
                gap: 8,
                flexWrap: "wrap",
              }}
            >
              <span
                style={{
                  fontSize: FONT_SIZES.tiny,
                  fontWeight: 800,
                  color: C.dark,
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 5,
                }}
              >
                <FiAward size={13} color={C.gold} />
                {t("leaderboard.saProjectedRank") || "Projected Rank"}:
              </span>
              {projectedTeamRanks.ordered.map((item, idx) => (
                <span
                  key={item.teamId}
                  style={{
                    padding: "3px 10px",
                    borderRadius: radius.pill,
                    background: idx === 0 ? `${C.gold}28` : C.bg,
                    border: `1px solid ${idx === 0 ? C.gold : C.border}`,
                    fontSize: FONT_SIZES.tiny,
                    fontWeight: 700,
                    color: C.dark,
                  }}
                >
                  #{idx + 1} {item.teamName} ({item.score})
                </span>
              ))}
            </div>
          )}

          {teamsLoading && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 10,
                padding: "48px 20px",
                color: C.muted,
              }}
            >
              <FiLoader
                size={20}
                style={{ animation: "spin 1s linear infinite" }}
              />
              {t("leaderboard.loading") || "Loading…"}
              <style>{`@keyframes spin{0%{transform:rotate(0)}100%{transform:rotate(360deg)}}`}</style>
            </div>
          )}

          {!teamsLoading && teamsError && (
            <div
              style={{
                padding: 16,
                background: "#fef2f2",
                border: `1px solid ${C.red}44`,
                borderRadius: radius.lg,
                color: C.red,
                fontSize: FONT_SIZES.small,
                display: "flex",
                alignItems: "center",
                gap: 8,
              }}
            >
              <FiAlertCircle size={16} />
              <span>{teamsError}</span>
            </div>
          )}

          {!teamsLoading && !teamsError && (
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              {teamRows.map((row) => {
                const draft = teamDrafts[row.teamId] || {
                  scoringMode,
                  criteriaScores: emptyCriteriaObj(),
                  totalScore: "",
                  remarks: "",
                  status: "unscored",
                };
                const liveTotal =
                  scoringMode === "criteria"
                    ? sumCriteria(criteriaList, draft.criteriaScores)
                    : draft.totalScore;
                const proj = projectedTeamRanks.rankMap.get(row.teamId);
                const ref = row.reference || {};

                return (
                  <div
                    key={row.teamId}
                    style={{
                      background: "#fff",
                      border: `1px solid ${proj?.rank === 1 ? C.gold : C.border}`,
                      borderRadius: radius.xl,
                      padding: SPACING.md,
                      boxShadow: "0 2px 10px rgba(13,26,94,0.04)",
                    }}
                  >
                    {/* Card Header */}
                    <div
                      style={{
                        display: "flex",
                        flexWrap: "wrap",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 10,
                        paddingBottom: 10,
                        borderBottom: `1px solid ${C.border}`,
                      }}
                    >
                      <div>
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 8,
                            flexWrap: "wrap",
                          }}
                        >
                          <span
                            style={{
                              fontSize: FONT_SIZES.body,
                              fontWeight: 800,
                              fontFamily: F.serif,
                              color: C.dark,
                            }}
                          >
                            {row.teamName}
                          </span>
                          <StatusPill status={row.evaluation?.status} t={t} />
                          {proj && (
                            <span
                              style={{
                                padding: "2px 9px",
                                borderRadius: radius.pill,
                                background: `${C.primary}14`,
                                color: C.primary,
                                fontSize: 10,
                                fontWeight: 800,
                                fontFamily: F.mono,
                              }}
                            >
                              #{proj.rank}
                            </span>
                          )}
                        </div>
                        <div
                          style={{
                            fontSize: FONT_SIZES.tiny,
                            color: C.muted,
                            marginTop: 2,
                          }}
                        >
                          {row.department && `${row.department} · `}
                          {row.leaderName
                            ? `${t("leaderboard.leaderLabel") || "Leader"}: ${row.leaderName} · `
                            : ""}
                          {row.memberCount}{" "}
                          {t("leaderboard.members") || "members"}
                        </div>
                      </div>

                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 10,
                        }}
                      >
                        <div style={{ textAlign: "right" }}>
                          <div
                            style={{
                              fontFamily: F.mono,
                              fontSize: 22,
                              fontWeight: 900,
                              color: liveTotal !== "" ? C.purple : C.muted,
                              lineHeight: 1,
                            }}
                          >
                            {liveTotal !== "" ? liveTotal : "—"}
                            <span
                              style={{
                                fontSize: 11,
                                color: C.muted,
                                fontWeight: 600,
                              }}
                            >
                              {" "}
                              / 100
                            </span>
                          </div>
                        </div>
                        {row.evaluation && (
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmClear({
                                open: true,
                                kind: "team",
                                id: row.teamId,
                                name: row.teamName,
                                loading: false,
                              })
                            }
                            title={t("leaderboard.saClearEval") || "Clear"}
                            style={{
                              padding: "6px 10px",
                              borderRadius: radius.md,
                              border: `1px solid ${C.red}44`,
                              background: "#fef2f2",
                              color: C.red,
                              fontSize: 11,
                              fontWeight: 700,
                              cursor: "pointer",
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 4,
                            }}
                          >
                            <FiTrash2 size={12} />
                            {t("leaderboard.saClearEval") || "Clear"}
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Read-Only Reference Strip */}
                    <div
                      style={{
                        marginTop: 10,
                        marginBottom: 12,
                        padding: "8px 12px",
                        borderRadius: radius.md,
                        background: C.cardBg,
                        border: `1px solid ${C.border}`,
                      }}
                    >
                      <div
                        style={{
                          fontSize: 10,
                          fontWeight: 700,
                          color: C.muted,
                          textTransform: "uppercase",
                          letterSpacing: 0.4,
                          marginBottom: 6,
                          display: "flex",
                          alignItems: "center",
                          gap: 5,
                        }}
                      >
                        <FiInfo size={11} />
                        {t("leaderboard.saReferenceTitle") ||
                          "Read-Only Activity & Internal Reference"}
                      </div>
                      <div
                        style={{
                          display: "flex",
                          flexWrap: "wrap",
                          gap: 8,
                          fontSize: FONT_SIZES.tiny,
                        }}
                      >
                        <span
                          style={{
                            padding: "3px 8px",
                            borderRadius: radius.sm,
                            background: "#fff",
                            border: `1px solid ${C.border}`,
                            color: C.dark,
                          }}
                        >
                          <FiFileText
                            size={10}
                            style={{ marginRight: 4, color: C.primary }}
                          />
                          {t("leaderboard.saDailyReports") || "Daily Reports"}:{" "}
                          <strong>{ref.dailyReportsCount ?? 0}</strong> (
                          {ref.servicesLoggedTotal ?? 0}{" "}
                          {t("leaderboard.saServicesLogged") || "services"})
                        </span>

                        <span
                          style={{
                            padding: "3px 8px",
                            borderRadius: radius.sm,
                            background: "#fff",
                            border: `1px solid ${C.border}`,
                            color: C.dark,
                          }}
                        >
                          <FiMessageSquare
                            size={10}
                            style={{ marginRight: 4, color: C.primary }}
                          />
                          {t("leaderboard.saForumScore") || "Forum Score"}:{" "}
                          <strong>{ref.forumCompositeScore ?? 0}%</strong> (
                          {ref.forumMeetingsHeld ?? 0} mtgs ·{" "}
                          {ref.forumAttendanceRate ?? 0}% att)
                        </span>

                        <span
                          title={
                            t("leaderboard.saLeaderRefNote") ||
                            "Reference only — not used in ranking"
                          }
                          style={{
                            padding: "3px 8px",
                            borderRadius: radius.sm,
                            background: "#FFFBEB",
                            border: "1px solid #FCD34D",
                            color: "#92400E",
                          }}
                        >
                          {t("leaderboard.saLeaderRefAvg") || "Leader Ref Avg"}:{" "}
                          <strong>
                            {ref.internalAvgScore !== null &&
                            ref.internalAvgScore !== undefined
                              ? ref.internalAvgScore
                              : "—"}
                          </strong>{" "}
                          ({ref.passedToSuperAdminCount ?? 0}/
                          {ref.internalEvalCount ?? 0}{" "}
                          {t("leaderboard.saPassedEvals") ||
                            "passed to Super Admin"}
                          )
                        </span>
                      </div>
                    </div>

                    {/* Scoring Inputs */}
                    {scoringMode === "criteria" ? (
                      <div
                        style={{
                          display: "grid",
                          gridTemplateColumns:
                            "repeat(auto-fit, minmax(min(100%, 175px), 1fr))",
                          gap: 10,
                          marginBottom: 10,
                        }}
                      >
                        {criteriaList.map((c) => (
                          <div
                            key={c.key}
                            style={{
                              padding: "8px 10px",
                              borderRadius: radius.md,
                              background: C.bg,
                              border: `1px solid ${C.border}`,
                            }}
                          >
                            <label
                              style={{
                                display: "block",
                                fontSize: 10,
                                fontWeight: 700,
                                color: C.dark,
                                marginBottom: 4,
                              }}
                            >
                              {t(`leaderboard.saCriteria.${c.key}`) || c.label}
                              <span
                                style={{
                                  color: C.muted,
                                  fontWeight: 600,
                                  marginLeft: 4,
                                }}
                              >
                                (/{c.maxPoints})
                              </span>
                            </label>
                            <input
                              type="number"
                              min={0}
                              max={c.maxPoints}
                              step="0.5"
                              value={draft.criteriaScores?.[c.key] ?? ""}
                              onChange={(e) =>
                                updateTeamCriterion(
                                  row.teamId,
                                  c.key,
                                  c.maxPoints,
                                  e.target.value,
                                )
                              }
                              placeholder={`0 – ${c.maxPoints}`}
                              style={{
                                width: "100%",
                                padding: "6px 8px",
                                borderRadius: radius.sm,
                                border: `1px solid ${C.border}`,
                                background: "#fff",
                                fontFamily: F.mono,
                                fontSize: 13,
                                fontWeight: 700,
                                color: C.dark,
                              }}
                            />
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 12,
                          flexWrap: "wrap",
                          marginBottom: 10,
                          padding: "10px 12px",
                          borderRadius: radius.md,
                          background: C.bg,
                          border: `1px solid ${C.border}`,
                        }}
                      >
                        <label
                          style={{
                            fontSize: FONT_SIZES.tiny,
                            fontWeight: 700,
                            color: C.dark,
                          }}
                        >
                          {t("leaderboard.officialScore") || "Official Score"} (0–100):
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          step="0.5"
                          value={draft.totalScore ?? ""}
                          onChange={(e) =>
                            updateTeamDirectScore(row.teamId, e.target.value)
                          }
                          placeholder="0 – 100"
                          style={{
                            width: 110,
                            padding: "6px 10px",
                            borderRadius: radius.sm,
                            border: `1px solid ${C.border}`,
                            background: "#fff",
                            fontFamily: F.mono,
                            fontSize: 14,
                            fontWeight: 800,
                            color: C.dark,
                          }}
                        />
                        <input
                          type="range"
                          min={0}
                          max={100}
                          step={1}
                          value={
                            draft.totalScore !== ""
                              ? Number(draft.totalScore)
                              : 0
                          }
                          onChange={(e) =>
                            updateTeamDirectScore(row.teamId, e.target.value)
                          }
                          style={{ flex: "1 1 180px", accentColor: C.purple }}
                        />
                      </div>
                    )}

                    {/* Remarks */}
                    <input
                      type="text"
                      maxLength={1000}
                      value={draft.remarks || ""}
                      onChange={(e) =>
                        updateTeamRemarks(row.teamId, e.target.value)
                      }
                      placeholder={
                        t("leaderboard.saRemarksPlaceholder") ||
                        "Add official evaluation notes or justification…"
                      }
                      style={{
                        width: "100%",
                        padding: "8px 10px",
                        borderRadius: radius.md,
                        border: `1px solid ${C.border}`,
                        background: "#fff",
                        fontSize: FONT_SIZES.tiny,
                        fontFamily: F.sans,
                        color: C.dark,
                      }}
                    />
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* ════════════════════════════════════════════════════ */}
      {/* SUBTAB 2: INDIVIDUAL SCORING & RECOGNITION           */}
      {/* ════════════════════════════════════════════════════ */}
      {subTab === "people" && (
        <>
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: SPACING.sm,
              marginBottom: SPACING.md,
            }}
          >
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: 8,
                alignItems: "center",
                flex: "1 1 320px",
              }}
            >
              <div
                style={{
                  position: "relative",
                  minWidth: 200,
                  flex: "1 1 220px",
                }}
              >
                <FiSearch
                  size={14}
                  style={{
                    position: "absolute",
                    left: 10,
                    top: "50%",
                    transform: "translateY(-50%)",
                    color: C.muted,
                  }}
                />
                <input
                  type="text"
                  value={peopleSearch}
                  onChange={(e) => setPeopleSearch(e.target.value)}
                  placeholder={
                    t("leaderboard.saSearchStaff") ||
                    "Search staff by name, position, or team…"
                  }
                  style={{
                    width: "100%",
                    padding: "7px 12px 7px 32px",
                    border: `1px solid ${C.border}`,
                    borderRadius: radius.md,
                    fontSize: FONT_SIZES.tiny,
                    fontFamily: F.sans,
                    background: "#fff",
                  }}
                />
              </div>

              <select
                value={peopleTeamFilter}
                onChange={(e) => setPeopleTeamFilter(e.target.value)}
                style={{
                  padding: "7px 10px",
                  border: `1px solid ${C.border}`,
                  borderRadius: radius.md,
                  fontSize: FONT_SIZES.tiny,
                  fontFamily: F.sans,
                  background: "#fff",
                  color: C.dark,
                }}
              >
                <option value="all">
                  {t("leaderboard.saAllTeams") || "All Teams"}
                </option>
                {uniqueTeams.map((teamName) => (
                  <option key={teamName} value={teamName}>
                    {teamName}
                  </option>
                ))}
              </select>

              <div
                style={{
                  display: "inline-flex",
                  gap: 4,
                  padding: 3,
                  background: C.cardBg,
                  border: `1px solid ${C.border}`,
                  borderRadius: radius.md,
                }}
              >
                {[
                  {
                    key: "all",
                    label: t("leaderboard.saFilterAll") || "All Staff",
                  },
                  {
                    key: "scored",
                    label: t("leaderboard.saFilterScored") || "Scored Only",
                  },
                  {
                    key: "internal",
                    label:
                      t("leaderboard.saFilterTopInternal") ||
                      "With Internal Evals",
                  },
                ].map((f) => (
                  <button
                    key={f.key}
                    type="button"
                    onClick={() => setPeopleViewFilter(f.key)}
                    style={{
                      padding: "4px 9px",
                      borderRadius: radius.sm,
                      border: "none",
                      background:
                        peopleViewFilter === f.key ? C.primary : "transparent",
                      color: peopleViewFilter === f.key ? "#fff" : C.muted,
                      fontSize: 10,
                      fontWeight: 700,
                      cursor: "pointer",
                      fontFamily: F.sans,
                    }}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button
                type="button"
                disabled={savingPeople || peopleLoading}
                onClick={() => handleSavePeople("draft")}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "8px 14px",
                  borderRadius: radius.md,
                  border: `1px solid ${C.border}`,
                  background: "#fff",
                  color: C.dark,
                  fontSize: FONT_SIZES.tiny,
                  fontWeight: 700,
                  fontFamily: F.sans,
                  cursor: savingPeople ? "not-allowed" : "pointer",
                  opacity: savingPeople ? 0.6 : 1,
                }}
              >
                <FiSave size={13} />
                {t("leaderboard.saSaveDraft") || "Save Draft"}
              </button>
              <button
                type="button"
                disabled={savingPeople || peopleLoading}
                onClick={() => handleSavePeople("published")}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "8px 18px",
                  borderRadius: radius.md,
                  border: "none",
                  background: `linear-gradient(135deg, ${C.purple}, ${C.primary})`,
                  color: "#fff",
                  fontSize: FONT_SIZES.tiny,
                  fontWeight: 700,
                  fontFamily: F.sans,
                  cursor: savingPeople ? "not-allowed" : "pointer",
                  opacity: savingPeople ? 0.6 : 1,
                  boxShadow: `0 4px 12px ${C.purple}44`,
                }}
              >
                {savingPeople ? (
                  <FiLoader
                    size={13}
                    style={{ animation: "spin 1s linear infinite" }}
                  />
                ) : (
                  <FiCheckCircle size={13} />
                )}
                {savingPeople
                  ? t("leaderboard.saSaving") || "Saving…"
                  : t("leaderboard.saPublish") || "Save & Publish Rankings"}
              </button>
            </div>
          </div>

          {peopleLoading && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 10,
                padding: "48px 20px",
                color: C.muted,
              }}
            >
              <FiLoader
                size={20}
                style={{ animation: "spin 1s linear infinite" }}
              />
              {t("leaderboard.loading") || "Loading…"}
              <style>{`@keyframes spin{0%{transform:rotate(0)}100%{transform:rotate(360deg)}}`}</style>
            </div>
          )}

          {!peopleLoading && peopleError && (
            <div
              style={{
                padding: 16,
                background: "#fef2f2",
                border: `1px solid ${C.red}44`,
                borderRadius: radius.lg,
                color: C.red,
                fontSize: FONT_SIZES.small,
                display: "flex",
                alignItems: "center",
                gap: 8,
              }}
            >
              <FiAlertCircle size={16} />
              <span>{peopleError}</span>
            </div>
          )}

          {!peopleLoading && !peopleError && filteredPeople.length === 0 && (
            <div
              style={{
                padding: "48px 20px",
                textAlign: "center",
                color: C.muted,
                background: "#fff",
                border: `1px dashed ${C.border}`,
                borderRadius: radius.lg,
                fontSize: FONT_SIZES.small,
              }}
            >
              {t("leaderboard.saNoStaffMatch") ||
                "No staff members match your filters."}
            </div>
          )}

          {!peopleLoading && !peopleError && filteredPeople.length > 0 && (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {filteredPeople.map((p) => {
                const draft = peopleDrafts[p.userId] || {
                  score: "",
                  badge: "",
                  remarks: "",
                  status: "unscored",
                };
                const ref = p.reference || {};

                return (
                  <div
                    key={p.userId}
                    style={{
                      background: "#fff",
                      border: `1px solid ${draft.score !== "" ? C.purple + "66" : C.border}`,
                      borderRadius: radius.lg,
                      padding: SPACING.md,
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        flexWrap: "wrap",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 10,
                        marginBottom: 8,
                      }}
                    >
                      <div>
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 8,
                            flexWrap: "wrap",
                          }}
                        >
                          <span
                            style={{
                              fontSize: FONT_SIZES.body,
                              fontWeight: 700,
                              color: C.dark,
                            }}
                          >
                            {p.name}
                          </span>
                          <span
                            style={{
                              padding: "2px 8px",
                              borderRadius: radius.pill,
                              background: C.bg,
                              color: C.primary,
                              fontSize: 10,
                              fontWeight: 700,
                            }}
                          >
                            {p.teamName}
                          </span>
                          <span
                            style={{
                              fontSize: 10,
                              color: C.muted,
                              textTransform: "capitalize",
                            }}
                          >
                            {p.role}
                            {p.position ? ` · ${p.position}` : ""}
                          </span>
                          <StatusPill status={p.evaluation?.status} t={t} />
                        </div>

                        <div
                          style={{
                            display: "flex",
                            flexWrap: "wrap",
                            gap: 8,
                            marginTop: 6,
                            fontSize: 11,
                            color: C.muted,
                          }}
                        >
                          <span>
                            {t("leaderboard.saDailyReports") || "Daily Reports"}
                            : <strong>{ref.dailyReportsCount ?? 0}</strong> (
                            {ref.servicesLoggedTotal ?? 0}{" "}
                            {t("leaderboard.saServicesLogged") || "services"})
                          </span>
                          <span>·</span>
                          <span>
                            {t("leaderboard.forumAttended") || "Forum Attended"}:{" "}
                            <strong>{ref.meetingsAttended ?? 0}</strong> (
                            {ref.meetingsLed ?? 0}{" "}
                            {t("leaderboard.forumLed") || "led"})
                          </span>
                          <span>·</span>
                          <span style={{ color: "#92400E" }}>
                            {t("leaderboard.saLeaderRefAvg") ||
                              "Leader Ref Avg"}
                            :{" "}
                            <strong>
                              {ref.internalAvgScore !== null &&
                              ref.internalAvgScore !== undefined
                                ? ref.internalAvgScore
                                : "—"}
                            </strong>{" "}
                            ({ref.internalEvalCount ?? 0})
                          </span>
                        </div>
                      </div>

                      {p.evaluation && (
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmClear({
                              open: true,
                              kind: "person",
                              id: p.userId,
                              name: p.name,
                              loading: false,
                            })
                          }
                          style={{
                            padding: "5px 10px",
                            borderRadius: radius.md,
                            border: `1px solid ${C.red}44`,
                            background: "#fef2f2",
                            color: C.red,
                            fontSize: 11,
                            fontWeight: 700,
                            cursor: "pointer",
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 4,
                          }}
                        >
                          <FiTrash2 size={12} />
                          {t("leaderboard.saClearEval") || "Clear"}
                        </button>
                      )}
                    </div>

                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns:
                          "repeat(auto-fit, minmax(min(100%, 190px), 1fr))",
                        gap: 10,
                        alignItems: "start",
                      }}
                    >
                      <div>
                        <label
                          style={{
                            display: "block",
                            fontSize: 10,
                            fontWeight: 700,
                            color: C.muted,
                            marginBottom: 4,
                          }}
                        >
                          {t("leaderboard.officialScore") || "Official Score"} (0–100)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          step="0.5"
                          value={draft.score}
                          onChange={(e) =>
                            updatePersonField(p.userId, "score", e.target.value)
                          }
                          placeholder="0 – 100"
                          style={{
                            width: "100%",
                            padding: "7px 10px",
                            borderRadius: radius.md,
                            border: `1px solid ${C.border}`,
                            fontFamily: F.mono,
                            fontSize: 13,
                            fontWeight: 700,
                          }}
                        />
                      </div>

                      <div>
                        <label
                          style={{
                            display: "block",
                            fontSize: 10,
                            fontWeight: 700,
                            color: C.muted,
                            marginBottom: 4,
                          }}
                        >
                          {t("leaderboard.saBadgeLabel") || "Recognition Badge"}
                        </label>
                        <input
                          type="text"
                          maxLength={60}
                          value={draft.badge}
                          onChange={(e) =>
                            updatePersonField(p.userId, "badge", e.target.value)
                          }
                          placeholder={
                            t("leaderboard.saBadgePlaceholder") ||
                            "e.g. Top Performer…"
                          }
                          style={{
                            width: "100%",
                            padding: "7px 10px",
                            borderRadius: radius.md,
                            border: `1px solid ${C.border}`,
                            fontSize: FONT_SIZES.tiny,
                            fontFamily: F.sans,
                          }}
                        />
                        <div
                          style={{
                            display: "flex",
                            flexWrap: "wrap",
                            gap: 4,
                            marginTop: 4,
                          }}
                        >
                          {BADGE_PRESETS.slice(0, 3).map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              onClick={() =>
                                updatePersonField(p.userId, "badge", preset)
                              }
                              style={{
                                padding: "2px 6px",
                                borderRadius: radius.pill,
                                border: `1px solid ${C.border}`,
                                background:
                                  draft.badge === preset
                                    ? `${C.gold}30`
                                    : C.cardBg,
                                color: C.dark,
                                fontSize: 9,
                                fontWeight: 600,
                                cursor: "pointer",
                              }}
                            >
                              {preset}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div>
                        <label
                          style={{
                            display: "block",
                            fontSize: 10,
                            fontWeight: 700,
                            color: C.muted,
                            marginBottom: 4,
                          }}
                        >
                          {t("leaderboard.remarksLabel") ||
                            "Super Admin Remarks"}
                        </label>
                        <input
                          type="text"
                          maxLength={1000}
                          value={draft.remarks}
                          onChange={(e) =>
                            updatePersonField(
                              p.userId,
                              "remarks",
                              e.target.value,
                            )
                          }
                          placeholder={
                            t("leaderboard.saRemarksPlaceholder") ||
                            "Add official evaluation notes or justification…"
                          }
                          style={{
                            width: "100%",
                            padding: "7px 10px",
                            borderRadius: radius.md,
                            border: `1px solid ${C.border}`,
                            fontSize: FONT_SIZES.tiny,
                            fontFamily: F.sans,
                          }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      <ConfirmModal
        isOpen={confirmClear.open}
        onClose={() =>
          setConfirmClear({
            open: false,
            kind: null,
            id: null,
            name: "",
            loading: false,
          })
        }
        onConfirm={executeClear}
        title={t("leaderboard.saClearConfirmTitle") || "Clear Evaluation"}
        message={
          confirmClear.kind === "team"
            ? `${t("leaderboard.saClearTeamConfirm") || "Remove Super Admin evaluation for this team in the selected period?"} (${confirmClear.name})`
            : `${t("leaderboard.saClearPersonConfirm") || "Remove Super Admin evaluation for this individual in the selected period?"} (${confirmClear.name})`
        }
        confirmText={t("leaderboard.saClearEval") || "Clear"}
        cancelText={t("leaderboard.cancel") || "Cancel"}
        loading={confirmClear.loading}
      />
    </div>
  );
};

export default SuperAdminEvaluationPanel;
