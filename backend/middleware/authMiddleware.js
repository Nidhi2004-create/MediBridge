const jwt = require("jsonwebtoken");
const env = require("../config/env");
const User = require("../models/User");
const Patient = require("../models/Patient");
const Doctor = require("../models/Doctor");
const Nurse = require("../models/Nurse");
const ApiError = require("../utils/ApiError");

function signAccessToken(user) {
  return jwt.sign(
    {
      sub: user._id.toString(),
      role: user.role,
      tv: user.tokenVersion,
      type: "access"
    },
    env.JWT_SECRET,
    { expiresIn: env.JWT_EXPIRES_IN }
  );
}

function signRefreshToken(user) {
  return jwt.sign(
    {
      sub: user._id.toString(),
      role: user.role,
      tv: user.tokenVersion,
      type: "refresh"
    },
    env.JWT_REFRESH_SECRET,
    { expiresIn: env.JWT_REFRESH_EXPIRES_IN }
  );
}

async function resolveAuthContext(decoded) {
  const user = await User.findById(decoded.sub);
  if (!user) {
    throw new ApiError(401, "User account no longer exists");
  }
  if (user.status !== "ACTIVE") {
    throw new ApiError(
      403,
      user.status === "PENDING_APPROVAL"
        ? "Your account is awaiting administrator approval"
        : "Your account has been suspended"
    );
  }
  if (decoded.tv !== user.tokenVersion) {
    throw new ApiError(401, "Session has expired or been logged out");
  }

  let profile = null;
  if (user.role === "PATIENT") {
    profile = await Patient.findOne({ userId: user._id });
  } else if (user.role === "DOCTOR") {
    profile = await Doctor.findOne({ userId: user._id });
  } else if (user.role === "NURSE") {
    profile = await Nurse.findOne({ userId: user._id });
  }

  return {
    user,
    userId: user._id,
    role: user.role,
    profile,
    profileId: profile ? profile._id : null
  };
}

function extractBearerToken(req) {
  const authHeader = req.headers.authorization || "";
  if (authHeader.startsWith("Bearer ")) {
    return authHeader.slice(7).trim();
  }
  if (req.query && req.query.token) {
    return String(req.query.token).trim();
  }
  return null;
}

const authenticate = async (req, res, next) => {
  try {
    const token = extractBearerToken(req);
    if (!token) {
      return next(new ApiError(401, "Authentication required. Please sign in."));
    }

    let decoded;
    try {
      decoded = jwt.verify(token, env.JWT_SECRET);
    } catch (err) {
      return next(new ApiError(401, "Invalid or expired session token"));
    }

    if (decoded.type !== "access") {
      return next(new ApiError(401, "Invalid token type"));
    }

    req.auth = await resolveAuthContext(decoded);
    next();
  } catch (err) {
    next(err);
  }
};

const authorizeRoles = (...allowedRoles) => {
  return (req, res, next) => {
    if (!req.auth) {
      return next(new ApiError(401, "Authentication required"));
    }
    if (!allowedRoles.includes(req.auth.role)) {
      return next(
        new ApiError(403, `Access denied. Required role: ${allowedRoles.join(" or ")}`)
      );
    }
    next();
  };
};

module.exports = {
  signAccessToken,
  signRefreshToken,
  resolveAuthContext,
  authenticate,
  authorizeRoles
};
