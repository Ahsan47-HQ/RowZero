from rest_framework import serializers
from .models import *

SUBCATEGORIES_BY_SUPERCATEGORY = {
    "PNA": {"CNF", "SMT", "SMR", "WKS", "WBN", "HCK", "MTP", "SMP", "GLA", "EXP"},
    "SNC": {"WED", "BTH", "RUN", "ANV", "PRT", "BNQ", "MXR", "CRM"},
    "ENC": {"CNC", "FST", "CRN", "FAR", "SHW", "SCR", "PRF", "PRD", "EXH"},
    "SNA": {"TRN", "MRT", "LGE", "RCE", "CMP", "CLN"},
    "CNC": {"FND", "DRV", "VLT", "RLY", "FRM"},
}

EVENT_DETAIL_FIELDS = (
    "title", "starts_at", "ends_at", "timezone", "event_mode", "seating_mode",
    "capacity", "description", "supercategory", "subcategory", "tags"
)

LOCATION_FIELDS = (
    "city", "country", "venue", "meeting_link", "directions_link"
)

class EventSerializer(serializers.ModelSerializer):
    class Meta:
        model = Event
        fields = ("id", "organizer", "status") + EVENT_DETAIL_FIELDS + LOCATION_FIELDS
        read_only_fields = ("id", "organizer", "status")

    def validate(self, attrs):
        values = {
            field: attrs.get(field, getattr(self.instance, field, None))
            for field in EVENT_DETAIL_FIELDS
        }
        loc_values = {
            field: attrs.get(field, getattr(self.instance, field, None))
            for field in LOCATION_FIELDS
        }
        target_status = self.context.get(
            "target_status", getattr(self.instance, "status", Event.Status.Draft) # this is before saving, so models.py default value hasnt been set yet
        )

        errors = {}

        # Manual capacity change rejection for assigned seating (It is calculated when seat layout is formed)
        if values["seating_mode"] == Event.SeatMode.Assigned and "capacity" in attrs: # values["seating_mode"] is the mode the event will have after the request
            # if we used self.instance.seating_mode - it would be for the current seating mode 
            # This matters if the seating mode changes in patch
            errors["capacity"] = "Capacity is calculated from the seat layout."

        requires_complete_details = target_status in (
            Event.Status.Published,
            Event.Status.Cancelled,
        )

        if requires_complete_details:
            for field, value in values.items():
                if value is None or value == "" or value == []:
                    errors[field] = "This field is required."

        mode = values["event_mode"]
        is_online = mode in (Event.EventMode.Online, Event.EventMode.Hybrid)
        is_offline = mode in (Event.EventMode.Offline, Event.EventMode.Hybrid)

        # Validation logic for location fields
        if target_status == Event.Status.Published:
            required_fields = ["venue"]
            
            if is_online:
                required_fields.append("meeting_link")
                
            if is_offline:
                required_fields.extend(["city", "country", "directions_link"])

            for field in required_fields:
                if not loc_values[field]:
                    errors[field] = "This field is required for this event mode."

        if mode == Event.EventMode.Online:
            for field in ("city", "country", "directions_link"):
                if loc_values[field]:
                    errors[field] = "Leave this field blank for an online event."

        elif mode == Event.EventMode.Offline and loc_values["meeting_link"]:
            errors["meeting_link"] = "Leave this field blank for an offline event."
            
        parent = values["supercategory"]
        child = values["subcategory"]
        if parent and child and child not in SUBCATEGORIES_BY_SUPERCATEGORY[parent]:
            errors["subcategory"] = "This subcategory does not belong to the selected supercategory."

        start = values["starts_at"]
        end = values["ends_at"]
        if start is not None and end is not None and end <= start:
            errors["ends_at"] = "End time must be after start time."

        event = self.instance

        if event is not None: # it means that the event was created before
            if event.status != Event.Status.Draft:
                for field in ("seating_mode", "capacity"): # attrs refers to supplied attributes
                    if field in attrs and attrs[field] != getattr(event, field):
                        # the owner is trying to change these fields after publishing the event, which is not allowed
                        errors[field] = "This field cannot be changed after publication."

            if values["seating_mode"] == Event.SeatMode.General:
                if event.seats.exists():
                    errors["seating_mode"] = "Remove the assigned seats before switching to general admission."

            elif (
                values["seating_mode"] == Event.SeatMode.Assigned
                and event.status == Event.Status.Draft
                and target_status == Event.Status.Published
            ):
                seat_count = event.seats.count()
                if seat_count == 0:
                    errors["seating_mode"] = "Add seats before publishing."
                elif seat_count != values["capacity"]:
                    errors["capacity"] = f"Capacity must match the {seat_count} seats configured."
        

        if errors:
            raise serializers.ValidationError(errors)

        return attrs

class PublicEventListingSerializer(serializers.ModelSerializer):
    class Meta(EventSerializer.Meta):
        fields = (
            "id", "title", "starts_at", "ends_at", "timezone",
            "city", "event_mode", "supercategory", "subcategory", "tags", "seating_mode",
        )

class PublicEventDetailSerializer(serializers.ModelSerializer):
    remaining_tickets = serializers.IntegerField(read_only=True, allow_null=True) # if the event ends, the ticket counter becomes null and is hidden by the frontend
    class Meta(EventSerializer.Meta):
            fields = tuple(
                field for field in EventSerializer.Meta.fields
                if field != "meeting_link"
            ) + ("remaining_tickets",)
        

class SeatSerializer(serializers.ModelSerializer): # Serializer for response data (sent from the server)
    class Meta:
        model = EventSeat
        fields = ["id", "section", "row", "label"]
        read_only_fields = fields

class SeatSetupSerializer(serializers.Serializer): # Serializer for input and validating request data
    # Serializer class helps because we are using a custom set of fields and not a defined model
    section = serializers.CharField(max_length=60)
    row = serializers.CharField(max_length=20)
    seat_count = serializers.IntegerField(min_value=1, max_value=500)