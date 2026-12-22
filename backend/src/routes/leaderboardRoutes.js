// backend/src/routes/leaderboardRoutes.js
// All routes require authentication. Role-based redaction happens inside
// leaderboardController.js, and Super Admin scoring routes are strictly
// guarded by `superAdmin` middleware.

const express = require("express");
const router = express.Router();
const { protect, anyRole, superAdmin } = require("../middleware/auth");
const {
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
} = require("../controllers/leaderboardController");

router.use(protect, anyRole);

// Public-to-everyone: current month's top team from Super Admin evaluations.
router.get("/celebration", getCelebration);

// Self-service: caller's own official + internal scores and team position.
router.get("/me", getMyPerformance);

// Team board: Super Admin official rankings (default) or Forum participation.
router.get("/teams", getTeamLeaderboard);

// People board: Super Admin official org-wide rankings or intra-team rankings.
router.get("/people", getPersonLeaderboard);

// Super Admin-only evaluation & reference routes
router.get("/superadmin/teams", superAdmin, getSuperAdminTeamScoringData);
router.post("/superadmin/teams", superAdmin, saveSuperAdminTeamEvaluations);
router.delete(
  "/superadmin/teams/:teamId",
  superAdmin,
  removeSuperAdminTeamEvaluation,
);

router.get("/superadmin/people", superAdmin, getSuperAdminPeopleScoringData);
router.post(
  "/superadmin/people",
  superAdmin,
  saveSuperAdminIndividualEvaluations,
);
router.delete(
  "/superadmin/people/:userId",
  superAdmin,
  removeSuperAdminIndividualEvaluation,
);

module.exports = router;
