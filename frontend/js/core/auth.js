import {
  apiRequest,
  clearSession,
  getAccessToken,
  getStoredProfile,
  getStoredUser,
  setSession
} from "./api.js";

const ROLE_DASHBOARDS = {
  PATIENT: "/patient-dashboard.html",
  DOCTOR: "/doctor-dashboard.html",
  NURSE: "/nurse-dashboard.html",
  FAMILY_MEMBER: "/family-dashboard.html",
  ADMIN: "/admin-dashboard.html"
};

export function getDashboardPathForRole(role) {
  return ROLE_DASHBOARDS[role] || "/index.html";
}

export async function requireAuth(allowedRoles = []) {
  const token = getAccessToken();
  if (!token) {
    window.location.href = "/login.html";
    return null;
  }

  try {
    const res = await apiRequest("/auth/me");
    const { user, profile } = res.data;
    setSession({ user, profile });

    if (allowedRoles.length > 0 && !allowedRoles.includes(user.role)) {
      window.location.href = getDashboardPathForRole(user.role);
      return null;
    }

    return { user, profile };
  } catch (err) {
    clearSession();
    window.location.href = "/login.html";
    return null;
  }
}

export async function performLogout() {
  try {
    await apiRequest("/auth/logout", { method: "POST" }, false);
  } catch {
    // Best-effort server revocation
  } finally {
    clearSession();
    window.location.href = "/login.html";
  }
}

export { getStoredUser, getStoredProfile, setSession, clearSession };
