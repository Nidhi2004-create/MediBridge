function sendSuccess(res, data = null, message = "OK", statusCode = 200, meta = null) {
  const payload = {
    success: true,
    message,
    ...(data !== null ? { data } : {}),
    ...(meta ? { meta } : {})
  };
  return res.status(statusCode).json(payload);
}

function sendPaginated(res, items, total, page, limit, message = "OK") {
  return res.status(200).json({
    success: true,
    message,
    data: items,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit))
    }
  });
}

module.exports = {
  sendSuccess,
  sendPaginated
};
