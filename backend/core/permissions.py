from rest_framework.permissions import BasePermission


class IsAdminRole(BasePermission):
    """Rôle `admin` vérifié côté serveur (jamais d'après le client)."""

    def has_permission(self, request, view):
        user = request.user
        return bool(user and user.is_authenticated and user.is_active and getattr(user, "role", None) == "admin")


class IsAuthenticatedUser(BasePermission):
    def has_permission(self, request, view):
        return bool(request.user and request.user.is_authenticated and request.user.is_active)
