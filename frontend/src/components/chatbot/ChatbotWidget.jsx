// frontend/src/components/chatbot/ChatbotWidget.jsx
// MESOB Assistant — 2026 upgrade
// 3D orb launcher · glassmorphism panel · live-data answers · voice input
// message actions (copy / regenerate / feedback) · session manager ·
// follow-up chips · safe markdown · data cards

import { useState, useEffect, useRef, useCallback } from "react";
import { createPortal } from "react-dom";
import { useAuth } from "../../hooks/useAuth";
import { chatbotAPI, aiAPI } from "../../services/api";
import { C, F, shadows } from "../../styles/theme";
import ChatMarkdown from "./ChatMarkdown";
import AIOrb from "./AIOrb";
import { getAIErrorMessage } from "../../utils/aiErrors";
import {
  FiMessageSquare,
  FiTool,
  FiHelpCircle,
  FiX,
  FiHome,
  FiFileText,
  FiStar,
  FiUsers,
  FiFolder,
  FiCopy,
  FiAlertCircle,
  FiBook,
  FiInfo,
  FiGlobe,
  FiSend,
  FiSearch,
  FiClock,
  FiRefreshCw,
  FiMic,
  FiMicOff,
  FiThumbsUp,
  FiThumbsDown,
  FiList,
  FiVolume2,
  FiPause,
  FiPlay,
  FiSquare,
  FiChevronLeft,
} from "react-icons/fi";
// ─── Session preview formatter ────────────────────────────────
const cleanSessionPreview = (text = "") => {
  return text
    .replace(/^#{1,6}\s*/gm, "")
    .replace(/\*\*(.*?)\*\*/g, "$1")
    .replace(/__(.*?)__/g, "$1")
    .replace(/`{1,3}([^`]+)`{1,3}/g, "$1")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, "$1")
    .replace(/^\s*[-*+]\s+/gm, "")
    .replace(/^\s*\d+\.\s+/gm, "")
    .replace(/^\s*>\s?/gm, "")
    .replace(/\s+/g, " ")
    .trim();
};

// ─── Glass panel style ────────────────────────────────────────
const glass = {
  background: "rgba(255,255,255,0.88)",
  backdropFilter: "blur(20px) saturate(1.4)",
  WebkitBackdropFilter: "blur(20px) saturate(1.4)",
  border: `1px solid ${C.border}`,
};

const getSpeechMessageId = (msg) =>
  msg.sessionId && Number.isInteger(msg._serverIndex)
    ? `${msg.sessionId}:${msg._serverIndex}`
    : `${msg.timestamp || ""}:${msg.content}`;
// ─── Message bubble ───────────────────────────────────────────
const ChatMessage = ({
  msg,
  onAction,
  isLast,
  speakingMessageId,
  isSpeechPaused,
}) => {
  const isUser = msg.role === "user";
  const isSystem = msg.role === "system";

  if (isSystem)
    return (
      <div style={{ textAlign: "center", margin: "6px 0" }}>
        <span
          style={{
            fontSize: 11,
            color: C.muted,
            background: C.bg,
            padding: "2px 10px",
            borderRadius: 99,
          }}
        >
          {msg.content}
        </span>
      </div>
    );

  return (
    <div
      className="cm-msg"
      style={{
        display: "flex",
        justifyContent: isUser ? "flex-end" : "flex-start",
        marginBottom: 10,
        gap: 8,
        alignItems: "flex-start",
      }}
    >
      {!isUser && (
        <div
          style={{
            width: 28,
            height: 28,
            flexShrink: 0,
            borderRadius: "50%",
            background: `linear-gradient(135deg, ${C.primary}, ${C.light})`,
            display: "grid",
            placeItems: "center",
            color: "#fff",
            boxShadow: `0 2px 8px ${C.primary}55`,
          }}
        >
          <FiMessageSquare size={14} />
        </div>
      )}
      <div style={{ maxWidth: "82%", minWidth: 0 }}>
        <div
          style={{
            padding: "10px 14px",
            borderRadius: isUser ? "18px 18px 4px 18px" : "4px 18px 18px 18px",
            background: isUser
              ? `linear-gradient(135deg, ${C.primary}, ${C.light})`
              : "rgba(255,255,255,0.95)",
            border: isUser ? "none" : `1px solid ${C.border}`,
            color: isUser ? "#fff" : "#1E293B",
            fontSize: 13,
            lineHeight: 1.55,
            boxShadow: isUser ? `0 2px 10px ${C.primary}44` : shadows.sm,
            wordBreak: "break-word",
          }}
        >
          {isUser ? msg.content : <ChatMarkdown content={msg.content} />}
          {/* data card: structured stats the backend may attach */}
          {msg.data?.stats && (
            <div
              style={{
                marginTop: 8,
                display: "flex",
                gap: 8,
                flexWrap: "wrap",
                background: C.bg,
                borderRadius: 8,
                padding: 10,
              }}
            >
              {msg.data.stats.map((s, i) => (
                <div key={i} style={{ textAlign: "center", minWidth: 60 }}>
                  <div
                    style={{ fontWeight: 800, fontSize: 16, color: C.primary }}
                  >
                    {s.value}
                  </div>
                  <div
                    style={{
                      fontSize: 10,
                      color: C.muted,
                      textTransform: "uppercase",
                    }}
                  >
                    {s.label}
                  </div>
                </div>
              ))}
            </div>
          )}
          {msg.timestamp && (
            <div
              style={{
                fontSize: 10,
                opacity: 0.65,
                marginTop: 6,
                display: "flex",
                alignItems: "center",
                gap: 4,
                justifyContent: isUser ? "flex-end" : "flex-start",
              }}
            >
              <FiClock size={10} />
              {new Date(msg.timestamp).toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit",
              })}
            </div>
          )}
        </div>

        {/* actions under assistant messages */}
        {!isUser && (
          <div
            className="cm-actions"
            style={{
              display: isLast ? "flex" : undefined,
              gap: 10,
              marginTop: 4,
              marginLeft: 4,
            }}
          >
            <IconAction
              icon={<FiCopy size={12} />}
              label="Copy"
              onClick={() => navigator.clipboard?.writeText(msg.content)}
            />
            <IconAction
              icon={<FiRefreshCw size={12} />}
              label="Regenerate"
              onClick={() => onAction?.("regenerate", msg)}
              hidden={!isLast}
            />
            {speakingMessageId === getSpeechMessageId(msg) ? (
              <>
                {isSpeechPaused ? (
                  <IconAction
                    icon={<FiPlay size={12} />}
                    label="Resume"
                    onClick={() => onAction?.("resume", msg)}
                  />
                ) : (
                  <IconAction
                    icon={<FiPause size={12} />}
                    label="Pause"
                    onClick={() => onAction?.("pause", msg)}
                  />
                )}

                <IconAction
                  icon={<FiSquare size={11} />}
                  label="Stop"
                  onClick={() => onAction?.("stop", msg)}
                />
              </>
            ) : (
              <IconAction
                icon={<FiVolume2 size={12} />}
                label="Listen"
                onClick={() => onAction?.("speak", msg)}
              />
            )}
            {msg.sessionId && Number.isInteger(msg._serverIndex) && (
              <>
                <IconAction
                  icon={
                    msg.feedback === "up" ? (
                      <FiThumbsUp size={12} color={C.primary} />
                    ) : (
                      <FiThumbsUp size={12} />
                    )
                  }
                  label=""
                  onClick={() =>
                    onAction?.("feedback", {
                      msg,
                      value: msg.feedback === "up" ? null : "up",
                    })
                  }
                />
                <IconAction
                  icon={
                    msg.feedback === "down" ? (
                      <FiThumbsDown size={12} color="#DC2626" />
                    ) : (
                      <FiThumbsDown size={12} />
                    )
                  }
                  label=""
                  onClick={() =>
                    onAction?.("feedback", {
                      msg,
                      value: msg.feedback === "down" ? null : "down",
                    })
                  }
                />
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

const IconAction = ({ icon, label, onClick, hidden }) => {
  const [hover, setHover] = useState(false);
  if (hidden) return null;
  return (
    <button
      onClick={onClick}
      style={{
        background: "none",
        border: "none",
        cursor: "pointer",
        display: "inline-flex",
        alignItems: "center",
        gap: 3,
        fontSize: 10.5,
        color: hover ? C.primary : C.muted,
        padding: "2px 4px",
        borderRadius: 6,
        fontFamily: F.sans,
        transition: "color 0.15s",
      }}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
    >
      {icon} {label}
    </button>
  );
};

// ─── Chip ─────────────────────────────────────────────────────
const QuickChip = ({ label, icon, onClick }) => {
  const [hover, setHover] = useState(false);
  return (
    <button
      onClick={onClick}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      style={{
        background: hover ? C.primary : "#fff",
        color: hover ? "#fff" : C.primary,
        border: `1px solid ${C.border}`,
        borderRadius: 99,
        padding: "5px 12px",
        fontSize: 12,
        cursor: "pointer",
        whiteSpace: "nowrap",
        display: "inline-flex",
        alignItems: "center",
        gap: 5,
        fontFamily: F.sans,
        fontWeight: 500,
        boxShadow: hover ? `0 2px 10px ${C.primary}44` : "none",
        transition: "all 0.2s",
      }}
    >
      {icon} {label}
    </button>
  );
};

// ─── Main ─────────────────────────────────────────────────────
export default function ChatbotWidget() {
  const [isOpen, setIsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState("chat");
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [sessionLoaded, setSessionLoaded] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [followUps, setFollowUps] = useState([]);
  const [sessions, setSessions] = useState(null); // null = not loaded
  const [listening, setListening] = useState(false);
  // Text-to-speech playback state
  const [speakingMessageId, setSpeakingMessageId] = useState(null);
  const [isSpeechPaused, setIsSpeechPaused] = useState(false);

  const speechRef = useRef(null);

  const [toolMode, setToolMode] = useState(null);
  const [toolInput, setToolInput] = useState("");
  const [toolResult, setToolResult] = useState(null);
  const [toolLoading, setToolLoading] = useState(false);
  const [translateTarget, setTranslateTarget] = useState("am");

  const messagesEndRef = useRef(null);
  const inputRef = useRef(null);
  const recogRef = useRef(null);
  const { user } = useAuth();

  // ─── History ───────────────────────────────────────────────
  useEffect(() => {
    let mounted = true;
    if (isOpen && !sessionLoaded && user) {
      chatbotAPI
        .getHistory()
        .then((res) => {
          if (!mounted) return;
          const messageOffset = res.data.messageOffset || 0;
          const sessionId = res.data.sessionId;

          const msgs = (res.data.messages || []).map((m, index) => ({
            ...m,
            sessionId,
            _serverIndex: messageOffset + index,
            timestamp: m.timestamp || m.createdAt || new Date(),
          }));
          setMessages(
            msgs.length
              ? msgs
              : [
                  {
                    role: "assistant",
                    content:
                      `Hello ${user?.name || ""}! 👋 I'm your MESOB Assistant.\n\n` +
                      `ሰላም ${user?.name || ""}! 🌟 የ MESOB ረዳትዎ ነኝ።\n\n` +
                      "I'm connected to live system data — ask me about your team's performance, " +
                      "your daily reports, evaluations, or any CRRSA service. Try the mic to talk!",
                    timestamp: new Date(),
                  },
                ],
          );
          setSessionLoaded(true);
        })
        .catch(() => {
          if (mounted) setSessionLoaded(true);
        });
    }
    return () => {
      mounted = false;
    };
  }, [isOpen, sessionLoaded, user]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isLoading]);

  useEffect(() => {
    if (isOpen) setUnreadCount(0);
  }, [isOpen]);

  useEffect(() => {
    if (isOpen && activeTab === "chat")
      setTimeout(() => inputRef.current?.focus(), 150);
  }, [isOpen, activeTab]);

  // Stop speech playback when the chatbot component unmounts.
  useEffect(() => {
    return () => {
      window.speechSynthesis?.cancel();
      speechRef.current = null;
    };
  }, []);

  // ─── Core send ─────────────────────────────────────────────
  const doSend = useCallback(
    async (text, { regenerate = false, replaceCount = 0 } = {}) => {
      const trimmed = (text || input).trim();
      if (!trimmed || isLoading) return;

      setIsLoading(true);
      setFollowUps([]);
      setInput("");

      setMessages((prev) => {
        if (regenerate)
          return prev.slice(0, Math.max(prev.length - replaceCount, 0));
        return [
          ...prev,
          { role: "user", content: trimmed, timestamp: new Date() },
        ];
      });

      try {
        const res = await chatbotAPI.sendMessage(trimmed);
        const reply = res.data.reply;
        setMessages((prev) => [
          ...prev,
          {
            role: "assistant",
            content: reply,
            data: res.data.data || null,
            sessionId: res.data.sessionId,
            _serverIndex: res.data.assistantMessageIndex,
            timestamp: new Date(),
          },
        ]);
        setFollowUps(res.data.followUps || []);
        if (!isOpen) setUnreadCount((c) => c + 1);
      } catch (err) {
        setMessages((prev) => [
          ...prev,
          {
            role: "assistant",
            content: `⚠️ ${getAIErrorMessage(err, "Message")}\n\nለምላሽ ችግር አጋጥሟል። እባክዎ እንደገና ይሞክሩ።`,
            timestamp: new Date(),
          },
        ]);
      } finally {
        setIsLoading(false);
      }
    },
    [input, isLoading, isOpen],
  );

  const handleKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      doSend();
    }
  };

  // ─── Message actions ───────────────────────────────────────
  const handleAction = useCallback(
    (type, payload) => {
      if (type === "speak") {
        if (!("speechSynthesis" in window)) return;

        // Stop any previous reading before starting a new one.
        window.speechSynthesis.cancel();

        const utter = new SpeechSynthesisUtterance(
          payload.content.replace(/[#*`|>-]/g, "").slice(0, 600),
        );

        utter.lang = /[\u1200-\u137F]/.test(payload.content)
          ? "am-ET"
          : "en-US";

        // Track the exact utterance currently playing.
        speechRef.current = utter;

        const messageId =
          payload.sessionId && Number.isInteger(payload._serverIndex)
            ? `${payload.sessionId}:${payload._serverIndex}`
            : `${payload.timestamp || ""}:${payload.content}`;

        setSpeakingMessageId(messageId);
        setIsSpeechPaused(false);

        utter.onend = () => {
          if (speechRef.current === utter) {
            speechRef.current = null;
            setSpeakingMessageId(null);
            setIsSpeechPaused(false);
          }
        };

        utter.onerror = () => {
          if (speechRef.current === utter) {
            speechRef.current = null;
            setSpeakingMessageId(null);
            setIsSpeechPaused(false);
          }
        };

        window.speechSynthesis.speak(utter);
        return;
      }

      // Pause the current reading.
      if (type === "pause") {
        if (window.speechSynthesis.speaking) {
          window.speechSynthesis.pause();
          setIsSpeechPaused(true);
        }
        return;
      }

      // Resume a paused reading.
      if (type === "resume") {
        if (window.speechSynthesis.paused) {
          window.speechSynthesis.resume();
          setIsSpeechPaused(false);
        }
        return;
      }

      // Stop reading immediately.
      if (type === "stop") {
        window.speechSynthesis.cancel();
        speechRef.current = null;
        setSpeakingMessageId(null);
        setIsSpeechPaused(false);
        return;
      }
      if (type === "regenerate") {
        const idx = messages.findIndex((m) => m === payload);
        const userMsg = [...messages.slice(0, idx)]
          .reverse()
          .find((m) => m.role === "user");
        if (userMsg)
          doSend(userMsg.content, {
            regenerate: true,
            replaceCount: messages.length - idx,
          });
        return;
      }
      if (type === "feedback") {
        const { msg, value } = payload;

        // Only save feedback for messages that exist in the database.
        if (!msg.sessionId || !Number.isInteger(msg._serverIndex)) {
          console.warn(
            "Cannot submit feedback: message index or session ID is missing.",
          );
          return;
        }

        chatbotAPI
          .rateMessage({
            sessionId: msg.sessionId,
            index: msg._serverIndex,
            feedback: value,
          })
          .then(() => {
            setMessages((prev) =>
              prev.map((m) =>
                m.sessionId === msg.sessionId &&
                m._serverIndex === msg._serverIndex
                  ? { ...m, feedback: value }
                  : m,
              ),
            );
          })
          .catch((err) => {
            console.error(
              "Failed to save chatbot feedback:",
              err.response?.data || err.message,
            );
          });
      }
    },
    [messages, doSend],
  );

  // ─── Voice input (Web Speech API) ──────────────────────────
  const toggleVoice = () => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      setMessages((prev) => [
        ...prev,
        {
          role: "system",
          content: "Voice input is not supported in this browser",
          timestamp: new Date(),
        },
      ]);
      return;
    }
    if (listening) {
      recogRef.current?.stop();
      setListening(false);
      return;
    }
    const recog = new SR();
    recog.lang = /[\u1200-\u137F]/.test(input) ? "am-ET" : "en-US";
    recog.interimResults = false;
    recog.maxAlternatives = 1;
    recog.onresult = (e) => {
      const said = e.results[0][0].transcript;
      setInput((prev) => (prev ? `${prev} ${said}` : said));
    };
    recog.onend = () => setListening(false);
    recog.onerror = () => setListening(false);
    recogRef.current = recog;
    recog.start();
    setListening(true);
  };

  // ─── Clear ─────────────────────────────────────────────────
  const clearChat = async () => {
    await chatbotAPI.clearSession().catch(() => {});
    setMessages([
      { role: "system", content: "Chat cleared", timestamp: new Date() },
      {
        role: "assistant",
        content:
          "New session started. How can I help you?\n\nአዲስ ውይይት ተጀምሯል። ምን ልረዳዎ?",
        timestamp: new Date(),
      },
    ]);
    setFollowUps([]);
    setSessions(null);
  };

  // ─── Sessions manager ──────────────────────────────────────
  const loadSessions = useCallback(() => {
    chatbotAPI
      .getSessions()
      .then((res) => setSessions(res.data.sessions || []))
      .catch(() => setSessions([]));
  }, []);

  useEffect(() => {
    if (activeTab === "sessions" && !sessions) loadSessions();
  }, [activeTab, sessions, loadSessions]);

  const switchSession = async (selectedSessionId) => {
    try {
      await chatbotAPI.switchSession(selectedSessionId);

      setMessages([]);
      setSessionLoaded(false);
      setActiveTab("chat");
    } catch (err) {
      console.error(
        "Failed to switch chatbot session:",
        err.response?.data || err.message,
      );
    }
  };

  // ─── Role-aware quick actions ──────────────────────────────
  const isAdmin = ["admin", "superadmin"].includes(user?.role);
  const quickActions = [
    {
      label: "My team this week",
      icon: <FiUsers size={13} />,
      msg: "How has my team performed this week? Give me numbers and one recommendation.",
    },
    {
      label: "Daily report help",
      icon: <FiFileText size={13} />,
      msg: "How do I fill out a Daily Report? Step by step.",
    },
    {
      label: "Evaluation criteria",
      icon: <FiStar size={13} />,
      msg: "Explain the 5 evaluation criteria and how scoring works.",
    },
    {
      label: "Find a service",
      icon: <FiSearch size={13} />,
      msg: "A citizen needs a birth certificate for their child. Which services apply and where do they go?",
    },
    ...(isAdmin
      ? [
          {
            label: "System overview",
            icon: <FiHome size={13} />,
            msg: "Give me an executive overview of system activity right now.",
          },
          {
            label: "Vault search tips",
            icon: <FiFolder size={13} />,
            msg: "How does the Document Vault search work, and what metadata does AI extract?",
          },
        ]
      : []),
  ];

  // ─── Tools tab (unchanged endpoints) ───────────────────────
  const handleTool = async () => {
    if (!toolInput.trim()) return;
    setToolLoading(true);
    setToolResult(null);
    try {
      let data;
      if (toolMode === "complaint")
        data = (await aiAPI.categorizeComplaint(toolInput)).data;
      else if (toolMode === "translate")
        data = (await aiAPI.translate(toolInput, translateTarget)).data
          .translation;
      else data = (await aiAPI.getServiceRecommendations(toolInput)).data;
      setToolResult({ type: toolMode, data });
    } catch (err) {
      setToolResult({ type: "error", data: getAIErrorMessage(err, "Tool") });
    } finally {
      setToolLoading(false);
    }
  };

  const buttonSize = 52;

  return (
    <>
      {/* ═══ 3D Orb launcher — rendered outside parent stacking contexts ═══ */}
      {createPortal(
        <div
          onClick={() => setIsOpen((o) => !o)}
          role="button"
          aria-label="Open MESOB Assistant"
          style={{
            position: "fixed",
            bottom: "clamp(80px, 12vh, 100px)",
            right: "clamp(12px, 2vw, 20px)",
            width: buttonSize,
            height: buttonSize,
            zIndex: 1102,
            transition: "transform 0.25s cubic-bezier(0.34,1.56,0.64,1)",
            transform: isOpen ? "scale(0.92)" : "scale(1)",
          }}
          onMouseEnter={(e) =>
            (e.currentTarget.style.transform = isOpen
              ? "scale(0.92)"
              : "scale(1.12)")
          }
          onMouseLeave={(e) =>
            (e.currentTarget.style.transform = isOpen
              ? "scale(0.92)"
              : "scale(1)")
          }
        >
          <AIOrb
            size={buttonSize}
            loading={isLoading && !isOpen}
            unread={unreadCount}
          />
          {isOpen && (
            <div
              style={{
                position: "absolute",
                inset: 0,
                display: "grid",
                placeItems: "center",
                color: C.dark,
                fontSize: 22,
                pointerEvents: "none",
              }}
            >
              <FiX />
            </div>
          )}
        </div>,
        document.body,
      )}

      {/* ═══ Panel ═══ */}
      {isOpen && (
        <div
          className="chatbot-panel"
          style={{
            position: "fixed",
            bottom: "clamp(92px, 14vh, 120px)",
            right: "clamp(12px, 2vw, 20px)",
            width: 420,
            maxWidth: "calc(100vw - 24px)",
            height: 580,
            maxHeight: "calc(100vh - 130px)",
            ...glass,
            borderRadius: 22,
            boxShadow:
              "0 24px 80px rgba(13,26,94,0.28), 0 0 0 1px rgba(255,255,255,0.4) inset",
            display: "flex",
            flexDirection: "column",
            overflow: "hidden",
            zIndex: 1100,
            animation: "panelIn 0.35s cubic-bezier(0.34,1.4,0.64,1)",
          }}
        >
          {/* Header */}
          <div
            style={{
              background: `linear-gradient(135deg, ${C.primary}, ${C.dark})`,
              padding: "14px 16px 10px",
              color: "#fff",
              flexShrink: 0,
              position: "relative",
              overflow: "hidden",
            }}
          >
            <div
              style={{
                position: "absolute",
                top: -40,
                right: -30,
                width: 130,
                height: 130,
                borderRadius: "50%",
                background: `radial-gradient(circle, ${C.gold}33, transparent 70%)`,
                pointerEvents: "none",
              }}
            />
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <div
                  style={{
                    width: 38,
                    height: 38,
                    borderRadius: "50%",
                    background: `linear-gradient(135deg, ${C.gold}, ${C.goldLight})`,
                    display: "grid",
                    placeItems: "center",
                    color: C.dark,
                    boxShadow: `0 0 16px ${C.gold}88`,
                  }}
                >
                  <FiMessageSquare size={18} />
                </div>
                <div>
                  <div style={{ fontWeight: 800, fontSize: 14.5 }}>
                    MESOB Assistant
                  </div>
                  <div
                    style={{
                      fontSize: 11,
                      opacity: 0.85,
                      display: "flex",
                      alignItems: "center",
                      gap: 5,
                    }}
                  >
                    <span
                      style={{
                        width: 7,
                        height: 7,
                        borderRadius: "50%",
                        background: "#4ADE80",
                        display: "inline-block",
                        boxShadow: "0 0 6px #4ADE80",
                      }}
                    />
                    Live data connected · አማርኛ & English
                  </div>
                </div>
              </div>
              <button
                onClick={clearChat}
                title="Clear chat"
                style={{
                  background: "rgba(255,255,255,0.18)",
                  border: "none",
                  borderRadius: 8,
                  color: "#fff",
                  padding: "5px 10px",
                  cursor: "pointer",
                  fontSize: 11,
                  fontFamily: F.sans,
                }}
              >
                Clear
              </button>
            </div>

            {/* Tabs */}
            <div
              style={{
                display: "flex",
                gap: 4,
                marginTop: 10,
                background: "rgba(255,255,255,0.12)",
                borderRadius: 10,
                padding: 3,
              }}
            >
              {[
                {
                  key: "chat",
                  label: "Chat",
                  icon: <FiMessageSquare size={13} />,
                },
                { key: "tools", label: "Tools", icon: <FiTool size={13} /> },
                {
                  key: "sessions",
                  label: "Sessions",
                  icon: <FiList size={13} />,
                },
                {
                  key: "help",
                  label: "Help",
                  icon: <FiHelpCircle size={13} />,
                },
              ].map((t) => (
                <button
                  key={t.key}
                  onClick={() => setActiveTab(t.key)}
                  style={{
                    flex: 1,
                    padding: "6px 4px",
                    background:
                      activeTab === t.key
                        ? "rgba(255,255,255,0.28)"
                        : "transparent",
                    color:
                      activeTab === t.key ? "#fff" : "rgba(255,255,255,0.75)",
                    border: "none",
                    borderRadius: 8,
                    fontSize: 11,
                    fontWeight: activeTab === t.key ? 700 : 400,
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 3,
                    fontFamily: F.sans,
                    transition: "all 0.2s",
                  }}
                >
                  {t.icon} {t.label}
                </button>
              ))}
            </div>
          </div>

          {/* ─── CHAT ─── */}
          {activeTab === "chat" && (
            <>
              <div style={{ flex: 1, overflowY: "auto", padding: 12 }}>
                {messages.map((msg, i) => (
                  <ChatMessage
                    key={i}
                    msg={msg}
                    onAction={handleAction}
                    isLast={i === messages.length - 1 && !isLoading}
                    speakingMessageId={speakingMessageId}
                    isSpeechPaused={isSpeechPaused}
                  />
                ))}
                {isLoading && (
                  <div
                    style={{
                      display: "flex",
                      gap: 8,
                      marginBottom: 8,
                      alignItems: "center",
                    }}
                  >
                    <div
                      style={{
                        width: 28,
                        height: 28,
                        borderRadius: "50%",
                        background: `linear-gradient(135deg, ${C.primary}, ${C.light})`,
                        display: "grid",
                        placeItems: "center",
                        color: "#fff",
                      }}
                    >
                      <FiMessageSquare size={13} />
                    </div>
                    <div
                      style={{
                        ...glass,
                        borderRadius: "4px 18px 18px 18px",
                        padding: "10px 16px",
                        border: `1px solid ${C.border}`,
                      }}
                    >
                      <div style={{ display: "flex", gap: 4 }}>
                        {[0, 1, 2].map((i) => (
                          <div
                            key={i}
                            style={{
                              width: 6,
                              height: 6,
                              background: C.primary,
                              borderRadius: "50%",
                              animation: `orbBounce 1.2s ${i * 0.15}s ease-in-out infinite`,
                            }}
                          />
                        ))}
                      </div>
                    </div>
                  </div>
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Follow-ups / quick actions */}
              {(followUps.length > 0 || messages.length <= 1) && (
                <div
                  style={{
                    padding: "6px 10px",
                    display: "flex",
                    flexWrap: "wrap",
                    gap: 6,
                    flexShrink: 0,
                    borderTop: `1px solid ${C.border}66`,
                  }}
                >
                  {(followUps.length
                    ? followUps
                    : quickActions.map((q) => q.msg)
                  ).length > 0 &&
                    (followUps.length ? followUps : quickActions).map((f, i) =>
                      typeof f === "string" ? (
                        <QuickChip
                          key={i}
                          label={f.length > 34 ? `${f.slice(0, 34)}…` : f}
                          icon={<FiInfo size={12} />}
                          onClick={() => doSend(f)}
                        />
                      ) : (
                        <QuickChip
                          key={i}
                          label={f.label}
                          icon={f.icon}
                          onClick={() => doSend(f.msg)}
                        />
                      ),
                    )}
                </div>
              )}

              {/* Input */}
              <div
                style={{
                  padding: "8px 10px 10px",
                  display: "flex",
                  gap: 6,
                  alignItems: "flex-end",
                  flexShrink: 0,
                }}
              >
                <button
                  onClick={toggleVoice}
                  title="Voice input"
                  style={{
                    width: 38,
                    height: 38,
                    borderRadius: 12,
                    border: `1px solid ${C.border}`,
                    background: listening ? "#FEE2E2" : "#fff",
                    color: listening ? "#DC2626" : C.primary,
                    cursor: "pointer",
                    display: "grid",
                    placeItems: "center",
                    animation: listening ? "orbPulse 1.2s infinite" : "none",
                  }}
                >
                  {listening ? <FiMicOff size={16} /> : <FiMic size={16} />}
                </button>
                <textarea
                  ref={inputRef}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder={
                    listening
                      ? "Listening… ይሰማል…"
                      : "Ask anything… / ማንኛውንም ጥያቄ ይጠይቁ…"
                  }
                  rows={1}
                  disabled={isLoading}
                  style={{
                    flex: 1,
                    border: `1.5px solid ${C.border}`,
                    borderRadius: 12,
                    padding: "9px 12px",
                    fontSize: 13,
                    resize: "none",
                    outline: "none",
                    fontFamily: F.sans,
                    maxHeight: 90,
                    background: "#fff",
                  }}
                />
                <button
                  onClick={() => doSend()}
                  disabled={isLoading || !input.trim()}
                  style={{
                    width: 38,
                    height: 38,
                    borderRadius: 12,
                    border: "none",
                    background:
                      input.trim() && !isLoading
                        ? `linear-gradient(135deg, ${C.primary}, ${C.light})`
                        : C.border,
                    color: "#fff",
                    cursor: "pointer",
                    display: "grid",
                    placeItems: "center",
                    boxShadow:
                      input.trim() && !isLoading
                        ? `0 3px 12px ${C.primary}55`
                        : "none",
                    transition: "all 0.2s",
                  }}
                >
                  <FiSend size={16} />
                </button>
              </div>
            </>
          )}

          {/* ─── TOOLS ─── */}
          {activeTab === "tools" && (
            <div
              style={{
                flex: 1,
                overflowY: "auto",
                padding: 14,
                display: "flex",
                flexDirection: "column",
                gap: 12,
              }}
            >
              <div style={{ display: "flex", gap: 6 }}>
                {[
                  {
                    key: "complaint",
                    icon: <FiAlertCircle size={15} />,
                    label: "Complaint",
                  },
                  {
                    key: "translate",
                    icon: <FiGlobe size={15} />,
                    label: "Translate",
                  },
                  {
                    key: "services",
                    icon: <FiSearch size={15} />,
                    label: "Find Service",
                  },
                ].map((t) => (
                  <button
                    key={t.key}
                    onClick={() => {
                      setToolMode(t.key);
                      setToolInput("");
                      setToolResult(null);
                    }}
                    style={{
                      flex: 1,
                      padding: 8,
                      background: toolMode === t.key ? C.primary : "#fff",
                      color: toolMode === t.key ? "#fff" : C.muted,
                      border: `1px solid ${toolMode === t.key ? C.primary : C.border}`,
                      borderRadius: 10,
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: "pointer",
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "center",
                      gap: 3,
                      fontFamily: F.sans,
                      transition: "all 0.2s",
                    }}
                  >
                    {t.icon}
                    {t.label}
                  </button>
                ))}
              </div>

              {toolMode === "translate" && (
                <div style={{ display: "flex", gap: 6 }}>
                  {["am", "en"].map((lang) => (
                    <button
                      key={lang}
                      onClick={() => setTranslateTarget(lang)}
                      style={{
                        flex: 1,
                        padding: 6,
                        background:
                          translateTarget === lang ? C.primary : "#fff",
                        color: translateTarget === lang ? "#fff" : C.muted,
                        border: `1px solid ${C.border}`,
                        borderRadius: 8,
                        fontSize: 12,
                        cursor: "pointer",
                        fontWeight: 600,
                        fontFamily: F.sans,
                      }}
                    >
                      → {lang === "am" ? "Amharic አማርኛ" : "English"}
                    </button>
                  ))}
                </div>
              )}

              {toolMode && (
                <>
                  <textarea
                    value={toolInput}
                    onChange={(e) => setToolInput(e.target.value)}
                    placeholder={
                      toolMode === "complaint"
                        ? "Paste citizen complaint here…"
                        : toolMode === "translate"
                          ? "Enter text to translate…"
                          : "Describe what the citizen needs…"
                    }
                    rows={4}
                    style={{
                      border: `1.5px solid ${C.border}`,
                      borderRadius: 10,
                      padding: 10,
                      fontSize: 13,
                      resize: "none",
                      outline: "none",
                      fontFamily: F.sans,
                    }}
                  />
                  <button
                    onClick={handleTool}
                    disabled={toolLoading || !toolInput.trim()}
                    style={{
                      background:
                        toolLoading || !toolInput.trim() ? C.border : C.primary,
                      color: "#fff",
                      border: "none",
                      borderRadius: 10,
                      padding: 10,
                      fontSize: 13,
                      fontWeight: 700,
                      cursor: "pointer",
                      fontFamily: F.sans,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 6,
                    }}
                  >
                    {toolMode === "complaint"
                      ? "Analyze Complaint"
                      : toolMode === "translate"
                        ? "Translate"
                        : "Find Services"}
                  </button>

                  {toolResult && toolResult.type === "error" && (
                    <div
                      style={{
                        background: "#FEF2F2",
                        border: "1px solid #FECACA",
                        borderRadius: 8,
                        padding: 12,
                        fontSize: 12.5,
                        color: "#B91C1C",
                      }}
                    >
                      {toolResult.data}
                    </div>
                  )}
                  {toolResult?.type === "translation" && (
                    <div
                      style={{
                        background: "#F0FDF4",
                        border: "1px solid #86EFAC",
                        borderRadius: 8,
                        padding: 12,
                      }}
                    >
                      <div
                        style={{
                          fontSize: 11,
                          fontWeight: 700,
                          color: "#15803D",
                          marginBottom: 6,
                        }}
                      >
                        ✓ Translation
                      </div>
                      <p style={{ fontSize: 14, margin: 0, lineHeight: 1.6 }}>
                        {toolResult.data}
                      </p>
                      <button
                        onClick={() =>
                          navigator.clipboard?.writeText(toolResult.data)
                        }
                        style={{
                          marginTop: 8,
                          background: "none",
                          border: "1px solid #86EFAC",
                          borderRadius: 6,
                          padding: "3px 10px",
                          fontSize: 11,
                          color: "#15803D",
                          cursor: "pointer",
                        }}
                      >
                        <FiCopy size={11} /> Copy
                      </button>
                    </div>
                  )}
                  {toolResult?.type === "complaint" && (
                    <div
                      style={{
                        background: "#fff",
                        border: `1px solid ${C.border}`,
                        borderRadius: 8,
                        padding: 12,
                        fontSize: 12.5,
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          gap: 6,
                          marginBottom: 8,
                          flexWrap: "wrap",
                        }}
                      >
                        <span
                          style={{
                            background:
                              toolResult.data.severity === "high"
                                ? "#FEE2E2"
                                : toolResult.data.severity === "medium"
                                  ? "#FEF9C3"
                                  : "#F0FDF4",
                            color:
                              toolResult.data.severity === "high"
                                ? "#B91C1C"
                                : toolResult.data.severity === "medium"
                                  ? "#854D0E"
                                  : "#15803D",
                            padding: "2px 10px",
                            borderRadius: 99,
                            fontSize: 11,
                            fontWeight: 700,
                          }}
                        >
                          {toolResult.data.severity?.toUpperCase()}
                        </span>
                        <span
                          style={{
                            background: C.bg,
                            color: C.primary,
                            padding: "2px 10px",
                            borderRadius: 99,
                            fontSize: 11,
                          }}
                        >
                          {toolResult.data.category?.replace(/_/g, " ")}
                        </span>
                      </div>
                      <p
                        style={{
                          color: C.muted,
                          lineHeight: 1.5,
                          margin: "0 0 6px",
                        }}
                      >
                        {toolResult.data.suggestedResponse}
                      </p>
                      <p style={{ color: C.muted, margin: "0 0 6px" }}>
                        {toolResult.data.actionRequired}
                      </p>
                      <div style={{ fontSize: 11, color: C.muted }}>
                        Est. resolution:{" "}
                        {toolResult.data.estimatedResolutionDays} day(s)
                      </div>
                    </div>
                  )}
                  {toolResult?.type === "services" && (
                    <div
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: 8,
                      }}
                    >
                      {toolResult.data.summary && (
                        <p
                          style={{
                            fontSize: 12.5,
                            color: C.muted,
                            margin: 0,
                            fontStyle: "italic",
                          }}
                        >
                          {toolResult.data.summary}
                        </p>
                      )}
                      {(toolResult.data.recommendations || []).map((rec, i) => (
                        <div
                          key={i}
                          style={{
                            background: "#fff",
                            border: `1px solid ${C.border}`,
                            borderRadius: 8,
                            padding: 10,
                          }}
                        >
                          <div
                            style={{
                              fontWeight: 700,
                              fontSize: 13,
                              color: C.dark,
                            }}
                          >
                            {rec.serviceName}
                          </div>
                          <div style={{ fontSize: 11, color: C.muted }}>
                            {rec.department}
                          </div>
                          <div style={{ fontSize: 12, color: "#475569" }}>
                            {rec.reason}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}

              {!toolMode && (
                <div
                  style={{ textAlign: "center", color: C.muted, padding: 24 }}
                >
                  <FiTool
                    size={30}
                    style={{
                      margin: "0 auto 8px",
                      display: "block",
                      opacity: 0.5,
                    }}
                  />
                  <p style={{ fontSize: 13, margin: 0 }}>Select a tool above</p>
                </div>
              )}
            </div>
          )}

          {/* ─── SESSIONS ─── */}
          {activeTab === "sessions" && (
            <div style={{ flex: 1, overflowY: "auto", padding: 14 }}>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginBottom: 10,
                }}
              >
                <span
                  style={{
                    fontWeight: 700,
                    fontSize: 13,
                    color: C.dark,
                    display: "flex",
                    gap: 6,
                    alignItems: "center",
                  }}
                >
                  <FiList size={15} /> Past sessions
                  <span
                    style={{
                      fontSize: 10,
                      fontWeight: 700,
                      color: C.primary,
                      background: `${C.primary}14`,
                      padding: "3px 8px",
                      borderRadius: 20,
                      marginLeft: 3,
                    }}
                  >
                    {sessions === null ? "…" : sessions.length}
                  </span>
                </span>
                <FiRefreshCw
                  size={14}
                  style={{ cursor: "pointer", color: C.primary }}
                  onClick={loadSessions}
                />
              </div>
              {sessions === null ? (
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    justifyContent: "center",
                    padding: "55px 20px",
                    gap: 12,
                  }}
                >
                  <FiRefreshCw
                    size={25}
                    color={C.primary}
                    style={{ animation: "spin 1s linear infinite" }}
                  />

                  <span
                    style={{
                      fontSize: 12,
                      color: C.muted,
                      fontWeight: 500,
                    }}
                  >
                    Loading your conversations…
                  </span>
                </div>
              ) : sessions.length === 0 ? (
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    justifyContent: "center",
                    textAlign: "center",
                    padding: "55px 20px",
                    color: C.muted,
                  }}
                >
                  <div
                    style={{
                      width: 64,
                      height: 64,
                      borderRadius: 20,
                      background: `${C.primary}12`,
                      display: "grid",
                      placeItems: "center",
                      marginBottom: 16,
                    }}
                  >
                    <FiMessageSquare size={28} color={C.primary} />
                  </div>

                  <div
                    style={{
                      fontSize: 14,
                      fontWeight: 700,
                      color: C.dark,
                      marginBottom: 6,
                    }}
                  >
                    No conversations yet
                  </div>

                  <div
                    style={{
                      fontSize: 12,
                      lineHeight: 1.6,
                      maxWidth: 230,
                    }}
                  >
                    Your previous conversations will appear here. Start chatting
                    with MESOB Assistant to build your conversation history.
                  </div>
                </div>
              ) : (
                sessions.map((s) => (
                  <div
                    key={s._id}
                    onClick={() => switchSession(s._id)}
                    onMouseEnter={(e) => {
                      if (!s.isActive) {
                        e.currentTarget.style.transform = "translateY(-2px)";
                        e.currentTarget.style.boxShadow =
                          "0 6px 16px rgba(15,23,42,0.09)";
                        e.currentTarget.style.borderColor = C.primary;
                      }
                    }}
                    onMouseLeave={(e) => {
                      if (!s.isActive) {
                        e.currentTarget.style.transform = "translateY(0)";
                        e.currentTarget.style.boxShadow =
                          "0 2px 7px rgba(15,23,42,0.04)";
                        e.currentTarget.style.borderColor = C.border;
                      }
                    }}
                    style={{
                      padding: "14px 14px",
                      borderRadius: 14,
                      marginBottom: 10,
                      cursor: "pointer",
                      background: s.isActive
                        ? `linear-gradient(135deg, ${C.bg}, #FFFFFF)`
                        : "#FFFFFF",
                      border: `1px solid ${s.isActive ? C.primary : C.border}`,
                      borderLeft: `4px solid ${s.isActive ? C.primary : "transparent"}`,
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 12,
                      boxShadow: s.isActive
                        ? `0 4px 14px ${C.primary}18`
                        : "0 2px 7px rgba(15,23,42,0.04)",
                      transition: "all 0.2s ease",
                    }}
                  >
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 7,
                          marginBottom: 6,
                        }}
                      >
                        <div
                          style={{
                            fontSize: 13,
                            fontWeight: s.isActive ? 700 : 600,
                            color: C.dark,
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                            flex: 1,
                          }}
                        >
                          {cleanSessionPreview(s.preview) || "New conversation"}
                        </div>

                        {s.isActive && (
                          <span
                            style={{
                              fontSize: 9,
                              fontWeight: 700,
                              color: C.primary,
                              background: `${C.primary}14`,
                              padding: "3px 7px",
                              borderRadius: 20,
                              whiteSpace: "nowrap",
                            }}
                          >
                            ACTIVE
                          </span>
                        )}
                      </div>

                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          flexWrap: "wrap",
                          gap: 8,
                          fontSize: 10.5,
                          color: C.muted,
                        }}
                      >
                        <span
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 4,
                          }}
                        >
                          <FiClock size={11} />
                          {new Date(s.updatedAt).toLocaleString()}
                        </span>

                        <span
                          style={{
                            background: C.bg,
                            padding: "2px 7px",
                            borderRadius: 20,
                            fontWeight: 600,
                          }}
                        >
                          {s.messageCount} messages
                        </span>
                      </div>
                    </div>
                    <FiChevronLeft
                      size={14}
                      style={{ transform: "rotate(180deg)", color: C.muted }}
                    />
                  </div>
                ))
              )}
            </div>
          )}

          {/* ─── HELP ─── */}
          {activeTab === "help" && (
            <div style={{ flex: 1, overflowY: "auto", padding: 14 }}>
              <h4
                style={{
                  margin: "0 0 12px",
                  fontSize: 14,
                  color: C.dark,
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                }}
              >
                <FiBook size={17} /> Quick Reference
              </h4>
              {[
                {
                  icon: <FiHome size={16} />,
                  title: "Dashboard (/dashboard)",
                  desc: "Stats, AI digest, department charts",
                },
                {
                  icon: <FiFileText size={16} />,
                  title: "Daily Report (/report)",
                  desc: "Log daily services. Leaders and above only.",
                },
                {
                  icon: <FiStar size={16} />,
                  title: "Evaluation (/evaluation)",
                  desc: "Score on 5 criteria. Export signed PDF.",
                },
                {
                  icon: <FiUsers size={16} />,
                  title: "Peer Forum (/forum)",
                  desc: "Attendance, topics, agreements. AI minutes.",
                },
                {
                  icon: <FiFolder size={16} />,
                  title: "Document Vault (/documents)",
                  desc: "Upload CRRSA documents, AI metadata, search",
                },
                {
                  icon: <FiGlobe size={16} />,
                  title: "Voice",
                  desc: "Tap the mic and speak — Amharic or English",
                },
              ].map((item, i) => (
                <div
                  key={i}
                  style={{
                    padding: "10px 0",
                    borderBottom: `1px solid ${C.border}55`,
                    display: "flex",
                    gap: 10,
                  }}
                >
                  <span style={{ color: C.primary, marginTop: 1 }}>
                    {item.icon}
                  </span>
                  <div>
                    <div
                      style={{ fontWeight: 700, fontSize: 13, color: C.dark }}
                    >
                      {item.title}
                    </div>
                    <div style={{ fontSize: 12, color: C.muted, marginTop: 2 }}>
                      {item.desc}
                    </div>
                  </div>
                </div>
              ))}
              <div
                style={{
                  marginTop: 12,
                  background: C.bg,
                  borderRadius: 8,
                  padding: "10px 12px",
                  fontSize: 12,
                  color: C.dark,
                  lineHeight: 1.6,
                }}
              >
                <FiInfo
                  size={13}
                  style={{ marginRight: 6, verticalAlign: "-2px" }}
                />
                I read live data: your team's reports, evaluations, and
                notifications. Try "How did my team do this week?" in Amharic
                too.
              </div>
            </div>
          )}
        </div>
      )}

      <style>{`
        @keyframes orbBounce {
          0%, 80%, 100% { transform: translateY(0); opacity: 0.4; }
          40% { transform: translateY(-6px); opacity: 1; }
        }
        @keyframes orbPulse {
          0%, 100% { box-shadow: 0 0 0 0 rgba(220,38,38,0.4); }
          50% { box-shadow: 0 0 0 8px rgba(220,38,38,0); }
        }
        @keyframes orbBreathe {
          0%, 100% { transform: scale(1); }
          50% { transform: scale(1.06); }
        }
        @keyframes panelIn {
          from { opacity: 0; transform: translateY(24px) scale(0.96); }
          to { opacity: 1; transform: translateY(0) scale(1); }
        }
        @keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
        .cm-msg .cm-actions { display: flex; opacity: 0; transition: opacity 0.2s; }
        .cm-msg:hover .cm-actions, .cm-msg .cm-actions[style*="flex"] { opacity: 1; }
        @media (max-width: 480px) {
          .chatbot-panel { width: calc(100vw - 16px) !important; height: calc(100vh - 120px) !important; bottom: 80px !important; right: 8px !important; }
        }
        @media (prefers-reduced-motion: reduce) {
          *, *::before, *::after { animation-duration: 0.01ms !important; transition-duration: 0.01ms !important; }
        }
      `}</style>
    </>
  );
}
