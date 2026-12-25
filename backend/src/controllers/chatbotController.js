// backend/src/controllers/chatbotController.js
const ChatSession = require("../models/ChatSession");
const DailyReport = require("../models/DailyReport");
const Evaluation = require("../models/Evaluation");
const Notification = require("../models/Notification");
const { handleChatMessage } = require("../services/aiService");

const MAX_STORED_MESSAGES = 100;
const MAX_CONTEXT_MESSAGES = 10;

// ─── Live-data snapshot injected into every prompt ────────────
const buildDataContext = async (user) => {
  try {
    const since = new Date();
    since.setDate(since.getDate() - 7);

    const [recentReports, teamEvaluations, unreadNotifications] =
      await Promise.all([
        DailyReport.find({ createdBy: user._id, date: { $gte: since } })
          .sort({ date: -1 })
          .limit(5)
          .populate("team", "name")
          .select("date grandTotal entries.dept entries.total"),
        Evaluation.find({ team: user.team })
          .sort({ createdAt: -1 })
          .limit(2)
          .select("period scores createdAt"),
        Notification.countDocuments({ user: user._id, isRead: false }),
      ]);

    const lines = [];

    if (recentReports.length) {
      const totals = recentReports.reduce(
        (sum, r) => sum + (r.grandTotal || 0),
        0,
      );
      lines.push(
        `RECENT ACTIVITY (last 7 days): ${recentReports.length} daily reports filed, ${totals} total services logged.`,
      );
      lines.push(
        recentReports
          .map((r) => {
            const top = [...(r.entries || [])].sort(
              (a, b) => (b.total || 0) - (a.total || 0),
            )[0];
            return `  - ${r.date}: ${r.grandTotal} services${top ? `, busiest: ${top.dept} (${top.total})` : ""}`;
          })
          .join("\n"),
      );
    } else {
      lines.push("RECENT ACTIVITY: No daily reports filed in the last 7 days.");
    }

    if (user.team && teamEvaluations.length) {
      const ev = teamEvaluations[0];
      const avg = ev.scores
        ? Math.round(
            ev.scores.reduce((s, m) => s + (m.total || 0), 0) /
              Math.max(ev.scores.length, 1),
          )
        : null;
      lines.push(
        `TEAM EVALUATION (${ev.period || "latest period"}): ${ev.scores?.length || 0} members scored${avg ? `, team average ${avg}/100` : ""}.`,
      );
    }

    if (unreadNotifications > 0) {
      lines.push(
        `NOTIFICATIONS: The user has ${unreadNotifications} unread notifications.`,
      );
    }

    lines.push(
      `USER: ${user.name || "User"} — role: ${user.role || "Employee"}${user.team ? ", assigned to a team" : ", no team"}.`,
    );
    lines.push(
      `Current date: ${new Date().toISOString().split("T")[0]}. Use this data when relevant; do not fabricate numbers beyond it.`,
    );

    return lines.join("\n");
  } catch (err) {
    console.warn("[chatbotController] context build failed:", err.message);
    return "";
  }
};

// ─── POST /api/chatbot/message ────────────────────────────────
const sendMessage = async (req, res) => {
  try {
    const { message, language } = req.body;

    if (!message || typeof message !== "string" || !message.trim()) {
      return res.status(400).json({
        message: "Message text is required",
        code: "MESSAGE_REQUIRED",
      });
    }
    if (message.length > 1000) {
      return res.status(400).json({
        message: "Message too long (max 1000 characters)",
        code: "MESSAGE_TOO_LONG",
      });
    }

    let session = await ChatSession.findOne({
      user: req.user._id,
      isActive: true,
    });
    if (!session) {
      session = new ChatSession({
        user: req.user._id,
        messages: [],
        isActive: true,
      });
    }

    const recentMessages = session.messages
      .slice(-MAX_CONTEXT_MESSAGES)
      .map((m) => ({
        role: m.role,
        content: m.content,
      }));

    const userContext = {
      _id: req.user._id.toString(),
      name: req.user.name || "User",
      role: req.user.role || "Employee",
      team: req.user.team?.toString() || null,
    };

    const dataContext = await buildDataContext(req.user);
    const uiLanguage = ["am", "en", "om"].includes(language) ? language : "am";

    // handleChatMessage resolves to { reply, followUps, data } — never throws.
    // const result = await handleChatMessage(
    //   recentMessages,
    //   message.trim(),
    //   userContext,
    //   dataContext,
    //   uiLanguage,
    // );
    let timer;
    const result = await Promise.race([
      handleChatMessage(
        recentMessages,
        message.trim(),
        userContext,
        dataContext,
        uiLanguage,
      ),
      new Promise((resolve) => {
        timer = setTimeout(
          () =>
            resolve({
              reply: "The AI service is taking too long. Please try again.",
              followUps: [],
              data: null,
            }),
          60000,
        );
      }),
    ]);
    clearTimeout(timer);

    session.messages.push(
      { role: "user", content: message.trim() },
      { role: "assistant", content: result.reply },
    );
    if (session.messages.length > MAX_STORED_MESSAGES) {
      session.messages = session.messages.slice(-MAX_STORED_MESSAGES);
    }
    await session.save();

    res.json({
      reply: result.reply,
      followUps: result.followUps || [],
      data: result.data || null,
      sessionId: session._id,
      assistantMessageIndex: session.messages.length - 1,
      messageCount: session.messages.length,
    });
  } catch (error) {
    console.error(
      "[chatbotController] sendMessage error:",
      error.code || error.message,
    );
    res
      .status(500)
      .json({ message: "Chatbot service error", code: "CHATBOT_ERROR" });
  }
};

// ─── GET /api/chatbot/history ─────────────────────────────────
const getChatHistory = async (req, res) => {
  try {
    const session = await ChatSession.findOne({
      user: req.user._id,
      isActive: true,
    });
    if (!session) {
      return res.json({
        messages: [],
        sessionId: null,
        messageCount: 0,
        isNewSession: true,
      });
    }
    const messageOffset = Math.max(session.messages.length - 30, 0);

    res.json({
      messages: session.messages.slice(-30),
      sessionId: session._id,
      messageOffset,
      messageCount: session.messages.length,
      isNewSession: false,
    });
  } catch (error) {
    console.error("[chatbotController] history error:", error.message);
    res
      .status(500)
      .json({ message: "Could not load chat history", code: "HISTORY_ERROR" });
  }
};

// ─── DELETE /api/chatbot/clear ────────────────────────────────
const clearChatSession = async (req, res) => {
  try {
    await ChatSession.findOneAndUpdate(
      { user: req.user._id, isActive: true },
      { isActive: false },
      { new: true },
    );
    const newSession = new ChatSession({
      user: req.user._id,
      messages: [],
      isActive: true,
    });
    await newSession.save();
    res.json({
      message: "Chat session cleared",
      sessionId: newSession._id,
      isNewSession: true,
    });
  } catch (error) {
    console.error("[chatbotController] clear error:", error.message);
    res
      .status(500)
      .json({ message: "Could not clear chat session", code: "CLEAR_ERROR" });
  }
};

// ─── GET /api/chatbot/sessions — list past sessions ───────────
const listSessions = async (req, res) => {
  try {
    const sessions = await ChatSession.find({ user: req.user._id })
      .sort({ updatedAt: -1 })
      .limit(15)
      .select("isActive updatedAt messages createdAt");
    res.json({
      sessions: sessions.map((s) => ({
        _id: s._id,
        isActive: s.isActive,
        updatedAt: s.updatedAt,
        messageCount: s.messages.length,
        preview: s.messages.length
          ? String(s.messages[s.messages.length - 1].content).slice(0, 60)
          : "(empty)",
      })),
    });
  } catch (error) {
    console.error("[chatbotController] listSessions error:", error.message);
    res
      .status(500)
      .json({ message: "Could not load sessions", code: "SESSIONS_ERROR" });
  }
};

// ─── POST /api/chatbot/sessions/:id/activate — switch session ─
const switchSession = async (req, res) => {
  try {
    const target = await ChatSession.findOne({
      _id: req.params.id,
      user: req.user._id,
    });
    if (!target)
      return res
        .status(404)
        .json({ message: "Session not found", code: "SESSION_NOT_FOUND" });

    await ChatSession.updateMany(
      { user: req.user._id, isActive: true },
      { isActive: false },
    );
    target.isActive = true;
    await target.save();
    res.json({ message: "Session activated", sessionId: target._id });
  } catch (error) {
    console.error("[chatbotController] switchSession error:", error.message);
    res
      .status(500)
      .json({ message: "Could not switch session", code: "SWITCH_ERROR" });
  }
};

// ─── POST /api/chatbot/feedback — rate a message ──────────────
const rateMessage = async (req, res) => {
  try {
    const { sessionId, index, feedback } = req.body;

    if (
      !sessionId ||
      !Number.isInteger(index) ||
      index < 0 ||
      !["up", "down", null].includes(feedback)
    ) {
      return res.status(400).json({
        message: "Invalid sessionId, index, or feedback.",
        code: "BAD_FEEDBACK",
      });
    }
    const session = await ChatSession.findOne({
      _id: sessionId,
      user: req.user._id,
    });
    if (!session || index >= session.messages.length) {
      return res
        .status(404)
        .json({ message: "Message not found", code: "MESSAGE_NOT_FOUND" });
    }
    session.messages[index].feedback = feedback;
    await session.save();
    res.json({ message: "Feedback recorded" });
  } catch (error) {
    console.error("[chatbotController] feedback error:", error.message);
    res
      .status(500)
      .json({ message: "Could not record feedback", code: "FEEDBACK_ERROR" });
  }
};

module.exports = {
  sendMessage,
  getChatHistory,
  clearChatSession,
  listSessions,
  switchSession,
  rateMessage,
};
