// frontend/src/components/leaderboard/MemberDrilldown.jsx
import { useEffect, useState, useCallback } from "react";
import { createPortal } from "react-dom";
import {
  FiX,
  FiStar,
  FiUsers,
  FiLoader,
  FiAlertCircle,
  FiInfo,
} from "react-icons/fi";
import { useLanguage } from "../../hooks/useLanguage";
import { leaderboardAPI } from "../../services/api";
import { C, F, SPACING, FONT_SIZES, radius } from "../../styles/theme";

const BAR_PADDING = `${SPACING.md} ${SPACING.lg}`;

const MemberDrilldown = ({ teamId, teamName, period, onClose }) => {
  const { t } = useLanguage();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [members, setMembers] = useState([]);

  const periodFrom = period?.from;
  const periodTo = period?.to;

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = { mode: "intra-team" };
      if (teamId) params.teamId = teamId;
      if (teamName) params.teamName = teamName;
      if (periodFrom) params.from = periodFrom;
      if (periodTo) params.to = periodTo;

      const res = await leaderboardAPI.getPersonLeaderboard(params);
      const groups = res.data.teamGroups || [];
      setMembers(groups[0]?.members || []);
    } catch (e) {
      setError(
        e?.response?.data?.message ||
          t("leaderboard.loadError") ||
          "Failed to load team members.",
      );
    } finally {
      setLoading(false);
    }
  }, [teamId, teamName, periodFrom, periodTo, t]);

  useEffect(() => {
    const timer = setTimeout(load, 0);
    return () => clearTimeout(timer);
  }, [load]);

  useEffect(() => {
    const handler = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [onClose]);

  const ranked = [...members].sort((a, b) => {
    if (typeof a.teamRank === "number" && typeof b.teamRank === "number") {
      return a.teamRank - b.teamRank;
    }
    if (b.averageScore !== a.averageScore)
      return b.averageScore - a.averageScore;
    return a.name.localeCompare(b.name);
  });

  return createPortal(
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 70,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "rgba(13,26,94,0.55)",
        backdropFilter: "blur(3px)",
        WebkitBackdropFilter: "blur(3px)",
        padding: SPACING.md,
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        style={{
          background: "#fff",
          borderRadius: radius.xl,
          boxShadow: "0 20px 60px rgba(13,26,94,0.35)",
          width: "100%",
          maxWidth: 640,
          maxHeight: "90vh",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          fontFamily: F.sans,
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: BAR_PADDING,
            borderBottom: `2px solid ${C.primary}22`,
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 12,
              minWidth: 0,
            }}
          >
            <div
              style={{
                width: 40,
                height: 40,
                borderRadius: radius.md,
                background: `${C.primary}18`,
                color: C.primary,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <FiUsers size={20} />
            </div>
            <div style={{ minWidth: 0 }}>
              <div
                style={{
                  fontSize: FONT_SIZES.h3,
                  fontWeight: 800,
                  fontFamily: F.serif,
                  color: C.dark,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
                title={teamName}
              >
                {teamName}
              </div>
              <div
                style={{
                  fontSize: FONT_SIZES.tiny,
                  color: C.muted,
                  marginTop: 2,
                }}
              >
                {t("leaderboard.memberBreakdown") ||
                  "Within-Team Member Breakdown"}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              padding: 6,
              background: "transparent",
              border: "none",
              borderRadius: radius.sm,
              color: C.muted,
              cursor: "pointer",
            }}
          >
            <FiX size={18} />
          </button>
        </div>

        <div
          style={{
            flex: 1,
            overflowY: "auto",
            padding: SPACING.lg,
            display: "flex",
            flexDirection: "column",
            gap: 8,
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "flex-start",
              gap: 8,
              padding: "8px 12px",
              borderRadius: radius.md,
              background: C.bg,
              color: C.muted,
              fontSize: FONT_SIZES.tiny,
              marginBottom: 4,
            }}
          >
            <FiInfo size={13} style={{ flexShrink: 0, marginTop: 1 }} />
            <span>
              {t("leaderboard.memberBreakdownNote") ||
                "Scores below come from internal team evaluations and reflect rank within this team only."}
            </span>
          </div>

          {loading && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 10,
                padding: "40px 20px",
                color: C.muted,
              }}
            >
              <FiLoader
                size={18}
                style={{ animation: "spin 1s linear infinite" }}
              />
              {t("leaderboard.loading") || "Loading…"}
              <style>{`@keyframes spin{0%{transform:rotate(0)}100%{transform:rotate(360deg)}}`}</style>
            </div>
          )}

          {!loading && error && (
            <div
              style={{
                display: "flex",
                alignItems: "flex-start",
                gap: 10,
                padding: "12px 14px",
                background: "#fef2f2",
                border: `1px solid ${C.red}44`,
                borderRadius: radius.md,
                color: C.red,
                fontSize: FONT_SIZES.small,
              }}
            >
              <FiAlertCircle
                size={16}
                style={{ flexShrink: 0, marginTop: 2 }}
              />
              <div>{error}</div>
            </div>
          )}

          {!loading && !error && ranked.length === 0 && (
            <div
              style={{
                padding: "32px 20px",
                textAlign: "center",
                color: C.muted,
                fontSize: FONT_SIZES.small,
                background: C.cardBg,
                borderRadius: radius.lg,
                border: `1px dashed ${C.border}`,
              }}
            >
              {t("leaderboard.noMembersInPeriod") ||
                "No member scores in this period for this team."}
            </div>
          )}

          {!loading &&
            !error &&
            ranked.map((m, idx) => {
              const localRank = m.teamRank || idx + 1;
              const medal =
                localRank === 1
                  ? C.gold
                  : localRank === 2
                    ? "#9AA6A0"
                    : localRank === 3
                      ? "#B5542E"
                      : C.border;
              return (
                <div
                  key={`${localRank}-${m.name}`}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 12,
                    padding: "10px 14px",
                    background: "#fff",
                    border: `1px solid ${C.border}`,
                    borderRadius: radius.md,
                  }}
                >
                  <div
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: "50%",
                      background: localRank <= 3 ? medal : C.cardBg,
                      color: localRank <= 3 ? "#fff" : C.muted,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontFamily: F.mono,
                      fontWeight: 800,
                      fontSize: 11,
                      flexShrink: 0,
                      border: `1px solid ${C.border}`,
                    }}
                  >
                    {localRank <= 3 ? <FiStar size={12} /> : localRank}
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
                      title={m.name}
                    >
                      {m.name}
                    </div>
                    {typeof m.evaluationCount === "number" && (
                      <div
                        style={{
                          fontSize: FONT_SIZES.tiny,
                          color: C.muted,
                          marginTop: 2,
                        }}
                      >
                        {m.evaluationCount}{" "}
                        {m.evaluationCount === 1
                          ? t("leaderboard.eval") || "eval"
                          : t("leaderboard.evals") || "evals"}
                        {typeof m.bestScore === "number" && (
                          <>
                            {" · "}
                            {t("leaderboard.best") || "Best"}: {m.bestScore}
                          </>
                        )}
                      </div>
                    )}
                  </div>
                  <div
                    style={{
                      fontFamily: F.mono,
                      fontSize: 18,
                      fontWeight: 800,
                      color: localRank <= 3 ? C.primary : C.dark,
                      flexShrink: 0,
                    }}
                  >
                    {m.averageScore}
                  </div>
                </div>
              );
            })}
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "flex-end",
            padding: BAR_PADDING,
            borderTop: `1px solid ${C.border}`,
            background: C.cardBg,
          }}
        >
          <button
            type="button"
            onClick={onClose}
            style={{
              padding: "9px 22px",
              background: `linear-gradient(135deg, ${C.primary}, ${C.light})`,
              color: "#fff",
              border: "none",
              borderRadius: radius.md,
              fontSize: FONT_SIZES.small,
              fontWeight: 700,
              fontFamily: F.sans,
              cursor: "pointer",
              boxShadow: `0 3px 12px ${C.primary}44`,
            }}
          >
            {t("leaderboard.close") || "Close"}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
};

export default MemberDrilldown;
