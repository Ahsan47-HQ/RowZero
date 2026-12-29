from django.shortcuts import render, get_object_or_404
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework.decorators import api_view
from accounts.models import OrganizerAccount
from .serializers import *
from rest_framework import status
from accounts.views import get_accepted_membership
from rest_framework.generics import RetrieveUpdateDestroyAPIView
from rest_framework.permissions import AllowAny
from rest_framework.exceptions import APIException
from django.db import transaction
from django.core.mail import send_mass_mail
from bookings.models import Booking
from django.db.models import (
    BooleanField, Case, Count, F, IntegerField, OuterRef,
    Q, Subquery, Sum, Value, When
)
from django.db.models.functions import Coalesce, Greatest
from django.utils import timezone
from .models import *

# Create your views here.

class OrganizerEventCreateRetrieveView(APIView):

    def get(self, request, pk): 
        get_accepted_membership(user=request.user,organizer_id=pk)
        events = Event.objects.filter(organizer_id=pk)
        ser = EventSerializer(events, many=True)
        return Response(
            data=ser.data,
            status=status.HTTP_200_OK
        )

    def post(self, request, pk):
        get_accepted_membership(user=request.user, organizer_id=pk, owner_only=True)
        ser = EventSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        ser.save(organizer_id=pk)
        return Response(
            ser.data,
            status=status.HTTP_201_CREATED
        )

class PublicEventListingView(APIView):
    permission_classes = [AllowAny]
    
    def get(self, request):
        events = Event.objects.filter(status=Event.Status.Published)
        ser = PublicEventListingSerializer(events, many=True)
        return Response(
            data=ser.data,
            status=status.HTTP_200_OK
        )

def active_booking_filter(now, prefix=""):
    return Q(**{f"{prefix}status": Booking.Status.Confirmed}) | Q(
        **{
            f"{prefix}status": Booking.Status.Pending,
            f"{prefix}expires_at__gt": now,
        }
    )

def with_remaining_tickets(events, *, now):
    reserved_tickets = (
        Booking.objects.filter(event_id=OuterRef("pk"))
        .filter(active_booking_filter(now))
        .order_by() # either to clear default ordering or to sort by the new annotated value
        .values("event_id") # grouping by event_id
        .annotate(total=Sum("tickets"))
        .values("total") # returning a single value for each event
    )

    available_seats = (
        EventSeat.objects.filter(event_id=OuterRef("pk"))
        .exclude(active_booking_filter(now,"current_booking__"))
        .order_by()
        .values("event_id")
        .annotate(total=Count("pk"))
        .values("total")
    )

    return events.annotate(
        remaining_tickets=Case(
            When(
                seating_mode=Event.SeatMode.General,
                ends_at__gt=now,
                capacity__isnull=False,
                then=Greatest(
                    F("capacity") - Coalesce(Subquery(reserved_tickets),Value(0)),
                    Value(0)
                ),
            ),
            When(
                seating_mode=Event.SeatMode.Assigned,
                ends_at__gt=now,
                then=Coalesce(Subquery(available_seats),Value(0)),
            ),
            default=Value(None),
            output_field=IntegerField(),
        )
    )

class PublicEventDetailView(APIView):
    permission_classes = [AllowAny]

    def get(self, request, eid):
        events = Event.objects.filter(status=Event.Status.Published)
        events = with_remaining_tickets(events,now=timezone.now())
        event = get_object_or_404(
            events, pk=eid
        )
        return Response(PublicEventDetailSerializer(event).data, status=status.HTTP_200_OK)

class CancelledEventConflict(APIException):
    # this exception is raised when a user tries to update a cancelled event (this is not allowed in our set of rules)
    status_code = status.HTTP_409_CONFLICT
    default_detail = "Cancelled events cannot be edited"

class OrganizerEventRetrieveUpdateView(RetrieveUpdateDestroyAPIView):
    serializer_class = EventSerializer
    lookup_url_kwarg = "eid"
    http_method_names = ["get", "patch", "head", "options", "delete"]
    # kwargs contains pk and eid (event id)

    def get_queryset(self):
        organizer_id = self.kwargs["pk"]
        is_write = self.request.method in ("PATCH", "DELETE")

        get_accepted_membership(
            user=self.request.user,
            organizer_id=organizer_id,
            owner_only=is_write
        )

        events = Event.objects.filter(organizer_id=organizer_id)

        if is_write:
            events = events.select_for_update() # the query just builds here, it is run when the patch request runs

        return events

    def get_object(self):
        event = super().get_object()
        if self.request.method == "PATCH" and event.status == Event.Status.Cancelled:
            raise CancelledEventConflict()
        return event

    def perform_update(self, serializer):
        fields = (
        "title", "starts_at", "ends_at", "venue",
        "city", "country", "event_mode", "meeting_link", "directions_link"
        )

        before = {field: getattr(serializer.instance, field) for field in fields}
        event = serializer.save()

        changes = []
        for field in fields:
            new_value = getattr(event, field)
            if before[field] != new_value:
                label = field.replace("_"," ").capitalize()
                changes.append(f"{label}: {before[field]} -> {new_value}")

        if not changes or event.status != Event.Status.Published:
            return 

        recipients = (
            event.bookings.filter(
                status=Booking.Status.Confirmed,
                customer__isnull=False
            )
            .order_by()
            .values_list("customer__user__email", flat=True)
            .distinct()
        )

        subject = f"Event updated: {event.title}"
        message = "The organizer updated your event:\n\n" + "\n".join(changes)
        emails = tuple((subject, message, None, [email]) for email in recipients if email)
        if emails:
            transaction.on_commit(lambda: send_mass_mail(emails), robust=True)
    
    @transaction.atomic
    def patch(self, request, *args, **kwargs):
        return super().patch(request, *args, **kwargs)

    @transaction.atomic
    def destroy(self, request, *args, **kwargs):
        event = super().get_object()
        if event.status != Event.Status.Draft:
            return Response(
                data={"detail": "A Published or Cancelled event cannot be deleted"},
                status=status.HTTP_409_CONFLICT
            )

        self.perform_destroy(event)
        return Response(status=status.HTTP_204_NO_CONTENT) # 204 is typically used for delete endpoint

# helper function for both publish and cancel endpoints
def transition_event(event, *, target_status):
    required_status = {
        Event.Status.Published: Event.Status.Draft,
        Event.Status.Cancelled: Event.Status.Published,
    }[target_status]

    if event.status != required_status:
        return Response(
            data={"detail": "This action is unavailable in the event's current status."},
            status=status.HTTP_409_CONFLICT,
        )

    if target_status == Event.Status.Published:
        organizer = OrganizerAccount.objects.select_for_update().get(
            pk=event.organizer_id
    )
        if organizer.approval_status != OrganizerAccount.ApprovalStatus.Approved:
            return Response(
                {"detail": "The organizer must be approved before publishing."},
                status=status.HTTP_409_CONFLICT,
            )

    ser = EventSerializer(
        event,
        data={}, # the data has already been validated, it just has to be published or cancelled now (typically through a button)
        # so the client can send an empty request
        partial=True,
        context={"target_status": target_status}
    )
    ser.is_valid(raise_exception=True)
    ser.save(status=target_status)
    return Response(
        data=ser.data,
        status=status.HTTP_200_OK
    )

# select_for_update() locks the event row against concurrent edits, cancellation, or deletion, and locks the organizer row during publish so approval can’t change mid-publish.
# transaction.atomic() holds both locks until the operation commits or rolls back.

class OrganizerEventTransitionView(APIView):

    @transaction.atomic
    def post(self, request, pk, eid, target_status): # instead of 2 separate api_view functions/handlers, we use kwargs (urls.py)
        get_accepted_membership(user=request.user, organizer_id=pk, owner_only=True)
        event = get_object_or_404(Event.objects.select_for_update(), organizer_id=pk, id=eid)
        return transition_event(event, target_status=target_status)

class SeatSetupView(APIView): 

    def recalculate_capacity(self, event):
        event.capacity = event.seats.count()
        event.save(update_fields=["capacity"])

    @transaction.atomic
    def post(self, request, pk, eid):
        get_accepted_membership(user=request.user, organizer_id=pk, owner_only=True)
        event = get_object_or_404(Event.objects.select_for_update(), organizer_id=pk, id=eid)
        
        if event.seating_mode != Event.SeatMode.Assigned or event.status != Event.Status.Draft:
            return Response(
                data={"detail": "Seats can only be added to assigned-seating drafts."},
                status=status.HTTP_409_CONFLICT
            ) 

        ser = SeatSetupSerializer(data=request.data)
        ser.is_valid(raise_exception=True)

        section = ser.validated_data["section"]
        row = ser.validated_data["row"]
        seat_count = ser.validated_data["seat_count"]

        if event.seats.filter(section=section, row=row).exists():
            return Response(
                data={"detail": "This row already exists in this section"},
                status=status.HTTP_409_CONFLICT
            )

        seats = EventSeat.objects.bulk_create([
            EventSeat(event=event, section=section, row=row, label=str(number))
            for number in range(1, seat_count+1)
        ])
        self.recalculate_capacity(event)
        return Response(
            data=SeatSerializer(seats, many=True).data,
            status=status.HTTP_201_CREATED
        )

    def get(self, request, pk, eid):
        get_accepted_membership(user=request.user, organizer_id=pk)
        event = get_object_or_404(Event, organizer_id=pk, id=eid)
        seats = event.seats.order_by("section", "row", "id")

        ser = SeatSerializer(seats, many=True)

        return Response(
            data=ser.data,
            status=status.HTTP_200_OK
        )

    @transaction.atomic
    def patch(self, request, pk, eid):
        get_accepted_membership(user=request.user, organizer_id=pk, owner_only=True)
        event = get_object_or_404(Event.objects.select_for_update(), organizer_id=pk, id=eid)
        if event.seating_mode != Event.SeatMode.Assigned or event.status != Event.Status.Draft:
            return Response(
                data={"detail": "Seats can only be changed on assigned-seating drafts."},
                status=status.HTTP_409_CONFLICT
            )

        ser = SeatSetupSerializer(data=request.data)
        ser.is_valid(raise_exception=True)

        section = ser.validated_data["section"]
        row = ser.validated_data["row"]
        seat_count = ser.validated_data["seat_count"]

        row_seats = event.seats.filter(section=section, row=row)
        existing_labels = set(row_seats.values_list("label", flat=True)) # fetches just the labels in a set 

        if not existing_labels:
            return Response(
                data={"detail": "This row does not exist in this section."},
                status=status.HTTP_404_NOT_FOUND
            )

        desired_labels = [str(number) for number in range(1,seat_count+1)] # we did not use a set because there is no much benefit
        row_seats.exclude(label__in=desired_labels).delete()

        EventSeat.objects.bulk_create(
            EventSeat(event=event, section=section, row=row, label=label)
            for label in desired_labels
            if label not in existing_labels
        )
        self.recalculate_capacity(event)
        return Response(SeatSerializer(row_seats.order_by("id"), many=True).data, status=status.HTTP_200_OK)

    @transaction.atomic
    def delete(self, request, pk, eid):
        get_accepted_membership(user=request.user, organizer_id=pk, owner_only=True)
        event = get_object_or_404(Event.objects.select_for_update(), organizer_id=pk, id=eid)
        if event.seating_mode != Event.SeatMode.Assigned or event.status != Event.Status.Draft:
            return Response(
                data={"detail": "Seats can only be deleted on assigned-seating drafts."},
                status=status.HTTP_409_CONFLICT
            )

        scope = request.query_params.get("scope","").strip()
        section = request.query_params.get("section","").strip() # gives section or None, substitutes it with "" if field is omitted(None) and then strips it
        row = request.query_params.get("row","").strip()

        if scope not in ("row", "section") or not section: # not section rejects both None and empty string
            return Response(
                {"detail": "Provide a section and a scope of 'row' or 'section'."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        seats = event.seats.filter(section=section)

        if scope == "row":
            if not row:
                return Response(
                    {"detail": "Provide a row when scope is 'row'."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            seats = seats.filter(row=row)

        elif "row" in request.query_params:
            # scope=section but row is sent
            return Response(
                {"detail": "Omit row when scope is 'section'."},
                status=status.HTTP_400_BAD_REQUEST,
        )

        deleted,_ = seats.delete() # returns deleted count and a dictionary mapping the model to objects deleted in that model
        if deleted==0:
            return Response(
                {"detail": "No seats found for the requested row or section."},
                status=status.HTTP_404_NOT_FOUND,
        )

        self.recalculate_capacity(event)
        return Response(
            {"detail": "Seats deleted successfully.", "capacity": event.capacity},
            status=status.HTTP_200_OK,
        )

class PublicSeatAvailabilityView(APIView):

    def get(self, request, eid):
        now = timezone.now()
        event = get_object_or_404(
            Event,
            pk=eid,
            status=Event.Status.Published,
            seating_mode=Event.SeatMode.Assigned,
            ends_at__gt=now,
        )

        occupied = active_booking_filter(now,"current_booking__")

        # .annotate() adds a calculated value to each row returned by the query
        seats = (
            event.seats.annotate(
                available=Case(
                    When(occupied, then=Value(False)),
                    default=Value(True),
                    output_field=BooleanField(),
                )
            )
            .order_by("section", "row", "id")
            .values("id", "section", "row", "label", "available")
        )

        return Response(data=list(seats), status=status.HTTP_200_OK)