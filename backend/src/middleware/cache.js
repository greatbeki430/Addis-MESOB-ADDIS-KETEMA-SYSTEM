// backend/src/middleware/cache.js
// Small in-memory cache for GET responses (single server instance).
const store = new Map();
const MAX_ENTRIES = 500;

const cache = (seconds) => (req, res, next) => {
  if (req.method !== "GET") return next();

  const key = `${req.user?._id || "public"}:${req.originalUrl}`;
  const hit = store.get(key);
  if (hit && hit.expires > Date.now()) return res.json(hit.body);

  const send = res.json.bind(res);
  res.json = (body) => {
    if (res.statusCode === 200) {
      if (store.size >= MAX_ENTRIES) store.clear();
      store.set(key, { body, expires: Date.now() + seconds * 1000 });
    }
    return send(body);
  };
  next();
};

// Empties the cache after any request that may have changed data.
cache.clearOnWrite = (req, res, next) => {
  if (req.method !== "GET") res.on("finish", () => store.clear());
  next();
};

module.exports = cache;
