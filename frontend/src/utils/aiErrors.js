//frontend/src/utils/aiErrors.js
// Normalizes AI backend errors into a human-readable message.
// Matches codes emitted by backend aiService normalizeAIError().
export const getAIErrorMessage = (err, action = "Request") => {
  const code = err?.response?.data?.code || err?.code;
  const serverMsg = err?.response?.data?.message;
  const status = err?.response?.status;

  if (code === "AI_AUTH_ERROR" || status === 401 || status === 403)
    return "Authentication error with the AI service. Please refresh the page and log in again.";
  if (code === "AI_RATE_LIMIT" || status === 429)
    return "The AI service is temporarily busy. Wait a moment and try again.";
  if (code === "AI_TIMEOUT")
    return "The AI service took too long to respond. Please try again.";
  if (code === "AI_MODEL_NOT_FOUND" || status === 503)
    return (
      serverMsg || "AI service unavailable. Contact your system administrator."
    );
  if (code === "AI_NETWORK_ERROR")
    return "Network error connecting to the AI service. Check your connection.";
  if (code === "ALL_PROVIDERS_FAILED")
    return "All AI services are currently unavailable. Please try again later.";
  return serverMsg || `${action} failed. Please try again.`;
};
