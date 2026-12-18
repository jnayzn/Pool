from .models import AuditLog
from .utils import client_ip


def audit(actor, action, target, changes=None, request=None, label=None):
    user = actor if (actor is not None and getattr(actor, "is_authenticated", False)) else None
    return AuditLog.objects.create(
        actor=user,
        action=action,
        target_type=target.__class__.__name__,
        target_id=str(target.pk),
        target_label=(label or str(target))[:255],
        changes=changes or {},
        ip=client_ip(request) if request is not None else "",
    )


def serialize_audit(entry):
    return {
        "id": entry.id,
        "action": entry.action,
        "targetType": entry.target_type,
        "targetId": entry.target_id,
        "targetLabel": entry.target_label,
        "changes": entry.changes,
        "actor": entry.actor.email if entry.actor else None,
        "ip": entry.ip,
        "createdAt": entry.created_at.isoformat(),
    }
