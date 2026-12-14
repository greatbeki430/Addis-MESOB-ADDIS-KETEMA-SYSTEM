// backend/src/models/Team.js
const mongoose = require("mongoose");

const userRef = { type: mongoose.Schema.Types.ObjectId, ref: "User" };

const teamSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    leader: userRef,
    members: [userRef],
    department: {
      type: String,
      default: "",
      trim: true,
    },
    // ✅ createdBy field to track who created the team
    createdBy: userRef,

    // ─── Split teams ──────────────────────────────
    parentTeam: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Team",
      default: null,
    },
    isSplit: { type: Boolean, default: false }, // true on the general team
    originalLeader: userRef, // restored on merge
    promotedUsers: [userRef], // role restored on merge
  },
  { timestamps: true },
);

module.exports = mongoose.model("Team", teamSchema);
