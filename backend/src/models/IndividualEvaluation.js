// backend/src/models/IndividualEvaluation.js
// Official org-wide individual score & recognition assigned by the Super Admin.
// Prevents team-leader scoring bias from distorting organization-wide People rankings.

const mongoose = require("mongoose");

const individualEvaluationSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    userName: {
      type: String,
      required: true,
      trim: true,
    },
    team: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Team",
      default: null,
    },
    teamName: {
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
    score: {
      type: Number,
      required: true,
      min: 0,
      max: 100,
    },
    badge: {
      type: String,
      default: "",
      trim: true,
      maxlength: 60,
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

individualEvaluationSchema.index(
  { user: 1, periodFrom: 1, periodTo: 1 },
  { unique: true },
);
individualEvaluationSchema.index({ periodFrom: 1, periodTo: 1, status: 1 });

module.exports = mongoose.model(
  "IndividualEvaluation",
  individualEvaluationSchema,
);
