/**
 * Redirect to `/login?next=<this page>` when the user is signed out and auth
 * has finished loading, replacing the entry so Back doesn't bounce. Returns
 * the user so components can also early-return on `!user` for the loading
 * state.
 */

import { useEffect } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { useAuth } from "./useAuth";
import { loginHref } from "../lib/loginRedirect";

export function useRequireAuth() {
  const { user, isLoading } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    if (isLoading) return;
    if (!user) {
      navigate(loginHref(location.pathname + location.search), { replace: true });
    }
  }, [isLoading, user, navigate, location.pathname, location.search]);

  return { user, isLoading };
}
