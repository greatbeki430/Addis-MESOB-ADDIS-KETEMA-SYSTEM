// frontend/src/components/leaderboard/PersonLeaderboard.jsx
import { useEffect, useState, useCallback, useMemo } from "react";
import {
  FiUser,
  FiAlertCircle,
  FiLoader,
  FiShield,
  FiUsers,
  FiSearch,
  FiStar,
} from "react-icons/fi";
import { useLanguage } from "../../hooks/useLanguage";
import { useAuth } from "../../hooks/useAuth";
import { leaderboardAPI } from "../../services/api";
import { C, F, SPACING, FONT_SIZES, radius } from "../../styles/theme";
import LeaderboardRow from "./LeaderboardRow";

const PersonLeaderboard = ({
  period,
  refreshKey,
  onOpenSuperAdminPeopleScoring,
}) => {
  const { t } = useLanguage();
  const { user } = useAuth();
  const isSuperAdmin = user?.role === "superadmin";

  const [mode, setMode] = useState("superadmin"); // "superadmin" | "intra-team"
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [people, setPeople] = useState([]);
  const [teamGroups, setTeamGroups] = useState([]);
  const [periodFrom, setPeriodFrom] = useState("");
  const [periodTo, setPeriodTo] = useState("");
  const [search, setSearch] = useState("");

  const periodFromParam = period?.from;
  const periodToParam = period?.to;

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = { mode };
      if (periodFromParam) params.from = periodFromParam;
      if (periodToParam) params.to = periodToParam;
      const res = await leaderboardAPI.getPersonLeaderboard(params);
      setPeriodFrom(res.data.period?.from || "");
      setPeriodTo(res.data.period?.to || "");
      if (mode === "intra-team") {
        setTeamGroups(res.data.teamGroups || []);
        setPeople([]);
      } else {
        setPeople(res.data.people || []);
        setTeamGroups([]);
      }
    } catch (e) {
      setError(
        e?.response?.data?.message ||
          t("leaderboard.loadError") ||
          "Failed to load rankings.",
      );
    } finally {
      setLoading(false);
    }
  }, [mode, periodFromParam, periodToParam, t]);

  useEffect(() => {
    const timeoutId = setTimeout(load, 0);
    return () => clearTimeout(timeoutId);
  }, [load, refreshKey]);

  const filteredPeople = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return people;
    return people.filter(
      (p) =>
        (p.name || "").toLowerCase().includes(q) ||
        (p.teamName || "").toLowerCase().includes(q) ||
        (p.badge || "").toLowerCase().includes(q),
    );
  }, [people, search]);

  const filteredGroups = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return teamGroups;
    return teamGroups
      .map((g) => {
        if ((g.teamName || "").toLowerCase().includes(q)) return g;
        const matchingMembers = (g.members || []).filter((m) =>
          (m.name || "").toLowerCase().includes(q),
        );
        if (matchingMembers.length === 0) return null;
        return { ...g, members: matchingMembers };
      })
      .filter(Boolean);
  }, [teamGroups, search]);

  return (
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
            flexWrap: "wrap",
          }}
        >
          <button
            type="button"
            onClick={() => setMode("superadmin")}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              padding: "7px 14px",
              borderRadius: radius.md,
              border: "none",
              background: mode === "superadmin" ? C.primary : "transparent",
              color: mode === "superadmin" ? "#fff" : C.muted,
              fontSize: FONT_SIZES.tiny,
              fontWeight: 700,
              fontFamily: F.sans,
              cursor: "pointer",
              transition: "all 0.15s ease",
            }}
          >
            <FiShield size={13} />
            {t("leaderboard.peopleModeSuperAdmin") || "Official Org-Wide"}
          </button>
          <button
            type="button"
            onClick={() => setMode("intra-team")}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              padding: "7px 14px",
              borderRadius: radius.md,
              border: "none",
              background: mode === "intra-team" ? C.primary : "transparent",
              color: mode === "intra-team" ? "#fff" : C.muted,
              fontSize: FONT_SIZES.tiny,
              fontWeight: 700,
              fontFamily: F.sans,
              cursor: "pointer",
              transition: "all 0.15s ease",
            }}
          >
            <FiUsers size={13} />
            {t("leaderboard.peopleModeIntraTeam") || "Within-Team Rankings"}
          </button>
        </div>

        <div style={{ position: "relative", minWidth: 220, flex: "0 1 280px" }}>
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
            value={search}
            onChange={(e) => setSearch(e.target.value)}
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
      </div>

      <div
        style={{
          padding: "10px 14px",
          borderRadius: radius.md,
          background: mode === "superadmin" ? `${C.purple}08` : C.bg,
          border: `1px solid ${mode === "superadmin" ? `${C.purple}24` : C.border}`,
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
          {mode === "superadmin"
            ? t("leaderboard.peopleSuperAdminNote") ||
              "Official cross-team individual scores and recognition awarded directly by the Super Admin."
            : t("leaderboard.peopleIntraTeamNote") ||
              "To eliminate cross-team grading bias between team leaders, internal member evaluations are ranked strictly within each team."}
        </span>
        {mode === "superadmin" &&
          isSuperAdmin &&
          onOpenSuperAdminPeopleScoring &&
          people.length > 0 && (
            <button
              type="button"
              onClick={onOpenSuperAdminPeopleScoring}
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
              {t("leaderboard.evaluatePeopleNowCta") || "Score Individuals Now"}
            </button>
          )}
      </div>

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
          <div>{error}</div>
        </div>
      )}

      {!loading && !error && mode === "superadmin" && (
        <>
          {filteredPeople.length === 0 ? (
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
              <FiUser
                size={40}
                style={{
                  opacity: 0.3,
                  display: "block",
                  margin: "0 auto 12px",
                }}
              />
              <p
                style={{
                  fontSize: FONT_SIZES.body,
                  fontWeight: 700,
                  color: C.dark,
                  margin: 0,
                }}
              >
                {t("leaderboard.emptyPeople") ||
                  "No official individual scores have been published by the Super Admin for this period yet."}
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
                {t("leaderboard.emptyPeopleHint") ||
                  "Switch to Within-Team Rankings to see fair intra-team member standings, or check back after Super Admin evaluation."}
              </p>
              <div
                style={{
                  display: "flex",
                  gap: 10,
                  justifyContent: "center",
                  flexWrap: "wrap",
                  marginTop: 14,
                }}
              >
                <button
                  type="button"
                  onClick={() => setMode("intra-team")}
                  style={{
                    padding: "9px 18px",
                    borderRadius: radius.md,
                    border: `1px solid ${C.primary}`,
                    background: C.bg,
                    color: C.primary,
                    fontSize: FONT_SIZES.small,
                    fontWeight: 700,
                    fontFamily: F.sans,
                    cursor: "pointer",
                  }}
                >
                  {t("leaderboard.switchToIntraTeam") ||
                    "View Within-Team Rankings"}
                </button>
                {isSuperAdmin && onOpenSuperAdminPeopleScoring && (
                  <button
                    type="button"
                    onClick={onOpenSuperAdminPeopleScoring}
                    style={{
                      padding: "9px 18px",
                      borderRadius: radius.md,
                      border: "none",
                      background: `linear-gradient(135deg, ${C.purple}, ${C.primary})`,
                      color: "#fff",
                      fontSize: FONT_SIZES.small,
                      fontWeight: 700,
                      fontFamily: F.sans,
                      cursor: "pointer",
                    }}
                  >
                    {t("leaderboard.evaluatePeopleNowCta") ||
                      "Score Individuals Now"}
                  </button>
                )}
              </div>
            </div>
          ) : (
            <>
              {periodFrom && periodTo && (
                <div
                  style={{
                    fontSize: FONT_SIZES.tiny,
                    color: C.muted,
                    fontFamily: F.sans,
                    marginBottom: SPACING.sm,
                  }}
                >
                  {t("leaderboard.periodLabel") || "Period"}:{" "}
                  {new Date(periodFrom).toLocaleDateString()} –{" "}
                  {new Date(periodTo).toLocaleDateString()}
                  <span style={{ marginLeft: 6 }}>
                    · {filteredPeople.length} ranked
                  </span>
                </div>
              )}

              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {filteredPeople.map((p) => (
                  <LeaderboardRow
                    key={`${p.rank}-${p.userId || p.name}`}
                    rank={p.rank}
                    kind="person"
                    name={p.name}
                    teamName={p.teamName}
                    badge={p.badge}
                    remarks={p.remarks}
                    verifiedBySuperAdmin
                    score={p.officialScore ?? p.averageScore}
                    scoreSuffix="/100"
                    scoreLabel={
                      t("leaderboard.superAdminEvalLabel") || "Super Admin"
                    }
                    metaLine={
                      p.position || p.evaluatedByName ? (
                        <>
                          {p.position && <span>{p.position}</span>}
                          {p.position && p.evaluatedByName && <span>·</span>}
                          {p.evaluatedByName && (
                            <span>
                              {t("leaderboard.evaluatedBy") || "Evaluated by"}:{" "}
                              {p.evaluatedByName}
                            </span>
                          )}
                        </>
                      ) : null
                    }
                    isMyTeam={Boolean(p.isMyTeam)}
                  />
                ))}
              </div>
            </>
          )}
        </>
      )}

      {!loading && !error && mode === "intra-team" && (
        <>
          {filteredGroups.length === 0 ? (
            <div
              style={{
                padding: "56px 20px",
                textAlign: "center",
                color: C.muted,
                fontFamily: F.sans,
                background: "#fff",
                border: `1px dashed ${C.border}`,
                borderRadius: radius.lg,
              }}
            >
              <FiUsers
                size={40}
                style={{
                  opacity: 0.3,
                  display: "block",
                  margin: "0 auto 12px",
                }}
              />
              <p
                style={{
                  fontSize: FONT_SIZES.body,
                  fontWeight: 600,
                  margin: 0,
                }}
              >
                {t("leaderboard.emptyIntraTeam") ||
                  "No internal team evaluations recorded in this period."}
              </p>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              {filteredGroups.map((group) => (
                <section
                  key={group.teamId || group.teamName}
                  style={{
                    background: "#fff",
                    border: `1px solid ${group.isMyTeam ? C.primary : C.border}`,
                    borderRadius: radius.xl,
                    overflow: "hidden",
                    boxShadow: "0 2px 10px rgba(13,26,94,0.04)",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      flexWrap: "wrap",
                      gap: 8,
                      padding: "12px 16px",
                      background: group.isMyTeam ? `${C.primary}10` : C.cardBg,
                      borderBottom: `1px solid ${C.border}`,
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        flexWrap: "wrap",
                      }}
                    >
                      <FiUsers size={16} color={C.primary} />
                      <span
                        style={{
                          fontSize: FONT_SIZES.body,
                          fontWeight: 800,
                          color: C.dark,
                          fontFamily: F.serif,
                        }}
                      >
                        {group.teamName}
                      </span>
                      {group.isMyTeam && (
                        <span
                          style={{
                            padding: "2px 8px",
                            borderRadius: radius.pill,
                            background: C.primary,
                            color: "#fff",
                            fontSize: 10,
                            fontWeight: 700,
                            textTransform: "uppercase",
                          }}
                        >
                          {t("leaderboard.yourTeam") || "Your Team"}
                        </span>
                      )}
                      {group.department && (
                        <span
                          style={{
                            fontSize: FONT_SIZES.tiny,
                            color: C.muted,
                          }}
                        >
                          · {group.department}
                        </span>
                      )}
                    </div>

                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        flexWrap: "wrap",
                      }}
                    >
                      {group.officialRank !== null && (
                        <span
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 4,
                            padding: "3px 10px",
                            borderRadius: radius.pill,
                            background: `${C.purple}14`,
                            color: C.purple,
                            fontSize: FONT_SIZES.tiny,
                            fontWeight: 700,
                          }}
                        >
                          <FiShield size={11} />#{group.officialRank} ·{" "}
                          {group.officialScore}/100
                        </span>
                      )}
                      <span
                        style={{
                          fontSize: FONT_SIZES.tiny,
                          color: C.muted,
                          fontWeight: 600,
                        }}
                      >
                        {group.members.length}{" "}
                        {t("leaderboard.members") || "members"}
                      </span>
                    </div>
                  </div>

                  <div
                    style={{
                      padding: 12,
                      display: "flex",
                      flexDirection: "column",
                      gap: 8,
                    }}
                  >
                    {group.members.map((m) => (
                      <div
                        key={`${group.teamName}-${m.teamRank}-${m.name}`}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 12,
                          padding: "9px 12px",
                          borderRadius: radius.md,
                          background: C.cardBg,
                          border: `1px solid ${C.border}`,
                        }}
                      >
                        <div
                          style={{
                            width: 28,
                            height: 28,
                            borderRadius: "50%",
                            background:
                              m.teamRank === 1
                                ? C.gold
                                : m.teamRank === 2
                                  ? "#9AA6A0"
                                  : m.teamRank === 3
                                    ? "#B5542E"
                                    : "#fff",
                            color: m.teamRank <= 3 ? "#fff" : C.muted,
                            border: `1px solid ${C.border}`,
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            fontFamily: F.mono,
                            fontWeight: 800,
                            fontSize: 11,
                            flexShrink: 0,
                          }}
                        >
                          {m.teamRank <= 3 ? <FiStar size={12} /> : m.teamRank}
                        </div>

                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div
                            style={{
                              fontSize: FONT_SIZES.body,
                              fontWeight: 700,
                              color: C.dark,
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              whiteSpace: "nowrap",
                            }}
                          >
                            {m.name}
                          </div>
                          <div
                            style={{
                              fontSize: FONT_SIZES.tiny,
                              color: C.muted,
                            }}
                          >
                            {t("leaderboard.intraTeamRankLabel") || "Team Rank"}{" "}
                            #{m.teamRank}
                            {typeof m.evaluationCount === "number" && (
                              <>
                                {" · "}
                                {m.evaluationCount}{" "}
                                {m.evaluationCount === 1
                                  ? t("leaderboard.eval") || "eval"
                                  : t("leaderboard.evals") || "evals"}
                              </>
                            )}
                            {typeof m.bestScore === "number" && (
                              <>
                                {" · "}
                                {t("leaderboard.best") || "Best"}: {m.bestScore}
                              </>
                            )}
                          </div>
                        </div>

                        <div
                          style={{
                            fontFamily: F.mono,
                            fontSize: 18,
                            fontWeight: 800,
                            color: m.teamRank <= 3 ? C.primary : C.dark,
                            flexShrink: 0,
                          }}
                        >
                          {m.averageScore}
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              ))}
            </div>
          )}
        </>
      )}
    </>
  );
};

export default PersonLeaderboard;
