// Fixed-window per-IP rate limiter to prevent request floods while supporting live 800ms telemetry streams
function createRateLimiter(options = {}) {
  const windowMs = options.windowMs || 60 * 1000;
  const maxRequests = options.maxRequests || 120;
  const clients = new Map();

  function middleware(req, res, next) {
    const clientIp = req.ip || req.socket?.remoteAddress || "unknown";
    const now = Date.now();
    let record = clients.get(clientIp);

    if (!record || now > record.resetAt) {
      record = { count: 0, resetAt: now + windowMs };
      clients.set(clientIp, record);
    }

    record.count += 1;

    res.setHeader("X-RateLimit-Limit", String(maxRequests));
    res.setHeader("X-RateLimit-Remaining", String(Math.max(0, maxRequests - record.count)));

    if (record.count > maxRequests) {
      return res.status(429).json({
        success: false,
        score: 0,
        triggerAI: false,
        stuckField: "",
        savedValue: "",
        error: "Rate limit exceeded. Please wait a moment before retrying."
      });
    }

    return next();
  }

  middleware.reset = function () {
    clients.clear();
  };

  return middleware;
}

module.exports = { createRateLimiter };
