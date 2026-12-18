"""Format d'erreur uniforme : {"code", "message", "details"}."""
from rest_framework import exceptions, status
from rest_framework.response import Response
from rest_framework.views import exception_handler


class ApiError(exceptions.APIException):
    def __init__(self, code, message, status_code=400, details=None):
        self.code = code
        self.message = message
        self.status_code = status_code
        self.details = details or {}
        super().__init__(detail=message, code=code)


def not_found(message="Ressource introuvable."):
    return ApiError("NOT_FOUND", message, status.HTTP_404_NOT_FOUND)


def api_exception_handler(exc, context):
    if isinstance(exc, ApiError):
        return Response({"code": exc.code, "message": exc.message, "details": exc.details}, status=exc.status_code)
    response = exception_handler(exc, context)
    if response is None:
        return None
    if isinstance(exc, exceptions.ValidationError):
        body = {"code": "VALIDATION_ERROR", "message": "Certaines données sont invalides.", "details": {"fields": response.data}}
    elif isinstance(exc, exceptions.NotAuthenticated):
        response.status_code = status.HTTP_401_UNAUTHORIZED
        body = {"code": "NOT_AUTHENTICATED", "message": "Connexion requise.", "details": {}}
    elif isinstance(exc, exceptions.AuthenticationFailed):
        response.status_code = status.HTTP_401_UNAUTHORIZED
        body = {"code": "AUTHENTICATION_FAILED", "message": "Authentification invalide.", "details": {}}
    elif isinstance(exc, exceptions.PermissionDenied):
        detail = str(getattr(exc, "detail", ""))
        if detail.startswith("CSRF Failed"):
            body = {"code": "CSRF_FAILED", "message": "Jeton CSRF manquant ou invalide. Rechargez la page.", "details": {}}
        else:
            body = {"code": "FORBIDDEN", "message": "Accès refusé.", "details": {}}
    elif isinstance(exc, exceptions.NotFound) or response.status_code == 404:
        body = {"code": "NOT_FOUND", "message": "Ressource introuvable.", "details": {}}
    elif isinstance(exc, exceptions.MethodNotAllowed):
        body = {"code": "METHOD_NOT_ALLOWED", "message": "Méthode non autorisée.", "details": {}}
    elif isinstance(exc, exceptions.UnsupportedMediaType):
        body = {"code": "UNSUPPORTED_MEDIA_TYPE", "message": "Type de contenu non pris en charge.", "details": {}}
    elif isinstance(exc, exceptions.ParseError):
        body = {"code": "PARSE_ERROR", "message": "Corps de requête illisible.", "details": {}}
    elif isinstance(exc, exceptions.Throttled):
        body = {"code": "RATE_LIMITED", "message": "Trop de requêtes, réessayez plus tard.", "details": {"retryAfter": exc.wait}}
    else:
        body = {"code": "ERROR", "message": str(getattr(exc, "detail", "Erreur.")), "details": {}}
    response.data = body
    return response
