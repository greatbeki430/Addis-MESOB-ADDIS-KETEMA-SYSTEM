// backend/src/routes/chatbotRoutes.js

const express = require("express");
const router = express.Router();
const { protect, anyRole } = require("../middleware/auth");
const {
  sendMessage,
  getChatHistory,
  clearChatSession,
  listSessions,
  switchSession,
  rateMessage,
} = require("../controllers/chatbotController");

// ✅ POST /api/chatbot/message    — send a message, get AI reply
router.post("/message", protect, anyRole, sendMessage);

// ✅ GET  /api/chatbot/history    — get current session history
router.get("/history", protect, anyRole, getChatHistory);

// ✅ DELETE /api/chatbot/clear    — clear the session
router.delete("/clear", protect, anyRole, clearChatSession);

router.get("/sessions", protect, anyRole, listSessions);
router.post("/sessions/:id/activate", protect, anyRole, switchSession);
router.post("/feedback", protect, anyRole, rateMessage);

module.exports = router;
