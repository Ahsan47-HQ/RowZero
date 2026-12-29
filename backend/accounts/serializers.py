from rest_framework import serializers
from .models import *
from .managers import UserManager
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError

class UserSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True)
    class Meta:
        model = User
        fields = ["name","email","password","phone_num"]
        extra_kwargs = {
            "phone_num": {"required": False, "allow_blank": True}
        }

    def create(self, validated_data):
        phone_num = validated_data.get("phone_num","") # same as .get() or "" - empty string is a fallback when "phone_num" is missing or its value is empty
        return User.objects.create_user(validated_data["email"], validated_data["password"], name=validated_data["name"], phone_num=phone_num)

class UserDetailsUpdateSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ["name","phone_num"]

class ChangePasswordSerializer(serializers.Serializer):
    current_password = serializers.CharField(write_only=True)
    new_password = serializers.CharField(write_only=True)

    def validate_current_password(self, value):
        if not self.context["request"].user.check_password(value):
            raise serializers.ValidationError("Current password is incorrect")
        return value

    def validate_new_password(self, value):
        try:
            validate_password(value, user=self.context["request"].user)
        except DjangoValidationError as e:
            raise serializers.ValidationError(e.messages)
        return value

class CustomerAccountSerializer(serializers.ModelSerializer):
    class Meta:
        model = CustomerAccount
        fields = ["dob","country","user"]
        extra_kwargs = {
            "user" : {"read_only": True}
        }

class OrganizerAccountSerializer(serializers.ModelSerializer):
    class Meta:
        model = OrganizerAccount
        fields = ["id","name","type","approval_status"]
        read_only_fields = ["id","approval_status"]

class OrganizerMemberShipSerializer(serializers.ModelSerializer):
    class Meta:
        model = OrganizerAccountMembership
        fields = ["id","organizer","role","user","status"]
        read_only_fields = fields

class OrganizerInviteSerializer(serializers.Serializer):
    email = serializers.EmailField()

class OrganizerApplicationSerializer(serializers.ModelSerializer):
    class Meta:
        model = OrganizerApplication
        fields = ["id", "submitted_by", "organizer", "mode_of_verification", "verification_reference", "submission_time", "status"]
        read_only_fields = ["id", "submission_time", "status", "submitted_by", "organizer"]
        extra_kwargs = {
            "verification_reference": {"write_only": True}
        }