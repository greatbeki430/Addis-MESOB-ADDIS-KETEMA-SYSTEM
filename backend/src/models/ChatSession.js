// backend/src/models/ChatSession.js
// Stores chatbot conversation history per user

const mongoose = require("mongoose");

const messageSchema = new mongoose.Schema({
  role: { type: String, enum: ["user", "assistant", "system"], required: true },
  content: { type: String, required: true },
  timestamp: { type: Date, default: Date.now },
  // ✅ NEW: Feedback loop for AI responses
  feedback: {
    type: { type: String, enum: ["up", "down"], default: null },
    comment: { type: String, default: "" },
  },
});

const chatSessionSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    messages: [messageSchema],
    isActive: { type: Boolean, default: true },
    lastActivity: { type: Date, default: Date.now },
  },
  { timestamps: true },
);

chatSessionSchema.pre("save", function (next) {
  this.lastActivity = new Date();
  if (this.messages.length > 50) {
    this.messages = this.messages.slice(-50);
  }
  next();
});

module.exports = mongoose.model("ChatSession", chatSessionSchema);
