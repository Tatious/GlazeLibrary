/**
 * Validates an admin's role change. An admin can't remove their own admin
 * role: with no other admin left nobody could give it back.
 * Returns the error message, or null when the change is allowed.
 */
export function roleChangeError({ actorId, userId, newRole }) {
  if (!userId || !newRole) return "userId and newRole are required";
  if (newRole !== "admin" && newRole !== "user") return "newRole must be 'admin' or 'user'";
  if (userId === actorId && newRole !== "admin") return "You can't remove your own admin role";
  return null;
}
