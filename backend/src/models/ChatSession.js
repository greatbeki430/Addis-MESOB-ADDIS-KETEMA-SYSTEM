// backend/src/models/ChatSession.js
// Stores chatbot conversation history per user.

const mongoose = require("mongoose");

const messageSchema = new mongoose.Schema({
  role: {
    type: String,
    enum: ["user", "assistant", "system"],
    required: true,
  },
  content: {
    type: String,
    required: true,
  },

  // Supports existing GitHub conversation records.
  timestamp: {
    type: Date,
    default: Date.now,
  },

  // Supports the newer chatbot implementation.
  createdAt: {
    type: Date,
    default: Date.now,
  },

  // Feedback is stored directly as "up", "down", or null.
  feedback: {
    type: String,
    enum: ["up", "down", null],
    default: null,
  },
});

const chatSessionSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    messages: {
      type: [messageSchema],
      default: [],
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    language: {
      type: String,
      enum: ["am", "en", "om"],
      default: "am",
    },
    lastActivity: {
      type: Date,
      default: Date.now,
    },
  },
  { timestamps: true },
);

// Only one active session per user.
chatSessionSchema.index(
  { user: 1 },
  {
    unique: true,
    partialFilterExpression: { isActive: true },
  },
);

// Automatically expire inactive sessions after 90 days.
chatSessionSchema.index(
  { updatedAt: 1 },
  {
    expireAfterSeconds: 90 * 24 * 60 * 60,
    partialFilterExpression: { isActive: false },
  },
);

// Keep lastActivity updated and limit document size.
chatSessionSchema.pre("save", function (next) {
  this.lastActivity = new Date();

  const MAX_MESSAGES = 200;

  if (this.messages.length > MAX_MESSAGES) {
    this.messages = this.messages.slice(-MAX_MESSAGES);
  }

  next();
});

module.exports =
  mongoose.models.ChatSession ||
  mongoose.model("ChatSession", chatSessionSchema);
