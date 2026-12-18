"""Validation des FittingSettings (réglages d'ajustement d'une version de modèle 3D)."""
import math
import re

from rest_framework import serializers

ANCHORS = ["eyes", "skull", "nose", "ears"]
HEX_COLOR = re.compile(r"^#[0-9A-Fa-f]{6}$")
MATERIAL_NAME = re.compile(r"^[A-Za-z][A-Za-z0-9_-]{0,31}$")


class StrictFloatField(serializers.Field):
    """Nombre JSON fini (refuse booléens, chaînes, NaN, infini)."""

    def __init__(self, min_value=None, max_value=None, **kwargs):
        self.min_value = min_value
        self.max_value = max_value
        super().__init__(**kwargs)

    def to_internal_value(self, data):
        if isinstance(data, bool) or not isinstance(data, (int, float)):
            raise serializers.ValidationError("Nombre attendu.")
        value = float(data)
        if not math.isfinite(value):
            raise serializers.ValidationError("Le nombre doit être fini.")
        if self.min_value is not None and value < self.min_value:
            raise serializers.ValidationError(f"Doit être ≥ {self.min_value}.")
        if self.max_value is not None and value > self.max_value:
            raise serializers.ValidationError(f"Doit être ≤ {self.max_value}.")
        return int(value) if value.is_integer() and isinstance(data, int) else value

    def to_representation(self, value):
        return value


class Vector3Field(serializers.ListField):
    def __init__(self, bound, **kwargs):
        super().__init__(child=StrictFloatField(min_value=-bound, max_value=bound), min_length=3, max_length=3, **kwargs)


class MaterialSerializer(serializers.Serializer):
    color = serializers.RegexField(HEX_COLOR, required=False, error_messages={"invalid": "Couleur au format #RRGGBB attendue."})
    roughness = StrictFloatField(min_value=0, max_value=1, required=False)
    metalness = StrictFloatField(min_value=0, max_value=1, required=False)
    opacity = StrictFloatField(min_value=0, max_value=1, required=False)
    envMapIntensity = StrictFloatField(min_value=0, max_value=5, required=False)

    def to_internal_value(self, data):
        if isinstance(data, dict):
            unknown = set(data) - set(self.fields)
            if unknown:
                raise serializers.ValidationError(f"Propriétés inconnues : {', '.join(sorted(unknown))}.")
        return super().to_internal_value(data)


class FittingSettingsSerializer(serializers.Serializer):
    swimmerId = serializers.CharField(max_length=64)
    anchor = serializers.ChoiceField(choices=ANCHORS)
    position = Vector3Field(bound=2)  # mètres
    rotationDeg = Vector3Field(bound=360)  # degrés
    scale = StrictFloatField(min_value=0.1, max_value=10)
    materials = serializers.DictField(child=MaterialSerializer(), allow_empty=True)
    tintSlot = serializers.CharField(allow_null=True, max_length=32)

    def to_internal_value(self, data):
        if isinstance(data, dict):
            unknown = set(data) - set(self.fields)
            if unknown:
                raise serializers.ValidationError({"nonFieldErrors": [f"Propriétés inconnues : {', '.join(sorted(unknown))}."]})
        return super().to_internal_value(data)

    def validate_swimmerId(self, value):
        from .models import Swimmer

        if not Swimmer.objects.filter(pk=value).exists():
            raise serializers.ValidationError("Nageur de référence inconnu.")
        return value

    def validate_materials(self, value):
        if len(value) > 16:
            raise serializers.ValidationError("16 matériaux maximum.")
        for name in value:
            if not MATERIAL_NAME.match(name):
                raise serializers.ValidationError(f"Nom de matériau invalide : « {name} ».")
        return value

    def validate(self, attrs):
        tint = attrs.get("tintSlot")
        if tint is not None and tint not in attrs.get("materials", {}):
            raise serializers.ValidationError({"tintSlot": ["Doit désigner un matériau existant (ou null)."]})
        return attrs


def validate_fitting_settings(data):
    ser = FittingSettingsSerializer(data=data)
    ser.is_valid(raise_exception=True)
    return dict(ser.validated_data)


def default_settings(slot, swimmer_id="nageur-reference"):
    if slot == "cap":
        return {"swimmerId": swimmer_id, "anchor": "skull", "position": [0, 0, 0], "rotationDeg": [0, 0, 0], "scale": 1,
                "materials": {"shell": {"roughness": 0.35, "metalness": 0, "opacity": 1, "envMapIntensity": 1}}, "tintSlot": "shell"}
    return {"swimmerId": swimmer_id, "anchor": "eyes", "position": [0, 0, 0], "rotationDeg": [0, 0, 0], "scale": 1,
            "materials": {"frame": {"roughness": 0.35, "metalness": 0, "opacity": 1, "envMapIntensity": 1}}, "tintSlot": "frame"}
