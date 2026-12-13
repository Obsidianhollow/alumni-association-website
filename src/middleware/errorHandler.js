
const errorHandler = (err, req, res, next) => {
  // If response has already started, delegate to Express
  if (res.headersSent) {
    return next(err);
  }

  let statusCode = 500;
  let message = "Internal Server Error";

  // Custom API errors
  if (
    Number.isInteger(err.statusCode) &&
    err.statusCode >= 400 &&
    err.statusCode <= 599
  ) {
    statusCode = err.statusCode;
    message = err.message || "Request failed.";
  }

  // MongoDB validation errors
  else if (err.name === "ValidationError") {
    statusCode = 400;
    message = "Invalid data provided.";
  }

  // MongoDB invalid ObjectId errors
  else if (err.name === "CastError") {
    statusCode = 400;
    message = "Invalid resource identifier.";
  }

  // MongoDB duplicate key errors
  else if (err.code === 11000) {
    statusCode = 409;
    message = "A record with this information already exists.";
  }

  // Log internal errors on the server
  if (statusCode === 500) {
    console.error("Internal Server Error:", err);
  }

  // Prevent caching of error responses
  res.set("Cache-Control", "no-store");

  return res.status(statusCode).json({
    success: false,
    message,
  });
};

export default errorHandler;
