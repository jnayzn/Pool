from rest_framework.authentication import SessionAuthentication

SAFE_METHODS = ("GET", "HEAD", "OPTIONS", "TRACE")


class CsrfEnforcedSessionAuthentication(SessionAuthentication):
    """Authentification par session qui impose le CSRF aussi aux visiteurs anonymes.

    La SessionAuthentication standard de DRF ne vérifie le CSRF que pour un utilisateur
    connecté ; or la connexion, l'inscription et la commande invité sont des POST
    anonymes qui doivent aussi être protégés (contrat : CSRF pour toute requête non-GET).
    """

    def authenticate(self, request):
        result = super().authenticate(request)
        if result is None and request.method not in SAFE_METHODS:
            self.enforce_csrf(request)
        return result
