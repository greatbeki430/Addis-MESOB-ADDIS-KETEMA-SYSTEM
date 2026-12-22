// backend/src/models/TeamEvaluation.js
// Official inter-team evaluation scored exclusively by the Super Admin.
// Determines Team Leaderboard rankings and "Best Team of the Month" without
// bias from team-leader self/member inflation.

const mongoose = require("mongoose");

const teamEvaluationSchema = new mongoose.Schema(
  {
    team: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Team",
      required: true,
    },
    teamName: {
      type: String,
      required: true,
      trim: true,
    },
    department: {
      type: String,
      default: "",
      trim: true,
    },
    periodFrom: {
      type: Date,
      required: true,
    },
    periodTo: {
      type: Date,
      required: true,
    },
    scoringMode: {
      type: String,
      enum: ["criteria", "direct"],
      default: "criteria",
    },
    criteriaScores: {
      serviceDelivery: { type: Number, min: 0, max: 25, default: 0 },
      workDiscipline: { type: Number, min: 0, max: 20, default: 0 },
      qualityExecution: { type: Number, min: 0, max: 25, default: 0 },
      teamworkCollaboration: { type: Number, min: 0, max: 15, default: 0 },
      innovationAccountability: { type: Number, min: 0, max: 15, default: 0 },
    },
    totalScore: {
      type: Number,
      required: true,
      min: 0,
      max: 100,
    },
    remarks: {
      type: String,
      default: "",
      trim: true,
      maxlength: 1000,
    },
    status: {
      type: String,
      enum: ["draft", "published"],
      default: "published",
    },
    evaluatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    evaluatedByName: {
      type: String,
      default: "",
      trim: true,
    },
    evaluatedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { timestamps: true },
);

teamEvaluationSchema.index(
  { team: 1, periodFrom: 1, periodTo: 1 },
  { unique: true },
);
teamEvaluationSchema.index({ periodFrom: 1, periodTo: 1, status: 1 });

module.exports = mongoose.model("TeamEvaluation", teamEvaluationSchema);
