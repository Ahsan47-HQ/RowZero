from rest_framework import serializers
from .models import Booking

class BookingCreateSerializer(serializers.Serializer):
    event_id = serializers.IntegerField(min_value=1) # frontend will retrieve this when events are created, then supply this along with the form data
    tickets = serializers.IntegerField(min_value=1, required=False)
    seat_ids = serializers.ListField(
        child=serializers.IntegerField(min_value=1),
        allow_empty=False,
        required=False
    )

    def validate_seat_ids(self, seat_ids):
        # just checking if any duplicate seat id was send in the request
        if len(seat_ids) != len(set(seat_ids)):
            raise serializers.ValidationError("Each seat must be selected only once.")

        return seat_ids # else, return the seat ids

class BookingSerializer(serializers.ModelSerializer):
    # fields in addition to the model's defined fields
    seats = serializers.PrimaryKeyRelatedField(many=True, read_only=True)
    event_status = serializers.CharField(source="event.status", read_only=True)
    event_title = serializers.CharField(source="event.title", read_only=True)

    class Meta:
        model = Booking
        fields = (
            "id", "event", "event_status", "event_title", "tickets", "seats",
            "status", "created_at", "expires_at",
        )
        read_only_fields = fields
