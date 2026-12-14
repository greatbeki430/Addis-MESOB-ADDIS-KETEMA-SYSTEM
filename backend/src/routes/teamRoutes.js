// backend/src/routes/teamRoutes.js
const express = require("express");
const {
  createTeam,
  getTeams,
  getMyTeams,
  getTeamById,
  updateTeam,
  deleteTeam,
  splitTeam,
  mergeTeam,
} = require("../controllers/teamController");
const {
  protect,
  anyRole,
  leaderOrAdmin,
  adminOrSuperAdmin,
} = require("../middleware/auth");

const router = express.Router();

router.use(protect);

// Read access for any authenticated user (only name/email/photo are
// returned). Creating, editing, and deleting stays admin/superadmin.
router.get("/", anyRole, getTeams);

// Peer Forum team list. MUST stay above "/:id".
router.get("/my", leaderOrAdmin, getMyTeams);
router.get("/:id", anyRole, getTeamById);

router.post("/", adminOrSuperAdmin, createTeam);
router.put("/:id", adminOrSuperAdmin, updateTeam);
router.delete("/:id", adminOrSuperAdmin, deleteTeam);

// Split into two sub-teams / merge back
router.post("/:id/split", adminOrSuperAdmin, splitTeam);
router.delete("/:id/split", adminOrSuperAdmin, mergeTeam);

module.exports = router;
