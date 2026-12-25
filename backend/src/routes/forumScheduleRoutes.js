// Peer Forum day + agenda rotation start (one shared setting).
const express = require("express");
const mongoose = require("mongoose");
const { protect, adminOrSuperAdmin } = require("../middleware/auth");

const ForumSchedule = mongoose.model(
  "ForumSchedule",
  new mongoose.Schema({
    _id: { type: String, default: "main" },
    meetingDay: { type: Number, min: 0, max: 6, default: 5 }, // 0 = Sunday
    startDate: { type: String, default: "2026-12-21" }, // week of agenda 1
  }),
);

const router = express.Router();
router.use(protect);

router.get("/", async (req, res) => {
  try {
    const doc = await ForumSchedule.findById("main").lean();
    res.json(doc || new ForumSchedule().toObject());
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.put("/", adminOrSuperAdmin, async (req, res) => {
  const { meetingDay, startDate } = req.body;
  if (
    !Number.isInteger(meetingDay) ||
    meetingDay < 0 ||
    meetingDay > 6 ||
    !/^\d{4}-\d{2}-\d{2}$/.test(startDate) ||
    Number.isNaN(Date.parse(startDate))
  ) {
    return res.status(400).json({ message: "Invalid day or date." });
  }
  try {
    const doc = await ForumSchedule.findByIdAndUpdate(
      "main",
      { meetingDay, startDate },
      { new: true, upsert: true },
    );
    res.json(doc);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

module.exports = router;
