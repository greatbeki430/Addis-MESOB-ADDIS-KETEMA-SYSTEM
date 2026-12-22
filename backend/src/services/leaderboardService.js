// backend/src/services/leaderboardService.js
// Computes the leaderboards and Super Admin reference datasets:
//   • Official Team Board          (Super Admin inter-team evaluations — unbiased)
//   • Forum Team Board             (objective composite: meetings + attendance + completeness)
//   • Official People Board        (Super Admin org-wide individual evaluations — unbiased)
//   • Intra-Team Member Board      (team-leader evaluations ranked strictly within each team)
//   • Super Admin Reference Views  (side-by-side objective activity + read-only leader refs)
//   • Self-service Summary         (caller's official + internal + forum + team standing)
//
// All functions return PLAIN data (no Mongoose docs). Role-based redaction lives in
// leaderboardController.js so ranking logic stays cleanly testable in isolation.

const mongoose = require("mongoose");
const Evaluation = require("../models/Evaluation");
const TeamEvaluation = require("../models/TeamEvaluation");
const IndividualEvaluation = require("../models/IndividualEvaluation");
const DailyReport = require("../models/DailyReport");
const Meeting = require("../models/Meeting");
const Team = require("../models/Team");
const User = require("../models/User");
const {
  TEAM_EVAL_CRITERIA,
  clampCriteriaScores,
} = require("../constants/leaderboardCriteria");

// ─── Period helpers ────────────────────────────────────────
const startOfMonth = (d = new Date()) =>
  new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1, 0, 0, 0, 0));

const startOfNextMonth = (d = new Date()) =>
  new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1, 0, 0, 0, 0));

const parseDateParam = (value, fallback) => {
  if (!value) return fallback;
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) throw new Error("Invalid date range");
    return value;
  }
  if (typeof value === "string" && /[TZ]/.test(value)) {
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) throw new Error("Invalid date range");
    return d;
  }
  const d = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime())) throw new Error("Invalid date range");
  return d;
};

const resolveRange = ({ from, to } = {}) => {
  const fromDate = parseDateParam(from, startOfMonth());
  const toDate = parseDateParam(to, startOfNextMonth());
  if (toDate <= fromDate) {
    throw new Error("Invalid date range: to must be after from");
  }
  return { from: fromDate, to: toDate };
};

const normalizeName = (s) =>
  String(s || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");

const round1 = (n) => Math.round(n * 10) / 10;

// Three-tier period query for published Super Admin evaluations:
//   1. Exact period match [from, to)
//   2. Contained sub-periods (e.g. monthly evals inside a quarter)
//   3. Overlapping half-open interval (e.g. custom day slice inside a month)
const queryPublishedPeriodDocs = async (Model, { from, to }) => {
  const exact = await Model.find({
    periodFrom: from,
    periodTo: to,
    status: "published",
  }).lean();
  if (exact.length > 0) return exact;

  const contained = await Model.find({
    periodFrom: { $gte: from },
    periodTo: { $lte: to },
    status: "published",
  }).lean();
  if (contained.length > 0) return contained;

  return Model.find({
    periodFrom: { $lt: to },
    periodTo: { $gt: from },
    status: "published",
  }).lean();
};

const FORUM_COUNT_ONLY_COMPLETED = false;

// ─── Official Team Board (Super Admin Evaluated) ───────────
const computeSuperAdminTeamBoard = async ({ from, to }) => {
  const docs = await queryPublishedPeriodDocs(TeamEvaluation, { from, to });
  if (docs.length === 0) return [];

  const teamIds = [
    ...new Set(docs.map((d) => d.team?.toString()).filter(Boolean)),
  ];
  const teamDocs = await Team.find({ _id: { $in: teamIds } })
    .populate("leader", "name")
    .select("_id name department members leader")
    .lean();
  const teamById = new Map(teamDocs.map((t) => [t._id.toString(), t]));

  const bucketMap = new Map();
  for (const doc of docs) {
    const key = doc.team ? doc.team.toString() : `name:${normalizeName(doc.teamName)}`;
    if (!bucketMap.has(key)) {
      const tDoc = doc.team ? teamById.get(doc.team.toString()) : null;
      bucketMap.set(key, {
        teamId: doc.team ? doc.team.toString() : null,
        teamName: tDoc?.name || doc.teamName || "Untitled Team",
        department: tDoc?.department || doc.department || "",
        leaderName: tDoc?.leader?.name || null,
        memberCount: Array.isArray(tDoc?.members) ? tDoc.members.length : 0,
        scores: [],
        latest: doc,
      });
    }
    const bucket = bucketMap.get(key);
    bucket.scores.push(Number(doc.totalScore) || 0);
    if (
      doc.evaluatedAt &&
      (!bucket.latest?.evaluatedAt ||
        new Date(doc.evaluatedAt) > new Date(bucket.latest.evaluatedAt))
    ) {
      bucket.latest = doc;
    }
  }

  const teams = [];
  for (const [, bucket] of bucketMap) {
    const avg =
      bucket.scores.reduce((a, b) => a + b, 0) / bucket.scores.length;
    const rounded = round1(avg);
    const latest = bucket.latest || {};
    teams.push({
      teamId: bucket.teamId,
      teamName: bucket.teamName,
      department: bucket.department,
      leaderName: bucket.leaderName,
      memberCount: bucket.memberCount,
      averageScore: rounded,
      officialScore: rounded,
      scoringMode: latest.scoringMode || "criteria",
      criteriaScores: latest.criteriaScores || null,
      remarks: latest.remarks || "",
      evaluatedByName: latest.evaluatedByName || "Super Admin",
      evaluatedAt: latest.evaluatedAt || latest.updatedAt || null,
      evaluationCount: bucket.scores.length,
      source: "superadmin",
    });
  }

  const keyCriterionSum = (row) => {
    const cs = row.criteriaScores || {};
    return (Number(cs.qualityExecution) || 0) + (Number(cs.serviceDelivery) || 0);
  };

  teams.sort((a, b) => {
    if (b.officialScore !== a.officialScore)
      return b.officialScore - a.officialScore;
    const critDiff = keyCriterionSum(b) - keyCriterionSum(a);
    if (critDiff !== 0) return critDiff;
    const tA = a.evaluatedAt ? new Date(a.evaluatedAt).getTime() : 0;
    const tB = b.evaluatedAt ? new Date(b.evaluatedAt).getTime() : 0;
    if (tA !== tB) return tA - tB;
    return a.teamName.localeCompare(b.teamName);
  });

  return teams.map((t, i) => ({ ...t, rank: i + 1 }));
};

// ─── Official People Board (Super Admin Evaluated) ─────────
const computeSuperAdminPersonBoard = async ({ from, to }) => {
  const docs = await queryPublishedPeriodDocs(IndividualEvaluation, {
    from,
    to,
  });
  if (docs.length === 0) return [];

  const userIds = [
    ...new Set(docs.map((d) => d.user?.toString()).filter(Boolean)),
  ];
  const userDocs = await User.find({ _id: { $in: userIds } })
    .populate("team", "name department")
    .select("_id name position team")
    .lean();
  const userById = new Map(userDocs.map((u) => [u._id.toString(), u]));

  const personMap = new Map();
  for (const doc of docs) {
    const key = doc.user ? doc.user.toString() : `name:${normalizeName(doc.userName)}`;
    if (!personMap.has(key)) {
      const uDoc = doc.user ? userById.get(doc.user.toString()) : null;
      personMap.set(key, {
        userId: doc.user ? doc.user.toString() : null,
        name: uDoc?.name || doc.userName || "Unknown",
        position: uDoc?.position || "",
        teamId: uDoc?.team?._id
          ? uDoc.team._id.toString()
          : doc.team
            ? doc.team.toString()
            : null,
        teamName: uDoc?.team?.name || doc.teamName || "Unassigned",
        scores: [],
        latest: doc,
      });
    }
    const bucket = personMap.get(key);
    bucket.scores.push(Number(doc.score) || 0);
    if (
      doc.evaluatedAt &&
      (!bucket.latest?.evaluatedAt ||
        new Date(doc.evaluatedAt) > new Date(bucket.latest.evaluatedAt))
    ) {
      bucket.latest = doc;
    }
  }

  const people = [];
  for (const [, b] of personMap) {
    const avg = round1(b.scores.reduce((a, c) => a + c, 0) / b.scores.length);
    const latest = b.latest || {};
    people.push({
      userId: b.userId,
      name: b.name,
      position: b.position,
      teamId: b.teamId,
      teamName: b.teamName,
      averageScore: avg,
      officialScore: avg,
      badge: latest.badge || "",
      remarks: latest.remarks || "",
      evaluatedByName: latest.evaluatedByName || "Super Admin",
      evaluatedAt: latest.evaluatedAt || latest.updatedAt || null,
      evaluationCount: b.scores.length,
      source: "superadmin",
    });
  }

  people.sort((a, b) => {
    if (b.officialScore !== a.officialScore)
      return b.officialScore - a.officialScore;
    if (b.evaluationCount !== a.evaluationCount)
      return b.evaluationCount - a.evaluationCount;
    const tA = a.evaluatedAt ? new Date(a.evaluatedAt).getTime() : 0;
    const tB = b.evaluatedAt ? new Date(b.evaluatedAt).getTime() : 0;
    if (tA !== tB) return tA - tB;
    return a.name.localeCompare(b.name);
  });

  return people.map((p, i) => ({ ...p, rank: i + 1 }));
};

// ─── Intra-Team Member Board (Grouped Strictly Within Each Team) ───
// Team-leader evaluations are ONLY compared against teammates inside the
// same team so generous grading by one leader never outranks another team.
const computeIntraTeamMemberBoard = async ({
  from,
  to,
  teamId = null,
  teamName = null,
}) => {
  const matchStage = { createdAt: { $gte: from, $lt: to } };
  const rows = await Evaluation.aggregate([
    { $match: matchStage },
    {
      $project: {
        team: 1,
        teamName: 1,
        totalScores: 1,
        createdAt: 1,
      },
    },
  ]);

  const targetName = teamName ? normalizeName(teamName) : null;
  const targetId = teamId ? String(teamId) : null;

  const teamDocs = await Team.find({ isSplit: { $ne: true } })
    .select("_id name department")
    .lean();
  const teamMetaById = new Map(teamDocs.map((t) => [t._id.toString(), t]));
  const teamMetaByName = new Map(
    teamDocs.map((t) => [normalizeName(t.name), t]),
  );

  const officialTeamBoard = await computeSuperAdminTeamBoard({ from, to });
  const officialById = new Map(
    officialTeamBoard.filter((t) => t.teamId).map((t) => [t.teamId, t]),
  );
  const officialByName = new Map(
    officialTeamBoard.map((t) => [normalizeName(t.teamName), t]),
  );

  const groupMap = new Map();

  for (const ev of rows) {
    const evTeamId = ev.team ? ev.team.toString() : null;
    const evTeamName = ev.teamName || "Untitled Team";
    const normName = normalizeName(evTeamName);

    // Resolve canonical team metadata when an evaluation only stored teamName or vice-versa
    const meta =
      (evTeamId && teamMetaById.get(evTeamId)) ||
      teamMetaByName.get(normName) ||
      null;
    const resolvedId = meta?._id ? meta._id.toString() : evTeamId;
    const resolvedName = meta?.name || evTeamName;

    if (targetId || targetName) {
      const idMatches =
        targetId && resolvedId && String(resolvedId) === targetId;
      const nameMatches =
        targetName && normalizeName(resolvedName) === targetName;
      // Match on teamId when both sides have it, otherwise fall back to name.
      if (targetId && resolvedId) {
        if (!idMatches) continue;
      } else if (!nameMatches) {
        continue;
      }
    }

    const groupKey = resolvedId || `name:${normalizeName(resolvedName)}`;
    if (!groupMap.has(groupKey)) {
      const official =
        (resolvedId && officialById.get(resolvedId)) ||
        officialByName.get(normalizeName(resolvedName)) ||
        null;
      groupMap.set(groupKey, {
        teamId: resolvedId,
        teamName: resolvedName,
        department: meta?.department || "",
        officialRank: official?.rank ?? null,
        officialScore: official?.officialScore ?? null,
        evaluationCount: 0,
        membersMap: new Map(),
      });
    }

    const group = groupMap.get(groupKey);
    group.evaluationCount += 1;

    const totals = Array.isArray(ev.totalScores) ? ev.totalScores : [];
    for (const entry of totals) {
      const memberName = entry?.name?.trim();
      if (!memberName) continue;
      const val = Number(entry.total) || 0;
      const mKey = normalizeName(memberName);
      if (!group.membersMap.has(mKey)) {
        group.membersMap.set(mKey, {
          name: memberName,
          scores: [],
          firstSeen: ev.createdAt,
        });
      }
      const m = group.membersMap.get(mKey);
      m.scores.push(val);
      if (ev.createdAt < m.firstSeen) m.firstSeen = ev.createdAt;
    }
  }

  const groups = [];
  for (const [, g] of groupMap) {
    const members = [];
    for (const [, m] of g.membersMap) {
      const avg = round1(
        m.scores.reduce((a, b) => a + b, 0) / m.scores.length,
      );
      const best = Math.max(...m.scores);
      members.push({
        name: m.name,
        teamId: g.teamId,
        teamName: g.teamName,
        averageScore: avg,
        bestScore: best,
        evaluationCount: m.scores.length,
        firstSeen: m.firstSeen,
      });
    }

    members.sort((a, b) => {
      if (b.averageScore !== a.averageScore)
        return b.averageScore - a.averageScore;
      if (b.bestScore !== a.bestScore) return b.bestScore - a.bestScore;
      if (b.evaluationCount !== a.evaluationCount)
        return b.evaluationCount - a.evaluationCount;
      const tA = a.firstSeen ? new Date(a.firstSeen).getTime() : 0;
      const tB = b.firstSeen ? new Date(b.firstSeen).getTime() : 0;
      if (tA !== tB) return tA - tB;
      return a.name.localeCompare(b.name);
    });

    const rankedMembers = members.map((m, idx) => ({
      ...m,
      teamRank: idx + 1,
    }));

    if (rankedMembers.length > 0) {
      groups.push({
        teamId: g.teamId,
        teamName: g.teamName,
        department: g.department,
        officialRank: g.officialRank,
        officialScore: g.officialScore,
        memberCount: rankedMembers.length,
        evaluationCount: g.evaluationCount,
        members: rankedMembers,
      });
    }
  }

  groups.sort((a, b) => {
    const aHas = a.officialRank !== null;
    const bHas = b.officialRank !== null;
    if (aHas && bHas) return a.officialRank - b.officialRank;
    if (aHas) return -1;
    if (bHas) return 1;
    return a.teamName.localeCompare(b.teamName);
  });

  return groups;
};

// ─── Forum — Teams (Objective Activity Board) ─────────────
// Composite score per team:
//   0.4 × meetings held (normalized against the busiest team)
//   0.3 × average attendance rate (present count / team size)
//   0.3 × average form completeness
const computeForumTeamBoard = async ({ from, to, teamFilter = null }) => {
  const matchStage = {
    date: { $gte: from, $lt: to },
    status: FORUM_COUNT_ONLY_COMPLETED
      ? "completed"
      : { $nin: ["expired", "locked"] },
  };
  if (teamFilter) matchStage.team = new mongoose.Types.ObjectId(teamFilter);

  const rows = await Meeting.aggregate([
    { $match: matchStage },
    {
      $project: {
        team: 1,
        teamName: 1,
        present: 1,
        absent: 1,
        prevResults: 1,
        topics: 1,
        explanation: 1,
        gaps: 1,
        agreements: 1,
        signatures: 1,
        createdAt: 1,
      },
    },
  ]);

  const teamIds = [...new Set(rows.map((r) => r.team).filter(Boolean))];
  const teamDocs = await Team.find({ _id: { $in: teamIds } })
    .select("_id members")
    .lean();
  const teamSizeById = new Map(
    teamDocs.map((t) => [t._id.toString(), (t.members || []).length || 1]),
  );

  const teamMap = new Map();
  for (const m of rows) {
    const teamId = m.team ? m.team.toString() : `no-team:${m.teamName}`;
    if (!teamMap.has(teamId)) {
      teamMap.set(teamId, {
        teamId: m.team ? m.team.toString() : null,
        teamName: m.teamName || "Untitled Team",
        meetings: 0,
        attendeesSum: 0,
        attendeesMax: 0,
        completenessSum: 0,
        firstSubmission: m.createdAt,
      });
    }
    const b = teamMap.get(teamId);
    b.meetings += 1;

    const presentCount = Array.isArray(m.present) ? m.present.length : 0;
    b.attendeesSum += presentCount;
    if (presentCount > b.attendeesMax) b.attendeesMax = presentCount;

    const teamSize = teamSizeById.get(teamId) || 0;
    const absentCount = Array.isArray(m.absent) ? m.absent.length : 0;

    let filled = 0;
    if (presentCount > 0) filled += 1;
    if (absentCount > 0 || (teamSize > 0 && presentCount >= teamSize))
      filled += 1;
    if (Array.isArray(m.prevResults) && m.prevResults.length > 0) filled += 1;
    if (Array.isArray(m.topics) && m.topics.length > 0) filled += 1;
    if (m.explanation && m.explanation.trim().length > 0) filled += 1;
    if (Array.isArray(m.gaps) && m.gaps.length > 0) filled += 1;
    if (Array.isArray(m.agreements) && m.agreements.length > 0) filled += 1;
    if (Array.isArray(m.signatures) && m.signatures.length > 0) filled += 1;
    b.completenessSum += Math.min(filled / 8, 1);

    if (m.createdAt < b.firstSubmission) b.firstSubmission = m.createdAt;
  }

  const maxMeetings = Math.max(
    1,
    ...[...teamMap.values()].map((b) => b.meetings),
  );

  const teams = [];
  for (const [teamId, b] of teamMap) {
    const teamSize = teamSizeById.get(teamId) || b.attendeesMax || 1;
    const attendanceRate =
      b.meetings > 0
        ? Math.min(1, b.attendeesSum / (b.meetings * teamSize))
        : 0;
    const completeness = b.meetings > 0 ? b.completenessSum / b.meetings : 0;
    const meetingsNorm = b.meetings / maxMeetings;

    const composite =
      Math.round(
        (0.4 * meetingsNorm + 0.3 * attendanceRate + 0.3 * completeness) * 1000,
      ) / 10;

    teams.push({
      teamId: b.teamId,
      teamName: b.teamName,
      meetingsHeld: b.meetings,
      averageAttendees:
        b.meetings > 0
          ? Math.round((b.attendeesSum / b.meetings) * 10) / 10
          : 0,
      attendanceRate: Math.round(attendanceRate * 1000) / 10,
      completenessScore: Math.round(completeness * 1000) / 10,
      compositeScore: composite,
      firstSubmission: b.firstSubmission,
      source: "forum",
    });
  }

  teams.sort((a, b) => {
    if (b.compositeScore !== a.compositeScore)
      return b.compositeScore - a.compositeScore;
    if (b.meetingsHeld !== a.meetingsHeld)
      return b.meetingsHeld - a.meetingsHeld;
    if (b.attendanceRate !== a.attendanceRate)
      return b.attendanceRate - a.attendanceRate;
    const tA = a.firstSubmission ? new Date(a.firstSubmission).getTime() : 0;
    const tB = b.firstSubmission ? new Date(b.firstSubmission).getTime() : 0;
    if (tA !== tB) return tA - tB;
    return a.teamName.localeCompare(b.teamName);
  });

  return teams.map((t, i) => ({ ...t, rank: i + 1 }));
};

// ─── Super Admin Reference: Teams Side-by-Side Workspace ───
const getSuperAdminTeamReference = async ({ from, to }) => {
  const [teams, forumBoard, dailyReports, leaderEvals, existingTeamEvals] =
    await Promise.all([
      Team.find({ isSplit: { $ne: true } })
        .populate("leader", "name email")
        .select("name department leader members")
        .sort({ name: 1 })
        .lean(),
      computeForumTeamBoard({ from, to }),
      DailyReport.find({ date: { $gte: from, $lt: to } })
        .populate("createdBy", "team")
        .select("team grandTotal createdBy")
        .lean(),
      Evaluation.find({ createdAt: { $gte: from, $lt: to } })
        .select("team teamName totalScores submittedTo createdAt")
        .lean(),
      TeamEvaluation.find({ periodFrom: from, periodTo: to }).lean(),
    ]);

  const forumById = new Map(
    forumBoard.filter((f) => f.teamId).map((f) => [f.teamId, f]),
  );
  const forumByName = new Map(
    forumBoard.map((f) => [normalizeName(f.teamName), f]),
  );

  // Daily reports per team
  const reportStatsByTeam = new Map();
  for (const r of dailyReports) {
    const tid = (r.team || r.createdBy?.team)?.toString();
    if (!tid) continue;
    if (!reportStatsByTeam.has(tid)) {
      reportStatsByTeam.set(tid, { count: 0, servicesLogged: 0 });
    }
    const stat = reportStatsByTeam.get(tid);
    stat.count += 1;
    stat.servicesLogged += Number(r.grandTotal) || 0;
  }

  // Leader internal evaluations per team (reference only — NOT used for rankings)
  const evalStatsById = new Map();
  const evalStatsByName = new Map();
  const recordEvalForMap = (map, key, ev) => {
    if (!map.has(key)) {
      map.set(key, {
        evalCount: 0,
        passedCount: 0,
        memberScores: [],
        bestMember: null,
        bestScore: -1,
      });
    }
    const bucket = map.get(key);
    bucket.evalCount += 1;
    if (ev.submittedTo === "superadmin") bucket.passedCount += 1;
    for (const ts of ev.totalScores || []) {
      const val = Number(ts?.total);
      if (!Number.isFinite(val)) continue;
      bucket.memberScores.push(val);
      if (val > bucket.bestScore) {
        bucket.bestScore = val;
        bucket.bestMember = ts?.name || null;
      }
    }
  };
  for (const ev of leaderEvals) {
    if (ev.team) recordEvalForMap(evalStatsById, ev.team.toString(), ev);
    if (ev.teamName)
      recordEvalForMap(evalStatsByName, normalizeName(ev.teamName), ev);
  }

  const existingById = new Map(
    existingTeamEvals.map((e) => [e.team.toString(), e]),
  );

  const items = teams.map((team) => {
    const tid = team._id.toString();
    const normName = normalizeName(team.name);
    const forum = forumById.get(tid) || forumByName.get(normName) || null;
    const reports = reportStatsByTeam.get(tid) || {
      count: 0,
      servicesLogged: 0,
    };
    const internal =
      evalStatsById.get(tid) || evalStatsByName.get(normName) || null;

    const internalAvg =
      internal && internal.memberScores.length > 0
        ? round1(
            internal.memberScores.reduce((a, b) => a + b, 0) /
              internal.memberScores.length,
          )
        : null;

    const existing = existingById.get(tid) || null;

    return {
      teamId: tid,
      teamName: team.name,
      department: team.department || "",
      leaderName: team.leader?.name || null,
      memberCount: Array.isArray(team.members) ? team.members.length : 0,
      reference: {
        dailyReportsCount: reports.count,
        servicesLoggedTotal: reports.servicesLogged,
        forumMeetingsHeld: forum?.meetingsHeld || 0,
        forumAttendanceRate: forum?.attendanceRate ?? 0,
        forumCompletenessScore: forum?.completenessScore ?? 0,
        forumCompositeScore: forum?.compositeScore ?? 0,
        internalEvalCount: internal?.evalCount || 0,
        passedToSuperAdminCount: internal?.passedCount || 0,
        internalAvgScore: internalAvg,
        bestInternalMember: internal?.bestMember || null,
        bestInternalScore:
          internal && internal.bestScore >= 0 ? internal.bestScore : null,
      },
      evaluation: existing
        ? {
            id: existing._id.toString(),
            scoringMode: existing.scoringMode,
            criteriaScores: existing.criteriaScores,
            totalScore: existing.totalScore,
            remarks: existing.remarks || "",
            status: existing.status,
            evaluatedByName: existing.evaluatedByName || "",
            evaluatedAt: existing.evaluatedAt,
          }
        : null,
    };
  });

  return {
    criteria: TEAM_EVAL_CRITERIA,
    teams: items,
  };
};

// ─── Super Admin Reference: Individuals Workspace ─────────
const getSuperAdminIndividualReference = async ({ from, to }) => {
  const [users, dailyReports, meetings, leaderEvals, existingIndEvals] =
    await Promise.all([
      User.find({ role: { $ne: "superadmin" } })
        .populate("team", "name department isSplit")
        .select("_id name email role position team")
        .sort({ name: 1 })
        .lean(),
      DailyReport.aggregate([
        { $match: { date: { $gte: from, $lt: to } } },
        {
          $group: {
            _id: "$createdBy",
            reportsCount: { $sum: 1 },
            servicesLogged: { $sum: { $ifNull: ["$grandTotal", 0] } },
          },
        },
      ]),
      Meeting.find({
        date: { $gte: from, $lt: to },
        status: { $nin: ["expired", "locked"] },
      })
        .select("present createdBy createdByName")
        .lean(),
      Evaluation.find({ createdAt: { $gte: from, $lt: to } })
        .select("team teamName totalScores")
        .lean(),
      IndividualEvaluation.find({ periodFrom: from, periodTo: to }).lean(),
    ]);

  const reportByUserId = new Map(
    dailyReports
      .filter((r) => r._id)
      .map((r) => [
        r._id.toString(),
        { reportsCount: r.reportsCount, servicesLogged: r.servicesLogged },
      ]),
  );

  const attendedByName = new Map();
  const ledByUserId = new Map();
  for (const m of meetings) {
    if (m.createdBy) {
      const uid = m.createdBy.toString();
      ledByUserId.set(uid, (ledByUserId.get(uid) || 0) + 1);
    }
    for (const pName of m.present || []) {
      const key = normalizeName(pName);
      if (key) attendedByName.set(key, (attendedByName.get(key) || 0) + 1);
    }
  }

  // Internal leader scores indexed by teamId+name and fallback name-only
  const internalByTeamAndName = new Map();
  const internalByName = new Map();
  const pushInternal = (map, key, val) => {
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(val);
  };
  for (const ev of leaderEvals) {
    const tid = ev.team ? ev.team.toString() : "";
    for (const ts of ev.totalScores || []) {
      const nKey = normalizeName(ts?.name);
      if (!nKey) continue;
      const val = Number(ts?.total);
      if (!Number.isFinite(val)) continue;
      if (tid) pushInternal(internalByTeamAndName, `${tid}:${nKey}`, val);
      pushInternal(internalByName, nKey, val);
    }
  }

  const existingByUserId = new Map(
    existingIndEvals.map((e) => [e.user.toString(), e]),
  );

  const people = users.map((u) => {
    const uid = u._id.toString();
    const tid = u.team?._id ? u.team._id.toString() : "";
    const nKey = normalizeName(u.name);
    const rep = reportByUserId.get(uid) || {
      reportsCount: 0,
      servicesLogged: 0,
    };
    const internalArr =
      (tid && internalByTeamAndName.get(`${tid}:${nKey}`)) ||
      internalByName.get(nKey) ||
      [];
    const internalAvg =
      internalArr.length > 0
        ? round1(internalArr.reduce((a, b) => a + b, 0) / internalArr.length)
        : null;

    const existing = existingByUserId.get(uid) || null;

    return {
      userId: uid,
      name: u.name,
      role: u.role,
      position: u.position || "",
      teamId: tid || null,
      teamName: u.team?.name || "Unassigned",
      reference: {
        dailyReportsCount: rep.reportsCount,
        servicesLoggedTotal: rep.servicesLogged,
        meetingsAttended: attendedByName.get(nKey) || 0,
        meetingsLed: ledByUserId.get(uid) || 0,
        internalAvgScore: internalAvg,
        internalEvalCount: internalArr.length,
      },
      evaluation: existing
        ? {
            id: existing._id.toString(),
            score: existing.score,
            badge: existing.badge || "",
            remarks: existing.remarks || "",
            status: existing.status,
            evaluatedByName: existing.evaluatedByName || "",
            evaluatedAt: existing.evaluatedAt,
          }
        : null,
    };
  });

  return { people };
};

// ─── Super Admin Write Operations ──────────────────────────
const upsertSuperAdminTeamEvaluations = async ({
  from,
  to,
  evaluations,
  status = "published",
  evaluator,
}) => {
  const cleanStatus = status === "draft" ? "draft" : "published";
  const teamIds = [
    ...new Set(evaluations.map((e) => e.teamId).filter(Boolean)),
  ];
  const validObjectIds = teamIds.filter((id) =>
    mongoose.Types.ObjectId.isValid(id),
  );
  const teamDocs = await Team.find({ _id: { $in: validObjectIds } })
    .select("_id name department")
    .lean();
  const teamById = new Map(teamDocs.map((t) => [t._id.toString(), t]));

  const ops = [];
  for (const item of evaluations) {
    const teamDoc = teamById.get(String(item.teamId));
    if (!teamDoc) continue;

    const scoringMode = item.scoringMode === "direct" ? "direct" : "criteria";
    let criteriaScores = {
      serviceDelivery: 0,
      workDiscipline: 0,
      qualityExecution: 0,
      teamworkCollaboration: 0,
      innovationAccountability: 0,
    };
    let totalScore = 0;

    if (scoringMode === "criteria") {
      const clamped = clampCriteriaScores(item.criteriaScores || {});
      criteriaScores = clamped.criteriaScores;
      totalScore = clamped.totalScore;
    } else {
      const raw = Number(item.totalScore);
      if (!Number.isFinite(raw)) continue;
      totalScore = Math.max(0, Math.min(100, round1(raw)));
    }

    ops.push({
      updateOne: {
        filter: {
          team: teamDoc._id,
          periodFrom: from,
          periodTo: to,
        },
        update: {
          $set: {
            team: teamDoc._id,
            teamName: teamDoc.name,
            department: teamDoc.department || "",
            periodFrom: from,
            periodTo: to,
            scoringMode,
            criteriaScores,
            totalScore,
            remarks: String(item.remarks || "").trim().slice(0, 1000),
            status: cleanStatus,
            evaluatedBy: evaluator._id,
            evaluatedByName: evaluator.name || evaluator.email || "Super Admin",
            evaluatedAt: new Date(),
          },
        },
        upsert: true,
      },
    });
  }

  if (ops.length === 0) {
    throw new Error("No valid team evaluations provided.");
  }

  await TeamEvaluation.bulkWrite(ops);
  return ops.length;
};

const deleteSuperAdminTeamEvaluation = async ({ teamId, from, to }) => {
  if (!mongoose.Types.ObjectId.isValid(teamId)) {
    throw new Error("Invalid teamId");
  }
  const result = await TeamEvaluation.findOneAndDelete({
    team: teamId,
    periodFrom: from,
    periodTo: to,
  });
  return result;
};

const upsertSuperAdminIndividualEvaluations = async ({
  from,
  to,
  evaluations,
  status = "published",
  evaluator,
}) => {
  const cleanStatus = status === "draft" ? "draft" : "published";
  const userIds = [
    ...new Set(evaluations.map((e) => e.userId).filter(Boolean)),
  ].filter((id) => mongoose.Types.ObjectId.isValid(id));

  const userDocs = await User.find({ _id: { $in: userIds } })
    .populate("team", "name")
    .select("_id name team")
    .lean();
  const userById = new Map(userDocs.map((u) => [u._id.toString(), u]));

  const ops = [];
  for (const item of evaluations) {
    const userDoc = userById.get(String(item.userId));
    if (!userDoc) continue;

    const rawScore = Number(item.score);
    if (!Number.isFinite(rawScore)) continue;
    const boundedScore = Math.max(0, Math.min(100, round1(rawScore)));

    ops.push({
      updateOne: {
        filter: {
          user: userDoc._id,
          periodFrom: from,
          periodTo: to,
        },
        update: {
          $set: {
            user: userDoc._id,
            userName: userDoc.name,
            team: userDoc.team?._id || null,
            teamName: userDoc.team?.name || "",
            periodFrom: from,
            periodTo: to,
            score: boundedScore,
            badge: String(item.badge || "").trim().slice(0, 60),
            remarks: String(item.remarks || "").trim().slice(0, 1000),
            status: cleanStatus,
            evaluatedBy: evaluator._id,
            evaluatedByName: evaluator.name || evaluator.email || "Super Admin",
            evaluatedAt: new Date(),
          },
        },
        upsert: true,
      },
    });
  }

  if (ops.length === 0) {
    throw new Error("No valid individual evaluations provided.");
  }

  await IndividualEvaluation.bulkWrite(ops);
  return ops.length;
};

const deleteSuperAdminIndividualEvaluation = async ({ userId, from, to }) => {
  if (!mongoose.Types.ObjectId.isValid(userId)) {
    throw new Error("Invalid userId");
  }
  const result = await IndividualEvaluation.findOneAndDelete({
    user: userId,
    periodFrom: from,
    periodTo: to,
  });
  return result;
};

// ─── Self-service summary ──────────────────────────────────
const computeMySummary = async ({ userId, from, to }) => {
  const user = await User.findById(userId)
    .populate("team", "name")
    .select("name team")
    .lean();
  if (!user) return null;

  const userTeamId = user.team?._id ? user.team._id.toString() : null;
  let teamName = user.team?.name || null;

  // 1. Internal team evaluations (for personal progress & intra-team rank)
  const myEvals = await Evaluation.find({
    createdAt: { $gte: from, $lt: to },
    "totalScores.name": user.name,
  })
    .select("totalScores teamName")
    .lean();

  const myScores = [];
  for (const ev of myEvals) {
    const row = (ev.totalScores || []).find((r) => r.name === user.name);
    if (row) myScores.push(Number(row.total) || 0);
  }
  const myAverage =
    myScores.length > 0
      ? round1(myScores.reduce((a, b) => a + b, 0) / myScores.length)
      : null;
  const myBest = myScores.length > 0 ? Math.max(...myScores) : null;

  let intraTeamRank = null;
  let intraTeamSize = null;
  if (userTeamId || teamName) {
    const groups = await computeIntraTeamMemberBoard({
      from,
      to,
      teamId: userTeamId,
      teamName,
    });
    const myGroup = groups[0];
    if (myGroup) {
      intraTeamSize = myGroup.members.length;
      const found = myGroup.members.find(
        (m) => normalizeName(m.name) === normalizeName(user.name),
      );
      if (found) intraTeamRank = found.teamRank;
    }
  }

  // 2. Official Super Admin individual score (if published)
  const officialPersonBoard = await computeSuperAdminPersonBoard({ from, to });
  const myOfficial = officialPersonBoard.find(
    (p) =>
      p.userId === user._id.toString() ||
      normalizeName(p.name) === normalizeName(user.name),
  );

  // 3. Forum participation
  const meetingsWithMe = await Meeting.find({
    date: { $gte: from, $lt: to },
    $or: [{ present: user.name }, { createdByName: user.name }],
  })
    .select("present createdByName")
    .lean();

  const forumMeetingsAttended = meetingsWithMe.length;
  const forumMeetingsLed = meetingsWithMe.filter(
    (m) => m.createdByName === user.name,
  ).length;

  // 4. Official Super Admin team standing (never biased leader average!)
  let teamRank = null;
  let teamBoardSize = null;
  let teamAverageScore = null;
  let teamRemarks = null;

  if (userTeamId) {
    const board = await computeSuperAdminTeamBoard({ from, to });
    teamBoardSize = board.length;
    const idx = board.findIndex((t) => t.teamId === userTeamId);
    if (idx !== -1) {
      teamRank = idx + 1;
      teamName = board[idx].teamName || teamName;
      teamAverageScore = board[idx].officialScore;
      teamRemarks = board[idx].remarks || null;
    }
  }

  return {
    user: {
      id: user._id.toString(),
      name: user.name,
      teamId: userTeamId,
      teamName,
    },
    official: myOfficial
      ? {
          score: myOfficial.officialScore,
          rank: myOfficial.rank,
          boardSize: officialPersonBoard.length,
          badge: myOfficial.badge || "",
          remarks: myOfficial.remarks || "",
          evaluatedByName: myOfficial.evaluatedByName || "Super Admin",
        }
      : null,
    evaluation: {
      averageScore: myAverage,
      bestScore: myBest,
      evaluationCount: myScores.length,
      intraTeamRank,
      intraTeamSize,
    },
    forum: {
      meetingsAttended: forumMeetingsAttended,
      meetingsLed: forumMeetingsLed,
    },
    team: {
      rank: teamRank,
      boardSize: teamBoardSize,
      averageScore: teamAverageScore,
      remarks: teamRemarks,
      pendingSuperAdmin: Boolean(userTeamId && teamRank === null),
    },
  };
};

module.exports = {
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
};
