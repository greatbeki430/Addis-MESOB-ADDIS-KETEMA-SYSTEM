// backend/src/controllers/leaderboardController.js
// HTTP layer for the leaderboards and Super Admin evaluation endpoints.
// All ranking math lives in leaderboardService — this file:
//   1. Parses + validates query params / request payloads
//   2. Calls the right service function
//   3. Redacts fields per role BEFORE responding (server-side enforcement)

const {
  resolveRange,
  computeSuperAdminTeamBoard,
  computeSuperAdminPersonBoard,
  computeIntraTeamMemberBoard,
  computeForumTeamBoard,
  getSuperAdminTeamReference,
  getSuperAdminIndividualReference,
  upsertSuperAdminTeamEvaluations,
  deleteSuperAdminTeamEvaluation,
  upsertSuperAdminIndividualEvaluations,
  deleteSuperAdminIndividualEvaluation,
  computeMySummary,
} = require("../services/leaderboardService");

const Team = require("../models/Team");

// ─── Role helpers ──────────────────────────────────────────
const isSuperAdmin = (u) => u?.role === "superadmin";
const isAdmin = (u) => u?.role === "admin";
const isAdminTier = (u) => isSuperAdmin(u) || isAdmin(u);
const isLeader = (u) => u?.role === "leader";

// ─── Team Board Redactors ──────────────────────────────────
const redactTeamBoardForAdmin = (board, user) => {
  const myTeamId = user.team ? user.team.toString() : null;
  return board.map((row) => ({
    ...row,
    isMyTeam: Boolean(myTeamId && row.teamId === myTeamId),
  }));
};

const redactTeamBoardForLeader = (board, user) => {
  const myTeamId = user.team ? user.team.toString() : null;
  return board.map((row) => {
    const isMine = Boolean(row.teamId && row.teamId === myTeamId);
    return {
      ...row,
      firstSubmission: null,
      isMyTeam: isMine,
    };
  });
};

const redactTeamBoardForEmployee = (board, user) => {
  const myTeamId = user.team ? user.team.toString() : null;
  return board.map((row) => {
    const isMine = Boolean(row.teamId && row.teamId === myTeamId);
    return {
      rank: row.rank,
      teamId: row.teamId,
      teamName: row.teamName,
      department: row.department,
      averageScore:
        row.averageScore !== undefined ? row.averageScore : row.compositeScore,
      officialScore: row.officialScore,
      scoringMode: row.scoringMode,
      evaluatedByName: row.evaluatedByName,
      memberCount: row.memberCount ?? undefined,
      meetingsHeld: row.meetingsHeld ?? undefined,
      source: row.source,
      isMyTeam: isMine,
    };
  });
};

// ─── Person Board Redactors (Official Super Admin) ─────────
const redactOfficialPersonBoardForAdmin = (board) => board;

const redactOfficialPersonBoardForLeader = (board, myTeamId, myTeamName) =>
  board.map((row) => {
    const isMine =
      (myTeamId && row.teamId === myTeamId) ||
      (myTeamName && row.teamName === myTeamName);
    return isMine
      ? { ...row, isMyTeam: true }
      : {
          rank: row.rank,
          userId: row.userId,
          name: row.name,
          teamName: row.teamName,
          averageScore: row.averageScore,
          officialScore: row.officialScore,
          badge: row.badge,
          source: row.source,
          isMyTeam: false,
        };
  });

const redactOfficialPersonBoardForEmployee = (board, myTeamId, myTeamName) =>
  board.map((row) => ({
    rank: row.rank,
    name: row.name,
    teamName: row.teamName,
    averageScore: row.averageScore,
    officialScore: row.officialScore,
    badge: row.badge,
    source: row.source,
    isMyTeam: Boolean(
      (myTeamId && row.teamId === myTeamId) ||
        (myTeamName && row.teamName === myTeamName),
    ),
  }));

// ─── Intra-Team Redactors ──────────────────────────────────
const redactIntraTeamGroups = (groups, user, myTeamId, myTeamName) => {
  const adminTier = isAdminTier(user);
  const leader = isLeader(user);

  return groups.map((group) => {
    const isMyTeam = Boolean(
      (myTeamId && group.teamId === myTeamId) ||
        (myTeamName && group.teamName === myTeamName),
    );

    const members = group.members.map((m) => {
      if (adminTier || (leader && isMyTeam)) {
        return { ...m, isMyTeam };
      }
      return {
        teamRank: m.teamRank,
        name: m.name,
        teamId: m.teamId,
        teamName: m.teamName,
        averageScore: m.averageScore,
        isMyTeam,
      };
    });

    return {
      ...group,
      isMyTeam,
      members,
    };
  });
};

// ─── Handlers ──────────────────────────────────────────────

// GET /api/leaderboard/teams?source=superadmin|forum&from&to&limit
// Note: legacy `source=evaluation` also maps to `superadmin` so team rankings
// are never driven by biased team-leader self/member averages.
const getTeamLeaderboard = async (req, res) => {
  try {
    const rawSource = req.query.source || "superadmin";
    const source = rawSource === "evaluation" ? "superadmin" : rawSource;
    const { from, to } = resolveRange(req.query);
    const limit = Math.min(parseInt(req.query.limit, 10) || 50, 200);

    let board;
    if (source === "superadmin") {
      board = await computeSuperAdminTeamBoard({ from, to });
    } else if (source === "forum") {
      board = await computeForumTeamBoard({ from, to });
    } else {
      return res.status(400).json({
        success: false,
        message: "source must be 'superadmin' or 'forum'",
      });
    }

    let visible;
    if (isAdminTier(req.user)) {
      visible = redactTeamBoardForAdmin(board, req.user);
    } else if (isLeader(req.user)) {
      visible = redactTeamBoardForLeader(board, req.user);
    } else {
      visible = redactTeamBoardForEmployee(board, req.user);
    }

    const myTeamId = req.user.team ? req.user.team.toString() : null;
    const myRow = myTeamId
      ? visible.find((r) => r.teamId === myTeamId) || null
      : null;

    const trimmed = visible.slice(0, limit);
    if (myRow && !trimmed.find((r) => r.teamId === myTeamId)) {
      trimmed.push({ ...myRow, outsideTop: true });
    }

    res.json({
      success: true,
      source,
      period: { from: from.toISOString(), to: to.toISOString() },
      viewerRole: req.user.role,
      teams: trimmed,
      totalTeams: visible.length,
    });
  } catch (error) {
    console.error("getTeamLeaderboard error:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// GET /api/leaderboard/people?mode=superadmin|intra-team&from&to&limit&teamId&teamName
const getPersonLeaderboard = async (req, res) => {
  try {
    const mode = req.query.mode || "superadmin";
    if (mode !== "superadmin" && mode !== "intra-team") {
      return res.status(400).json({
        success: false,
        message: "mode must be 'superadmin' or 'intra-team'",
      });
    }

    const myTeamId = req.user.team ? req.user.team.toString() : null;
    let myTeamName = null;
    if (myTeamId) {
      const teamDoc = await Team.findById(myTeamId).select("name").lean();
      myTeamName = teamDoc?.name || null;
    }

    const { from, to } = resolveRange(req.query);
    const limit = Math.min(parseInt(req.query.limit, 10) || 100, 250);

    if (mode === "intra-team") {
      const teamGroups = await computeIntraTeamMemberBoard({
        from,
        to,
        teamId: req.query.teamId || null,
        teamName: req.query.teamName || null,
      });
      const visibleGroups = redactIntraTeamGroups(
        teamGroups,
        req.user,
        myTeamId,
        myTeamName,
      );

      return res.json({
        success: true,
        mode,
        period: { from: from.toISOString(), to: to.toISOString() },
        viewerRole: req.user.role,
        teamGroups: visibleGroups,
        totalTeams: visibleGroups.length,
        totalPeople: visibleGroups.reduce((s, g) => s + g.members.length, 0),
      });
    }

    const board = await computeSuperAdminPersonBoard({ from, to });
    const visible = isAdminTier(req.user)
      ? redactOfficialPersonBoardForAdmin(board)
      : isLeader(req.user)
        ? redactOfficialPersonBoardForLeader(board, myTeamId, myTeamName)
        : redactOfficialPersonBoardForEmployee(board, myTeamId, myTeamName);

    res.json({
      success: true,
      mode,
      period: { from: from.toISOString(), to: to.toISOString() },
      viewerRole: req.user.role,
      people: visible.slice(0, limit),
      totalPeople: visible.length,
    });
  } catch (error) {
    console.error("getPersonLeaderboard error:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// GET /api/leaderboard/celebration
// Current month's top team exclusively from Super Admin published team evaluations.
const getCelebration = async (req, res) => {
  try {
    const { from, to } = resolveRange();
    const board = await computeSuperAdminTeamBoard({ from, to });
    const top = board[0] || null;

    res.json({
      success: true,
      period: { from: from.toISOString(), to: to.toISOString() },
      evaluatedBySuperAdmin: Boolean(top),
      topTeam: top
        ? {
            teamId: top.teamId,
            teamName: top.teamName,
            averageScore: top.officialScore,
            officialScore: top.officialScore,
            memberCount: top.memberCount,
            evaluatedByName: top.evaluatedByName,
          }
        : null,
      runnerUp: board[1]
        ? {
            teamId: board[1].teamId,
            teamName: board[1].teamName,
            averageScore: board[1].officialScore,
            officialScore: board[1].officialScore,
          }
        : null,
    });
  } catch (error) {
    console.error("getCelebration error:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// GET /api/leaderboard/me
const getMyPerformance = async (req, res) => {
  try {
    const { from, to } = resolveRange(req.query);
    const summary = await computeMySummary({
      userId: req.user._id,
      from,
      to,
    });
    if (!summary) {
      return res
        .status(404)
        .json({ success: false, message: "User not found." });
    }

    res.json({
      success: true,
      period: { from: from.toISOString(), to: to.toISOString() },
      ...summary,
    });
  } catch (error) {
    console.error("getMyPerformance error:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// ─── Super Admin Evaluation Endpoints ──────────────────────

// GET /api/leaderboard/superadmin/teams?from&to
const getSuperAdminTeamScoringData = async (req, res) => {
  try {
    const { from, to } = resolveRange(req.query);
    const data = await getSuperAdminTeamReference({ from, to });
    res.json({
      success: true,
      period: { from: from.toISOString(), to: to.toISOString() },
      ...data,
    });
  } catch (error) {
    console.error("getSuperAdminTeamScoringData error:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// POST /api/leaderboard/superadmin/teams
const saveSuperAdminTeamEvaluations = async (req, res) => {
  try {
    const { from, to } = resolveRange({
      from: req.body.from || req.query.from,
      to: req.body.to || req.query.to,
    });
    const evaluations = Array.isArray(req.body.evaluations)
      ? req.body.evaluations
      : [];
    const status = req.body.status === "draft" ? "draft" : "published";

    if (evaluations.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Please provide at least one team evaluation.",
      });
    }

    const savedCount = await upsertSuperAdminTeamEvaluations({
      from,
      to,
      evaluations,
      status,
      evaluator: req.user,
    });

    const data = await getSuperAdminTeamReference({ from, to });
    res.json({
      success: true,
      savedCount,
      status,
      period: { from: from.toISOString(), to: to.toISOString() },
      ...data,
    });
  } catch (error) {
    console.error("saveSuperAdminTeamEvaluations error:", error);
    res.status(400).json({ success: false, message: error.message });
  }
};

// DELETE /api/leaderboard/superadmin/teams/:teamId?from&to
const removeSuperAdminTeamEvaluation = async (req, res) => {
  try {
    const { from, to } = resolveRange(req.query);
    const removed = await deleteSuperAdminTeamEvaluation({
      teamId: req.params.teamId,
      from,
      to,
    });
    if (!removed) {
      return res.status(404).json({
        success: false,
        message: "Team evaluation not found for this period.",
      });
    }
    res.json({ success: true, message: "Team evaluation cleared." });
  } catch (error) {
    console.error("removeSuperAdminTeamEvaluation error:", error);
    res.status(400).json({ success: false, message: error.message });
  }
};

// GET /api/leaderboard/superadmin/people?from&to
const getSuperAdminPeopleScoringData = async (req, res) => {
  try {
    const { from, to } = resolveRange(req.query);
    const data = await getSuperAdminIndividualReference({ from, to });
    res.json({
      success: true,
      period: { from: from.toISOString(), to: to.toISOString() },
      ...data,
    });
  } catch (error) {
    console.error("getSuperAdminPeopleScoringData error:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// POST /api/leaderboard/superadmin/people
const saveSuperAdminIndividualEvaluations = async (req, res) => {
  try {
    const { from, to } = resolveRange({
      from: req.body.from || req.query.from,
      to: req.body.to || req.query.to,
    });
    const evaluations = Array.isArray(req.body.evaluations)
      ? req.body.evaluations
      : [];
    const status = req.body.status === "draft" ? "draft" : "published";

    if (evaluations.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Please provide at least one individual evaluation.",
      });
    }

    const savedCount = await upsertSuperAdminIndividualEvaluations({
      from,
      to,
      evaluations,
      status,
      evaluator: req.user,
    });

    const data = await getSuperAdminIndividualReference({ from, to });
    res.json({
      success: true,
      savedCount,
      status,
      period: { from: from.toISOString(), to: to.toISOString() },
      ...data,
    });
  } catch (error) {
    console.error("saveSuperAdminIndividualEvaluations error:", error);
    res.status(400).json({ success: false, message: error.message });
  }
};

// DELETE /api/leaderboard/superadmin/people/:userId?from&to
const removeSuperAdminIndividualEvaluation = async (req, res) => {
  try {
    const { from, to } = resolveRange(req.query);
    const removed = await deleteSuperAdminIndividualEvaluation({
      userId: req.params.userId,
      from,
      to,
    });
    if (!removed) {
      return res.status(404).json({
        success: false,
        message: "Individual evaluation not found for this period.",
      });
    }
    res.json({ success: true, message: "Individual evaluation cleared." });
  } catch (error) {
    console.error("removeSuperAdminIndividualEvaluation error:", error);
    res.status(400).json({ success: false, message: error.message });
  }
};

module.exports = {
  getTeamLeaderboard,
  getPersonLeaderboard,
  getCelebration,
  getMyPerformance,
  getSuperAdminTeamScoringData,
  saveSuperAdminTeamEvaluations,
  removeSuperAdminTeamEvaluation,
  getSuperAdminPeopleScoringData,
  saveSuperAdminIndividualEvaluations,
  removeSuperAdminIndividualEvaluation,
};
