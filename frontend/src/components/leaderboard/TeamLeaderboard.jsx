// frontend/src/components/leaderboard/TeamLeaderboard.jsx
import { useEffect, useState, useCallback } from "react";
import {
  FiAward,
  FiActivity,
  FiAlertCircle,
  FiLoader,
  FiShield,
  FiMessageSquare,
} from "react-icons/fi";
import { useLanguage } from "../../hooks/useLanguage";
import { useAuth } from "../../hooks/useAuth";
import { leaderboardAPI } from "../../services/api";
import { C, F, SPACING, FONT_SIZES, radius } from "../../styles/theme";
import LeaderboardRow from "./LeaderboardRow";
import MemberDrilldown from "./MemberDrilldown";

const TeamLeaderboard = ({
  source,
  onSourceChange,
  period,
  refreshKey,
  canDrillDown,
  onOpenSuperAdminScoring,
}) => {
  const { t } = useLanguage();
  const { user } = useAuth();
  const isAdminTier = user?.role === "admin" || user?.role === "superadmin";
  const isSuperAdmin = user?.role === "superadmin";
  const isLeader = user?.role === "leader";

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [teams, setTeams] = useState([]);
  const [periodFrom, setPeriodFrom] = useState("");
  const [periodTo, setPeriodTo] = useState("");
  const [drillTeam, setDrillTeam] = useState(null);

  const activeSource = source === "forum" ? "forum" : "superadmin";
  const periodFromParam = period?.from;
  const periodToParam = period?.to;

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = { source: activeSource };
      if (periodFromParam) params.from = periodFromParam;
      if (periodToParam) params.to = periodToParam;
      const res = await leaderboardAPI.getTeamLeaderboard(params);
      setTeams(res.data.teams || []);
      setPeriodFrom(res.data.period?.from || "");
      setPeriodTo(res.data.period?.to || "");
    } catch (e) {
      const serverMsg = e?.response?.data?.message || "";
      if (serverMsg.includes("source must be 'evaluation'")) {
        setError(
          "The backend API is still running an older version that does not yet support Super Admin team rankings. Please wait for the backend deployment to finish and click Retry.",
        );
      } else {
        setError(
          serverMsg ||
            t("leaderboard.loadError") ||
            "Failed to load leaderboard.",
        );
      }
    } finally {
      setLoading(false);
    }
  }, [activeSource, periodFromParam, periodToParam, t]);

  useEffect(() => {
    const task = setTimeout(load, 0);
    return () => clearTimeout(task);
  }, [load, refreshKey]);

  const memberCountLabel = (count) =>
    `${count} ${t("leaderboard.members") || "members"}`;

  const scoreLabelFor = (row) => {
    if (activeSource === "forum") {
      const count = row.meetingsHeld || 0;
      const key = count === 1 ? "meeting" : "meetings";
      return `${count} ${t(`leaderboard.${key}`) || key}`;
    }
    return row.scoringMode === "direct"
      ? t("leaderboard.directModeLabel") || "Direct (0–100)"
      : t("leaderboard.criteriaModeLabel") || "Criteria (100 pts)";
  };

  const metaLineFor = (row) => {
    if (activeSource === "forum") {
      return (
        <>
          <span>
            {t("leaderboard.attendance") || "Attendance"}: {row.attendanceRate}%
          </span>
          <span>·</span>
          <span>
            {t("leaderboard.avgAttendees") || "Avg attendees"}:{" "}
            {row.averageAttendees}
          </span>
        </>
      );
    }
    return (
      <>
        {row.department && (
          <>
            <span>{row.department}</span>
            <span>·</span>
          </>
        )}
        {row.leaderName && (
          <>
            <span>
              {t("leaderboard.leaderLabel") || "Leader"}: {row.leaderName}
            </span>
            <span>·</span>
          </>
        )}
        <span>{memberCountLabel(row.memberCount || 0)}</span>
        {row.evaluatedByName && (
          <>
            <span>·</span>
            <span>
              {t("leaderboard.evaluatedBy") || "Evaluated by"}:{" "}
              {row.evaluatedByName}
            </span>
          </>
        )}
      </>
    );
  };

  const sourceSwitcher = onSourceChange ? (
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
          flexWrap: "wrap",
        }}
      >
        <button
          type="button"
          onClick={() => onSourceChange("superadmin")}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            padding: "7px 14px",
            borderRadius: radius.md,
            border: "none",
            background: activeSource === "superadmin" ? C.primary : "transparent",
            color: activeSource === "superadmin" ? "#fff" : C.muted,
            fontSize: FONT_SIZES.tiny,
            fontWeight: 700,
            fontFamily: F.sans,
            cursor: "pointer",
            transition: "all 0.15s ease",
          }}
        >
          <FiShield size={13} />
          {t("leaderboard.sourceSuperAdmin") || "Official Team Rankings"}
        </button>
        <button
          type="button"
          onClick={() => onSourceChange("forum")}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            padding: "7px 14px",
            borderRadius: radius.md,
            border: "none",
            background: activeSource === "forum" ? C.primary : "transparent",
            color: activeSource === "forum" ? "#fff" : C.muted,
            fontSize: FONT_SIZES.tiny,
            fontWeight: 700,
            fontFamily: F.sans,
            cursor: "pointer",
            transition: "all 0.15s ease",
          }}
        >
          <FiMessageSquare size={13} />
          {t("leaderboard.sourceForum") || "Forum Participation"}
        </button>
      </div>

      <span
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 5,
          fontSize: FONT_SIZES.tiny,
          color: activeSource === "superadmin" ? C.purple : C.muted,
          fontWeight: 600,
          background: activeSource === "superadmin" ? `${C.purple}10` : C.bg,
          padding: "5px 10px",
          borderRadius: radius.pill,
          fontFamily: F.sans,
        }}
      >
        {activeSource === "superadmin" ? (
          <>
            <FiShield size={12} />
            {t("leaderboard.superAdminBadge") || "Evaluated by Super Admin"}
          </>
        ) : (
          t("leaderboard.forumSourceNote") ||
          "Objective Peer Forum participation score"
        )}
      </span>
    </div>
  ) : null;

  return (
    <>
      {sourceSwitcher}

      {activeSource === "superadmin" && (
        <div
          style={{
            padding: "10px 14px",
            borderRadius: radius.md,
            background: `${C.purple}08`,
            border: `1px solid ${C.purple}24`,
            color: C.dark,
            fontSize: FONT_SIZES.tiny,
            fontFamily: F.sans,
            marginBottom: SPACING.md,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 8,
          }}
        >
          <span>
            {t("leaderboard.superAdminNote") ||
              "Teams are evaluated against each other directly by the Super Admin to ensure fair, unbiased comparison."}
          </span>
          {isSuperAdmin && onOpenSuperAdminScoring && teams.length > 0 && (
            <button
              type="button"
              onClick={onOpenSuperAdminScoring}
              style={{
                padding: "5px 12px",
                borderRadius: radius.md,
                border: "none",
                background: C.purple,
                color: "#fff",
                fontSize: FONT_SIZES.tiny,
                fontWeight: 700,
                fontFamily: F.sans,
                cursor: "pointer",
              }}
            >
              {t("leaderboard.tabEvaluate") || "Super Admin Scoring"}
            </button>
          )}
        </div>
      )}

      {loading && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 10,
            padding: "64px 20px",
            color: C.muted,
            fontFamily: F.sans,
          }}
        >
          <FiLoader size={20} style={{ animation: "spin 1s linear infinite" }} />
          {t("leaderboard.loading") || "Loading rankings…"}
          <style>{`@keyframes spin{0%{transform:rotate(0)}100%{transform:rotate(360deg)}}`}</style>
        </div>
      )}

      {!loading && error && (
        <div
          style={{
            display: "flex",
            alignItems: "flex-start",
            gap: 10,
            padding: "16px 20px",
            background: "#fef2f2",
            border: `1px solid ${C.red}44`,
            borderRadius: radius.lg,
            color: C.red,
            fontSize: FONT_SIZES.small,
            fontFamily: F.sans,
          }}
        >
          <FiAlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
          <div>
            {error}
            <button
              onClick={load}
              style={{
                marginLeft: 10,
                background: "none",
                border: "none",
                color: C.red,
                textDecoration: "underline",
                cursor: "pointer",
                fontFamily: F.sans,
                fontSize: FONT_SIZES.small,
              }}
            >
              {t("leaderboard.retry") || "Retry"}
            </button>
          </div>
        </div>
      )}

      {!loading && !error && teams.length === 0 && (
        <div
          style={{
            padding: "52px 20px",
            textAlign: "center",
            color: C.muted,
            fontFamily: F.sans,
            background: "#fff",
            border: `1px dashed ${C.border}`,
            borderRadius: radius.lg,
          }}
        >
          <FiAward
            size={40}
            style={{ opacity: 0.3, display: "block", margin: "0 auto 12px" }}
          />
          <p
            style={{
              fontSize: FONT_SIZES.body,
              fontWeight: 700,
              color: C.dark,
              margin: 0,
            }}
          >
            {activeSource === "forum"
              ? t("leaderboard.emptyForum") ||
                "No forum reports submitted in this period."
              : t("leaderboard.emptyEvaluation") ||
                "Official team rankings for this period have not been published by the Super Admin yet."}
          </p>
          <p
            style={{
              fontSize: FONT_SIZES.small,
              color: C.muted,
              marginTop: 8,
              maxWidth: 520,
              marginLeft: "auto",
              marginRight: "auto",
            }}
          >
            {activeSource === "forum"
              ? t("leaderboard.emptyHint") ||
                "Try switching the period or come back next month."
              : t("leaderboard.emptySuperAdminHint") ||
                "Team rankings are evaluated by the Super Admin rather than auto-calculated from team leader scores to prevent bias."}
          </p>
          {activeSource === "superadmin" &&
            isSuperAdmin &&
            onOpenSuperAdminScoring && (
              <button
                type="button"
                onClick={onOpenSuperAdminScoring}
                style={{
                  marginTop: 14,
                  padding: "10px 20px",
                  borderRadius: radius.md,
                  border: "none",
                  background: `linear-gradient(135deg, ${C.purple}, ${C.primary})`,
                  color: "#fff",
                  fontSize: FONT_SIZES.small,
                  fontWeight: 700,
                  fontFamily: F.sans,
                  cursor: "pointer",
                  boxShadow: `0 4px 14px ${C.purple}44`,
                }}
              >
                {t("leaderboard.evaluateNowCta") || "Evaluate Teams Now"}
              </button>
            )}
        </div>
      )}

      {!loading && !error && teams.length > 0 && (
        <>
          {periodFrom && periodTo && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 6,
                fontSize: FONT_SIZES.tiny,
                color: C.muted,
                fontFamily: F.sans,
                marginBottom: SPACING.sm,
              }}
            >
              <FiActivity size={11} />
              {t("leaderboard.periodLabel") || "Period"}:{" "}
              {new Date(periodFrom).toLocaleDateString()} –{" "}
              {new Date(periodTo).toLocaleDateString()}
              <span style={{ marginLeft: 6 }}>
                · {teams.length}{" "}
                {teams.length === 1
                  ? t("leaderboard.team") || "team"
                  : t("leaderboard.teams") || "teams"}
              </span>
            </div>
          )}

          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {teams.map((row) => {
              const hasIdentifier = Boolean(row.teamId || row.teamName);
              const canOpenThisRow =
                canDrillDown &&
                hasIdentifier &&
                !row.outsideTop &&
                (isAdminTier || (isLeader && row.isMyTeam));

              return (
                <LeaderboardRow
                  key={row.teamId || `rank-${row.rank}-${row.teamName}`}
                  rank={row.rank}
                  kind="team"
                  name={row.teamName}
                  score={
                    activeSource === "forum"
                      ? row.compositeScore
                      : (row.officialScore ?? row.averageScore)
                  }
                  scoreSuffix={activeSource === "superadmin" ? "/100" : ""}
                  scoreLabel={scoreLabelFor(row)}
                  metaLine={metaLineFor(row)}
                  remarks={activeSource === "superadmin" ? row.remarks : ""}
                  verifiedBySuperAdmin={activeSource === "superadmin"}
                  isMyTeam={row.isMyTeam || row.outsideTop}
                  showMemberCount={activeSource === "superadmin"}
                  memberCount={row.memberCount || 0}
                  onClick={
                    canOpenThisRow
                      ? () =>
                          setDrillTeam({
                            id: row.teamId || null,
                            name: row.teamName,
                          })
                      : null
                  }
                />
              );
            })}
          </div>

          {teams.some((r) => r.outsideTop) && (
            <p
              style={{
                fontSize: FONT_SIZES.tiny,
                color: C.muted,
                marginTop: 8,
                fontFamily: F.sans,
                fontStyle: "italic",
              }}
            >
              {t("leaderboard.outsideTopNote") ||
                "Your team is shown at the bottom because it ranked outside the top list."}
            </p>
          )}
        </>
      )}

      {drillTeam && (
        <MemberDrilldown
          teamId={drillTeam.id}
          teamName={drillTeam.name}
          period={period}
          onClose={() => setDrillTeam(null)}
        />
      )}
    </>
  );
};

export default TeamLeaderboard;
