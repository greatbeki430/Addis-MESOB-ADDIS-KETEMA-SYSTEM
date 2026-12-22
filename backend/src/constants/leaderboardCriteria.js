// backend/src/constants/leaderboardCriteria.js
// Standardized inter-team evaluation criteria scored exclusively by Super Admin.
// Total weight = 100 points.

const TEAM_EVAL_CRITERIA = [
  {
    key: "serviceDelivery",
    maxPoints: 25,
    label: "Service Delivery & Citizen Impact",
  },
  {
    key: "workDiscipline",
    maxPoints: 20,
    label: "Work Discipline, Punctuality & Ethics",
  },
  {
    key: "qualityExecution",
    maxPoints: 25,
    label: "Task Quality, Speed & Target Achievement",
  },
  {
    key: "teamworkCollaboration",
    maxPoints: 15,
    label: "Team Cooperation & Peer Forum Quality",
  },
  {
    key: "innovationAccountability",
    maxPoints: 15,
    label: "Initiative, Innovation & Accountability",
  },
];

const TEAM_CRITERIA_MAP = Object.fromEntries(
  TEAM_EVAL_CRITERIA.map((c) => [c.key, c]),
);

const clampCriteriaScores = (raw = {}) => {
  const cleaned = {};
  let total = 0;
  for (const criterion of TEAM_EVAL_CRITERIA) {
    const num = Number(raw?.[criterion.key]);
    const bounded = Number.isFinite(num)
      ? Math.max(0, Math.min(criterion.maxPoints, Math.round(num * 10) / 10))
      : 0;
    cleaned[criterion.key] = bounded;
    total += bounded;
  }
  return {
    criteriaScores: cleaned,
    totalScore: Math.round(total * 10) / 10,
  };
};

module.exports = {
  TEAM_EVAL_CRITERIA,
  TEAM_CRITERIA_MAP,
  clampCriteriaScores,
};
