from django.shortcuts import get_object_or_404
from django.db import transaction
from django.db.models import Q, Sum
from django.utils import timezone
from rest_framework.viewsets import ViewSet
from rest_framework.decorators import action
from rest_framework.exceptions import APIException, ValidationError
from rest_framework.response import Response
from rest_framework import status
from datetime import timedelta
from django.core.mail import send_mail

from events.models import Event
from accounts.models import CustomerAccount

from .models import Booking
from .serializers import *

# Create your views here.
class BookingConflict(APIException):
    status_code = status.HTTP_409_CONFLICT

class CustomerBookingViewSet(ViewSet):

    def list(self, request):
        period = request.query_params.get("period") or None
        if period not in (None, "current", "past"): # if its None, all the bookings are displayed
            raise ValidationError({"period": "Use current or past or leave the period query parameter blank."})

        bookings = (
            Booking.objects.filter(customer__user=request.user) # for following relationships - customer.user works if there is a Customer object already fetched
            # The next two statements help in preventing execution of extra queries
            .select_related("event")
            .prefetch_related("seats")
            .order_by("-created_at") # descending order => newest first
        )

        now = timezone.now()

        if period == "current":
            bookings = bookings.filter(event__ends_at__gt=now) # because list() needs to agree with the booking cutoff
        elif period == "past":
            bookings = bookings.filter(event__ends_at__lte=now)

        return Response(BookingSerializer(bookings, many=True).data, status=status.HTTP_200_OK)

    @transaction.atomic
    def create(self, request):
        ser = BookingCreateSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        data = ser.validated_data

        event = get_object_or_404(Event.objects.select_for_update(), pk=data["event_id"])
        customer = get_object_or_404(CustomerAccount, user=request.user)
        now = timezone.now() # Take the time after acquiring the lock
        
        if(event.status != Event.Status.Published or event.ends_at is None or event.ends_at <= now):
            raise BookingConflict("This booking is closed for booking.")
        
        # Confirmed bookings and unexpired holds both claim inventory.
        occupied = Q(status=Booking.Status.Confirmed) | Q(status=Booking.Status.Pending, expires_at__gt=now)
        active_bookings = event.bookings.filter(occupied)
        
        selected_seats = None

        if (event.seating_mode == Event.SeatMode.Assigned):
            if "seat_ids" not in data or "tickets" in data:
                raise ValidationError({"seat_ids": "Send the seat IDs only."})

            seat_ids = data["seat_ids"]
            selected_seats = event.seats.filter(pk__in=seat_ids)
            
            if selected_seats.count() != len(seat_ids):
                raise ValidationError({"seat_ids": "Each seat must belong to this event."}) # duplicate check was done at the time of seat creation

            if selected_seats.filter(current_booking__in=active_bookings).exists():
                raise BookingConflict("One or more selected seats are unavailable.")

            tickets = len(seat_ids)

        else:
            if "tickets" not in data or "seat_ids" in data:
                raise ValidationError({"tickets": "Send a ticket quantity only."})

            tickets = data["tickets"]
            occupied_count = active_bookings.aggregate(
                total=Sum("tickets", default=0)
            )["total"] # it returns a dict: {"total": n} - n represents the number of objects

            if event.capacity is None or occupied_count + tickets > event.capacity:
                raise BookingConflict("There are no enough tickets left.")

        booking = Booking.objects.create( # keyword (named) arguments are used because using positional arguments, we will have "id" as the first argument
            # the id is generated automatically by Django DRF
            customer=customer,
            event=event,
            tickets=tickets,
            status=Booking.Status.Pending,
            expires_at=now + timedelta(minutes=10)
        )

        if selected_seats is not None:
            selected_seats.update(current_booking=booking)

        return Response(
            BookingSerializer(booking).data,
            status=status.HTTP_201_CREATED
        )

    def get_locked_booking(self, request, pk):
        booking = get_object_or_404(Booking, customer__user=request.user, pk=pk)
        event = get_object_or_404(Event.objects.select_for_update(), pk=booking.event_id)
        booking.refresh_from_db() # required - if "cancel" held the lock first, then, without refreshing booking status, "confirm" would wrongly confirm a cancelled booking, which would cause issues

        return event, booking

    @action(detail=True, methods=["POST"]) # detail=True means the custom action targets a single, specific object rather than the entire collection, so the generated URL will require a primary key (pk) or lookup field.
    @transaction.atomic
    def confirm(self, request, pk=None):
        event, booking = self.get_locked_booking(request, pk)
        now = timezone.now()

        if (event.status != Event.Status.Published or event.ends_at is None or event.ends_at <= now):
            raise BookingConflict("This event is closed for booking.")

        if booking.status == Booking.Status.Confirmed:
            # already confirmed
            return Response(BookingSerializer(booking).data, status=status.HTTP_200_OK)

        if (booking.status != Booking.Status.Pending or booking.expires_at is None or booking.expires_at <= now):
            # we cannot confirm a cancelled booking only a pending booking, atleast not using the same booking id
            raise BookingConflict("This hold can no longer be confirmed.") # Hold refers to the 10-minute booking hold started when the booking was created (with pending status)

        booking.status = Booking.Status.Confirmed
        booking.expires_at = None
        
        booking.save(update_fields=["status", "expires_at"])

        # Send the mail to the confirmed customer 
        localstart = timezone.localtime(event.starts_at)
        localend = timezone.localtime(event.ends_at)
        recipient = request.user.email
        subject = f"Booking #{booking.pk} confirmed"
        mode = event.event_mode
        is_offline = mode in (Event.EventMode.Offline, Event.EventMode.Hybrid)
        is_online = mode in (Event.EventMode.Online, Event.EventMode.Hybrid)
        time_format = "%A, %d %b %Y %I:%M %p %Z"

        lines = [
            f"Hi {request.user.name},",
            "",
            f"Your booking for {event.title} is confirmed.",
            "",
            f"Timing: {localstart:{time_format}} to {localend:{time_format}}",
            f"Venue: {event.venue}",
            f"Event mode: {event.get_event_mode_display()}",
            f"Tickets: {booking.tickets}",
        ]

        if is_offline:
            lines.append(f"Location: {event.city}, {event.country}")
            lines.append(f"Directions: {event.directions_link}")

        if is_online:
            lines.append(f"Meeting link: {event.meeting_link}")

        if event.seating_mode == Event.SeatMode.Assigned:
            seats = booking.seats.values_list("section", "row", "label")
            seat_labels = [f"{section} / {row} / {label}" for section, row, label in seats]
            lines.append("Seats: " + ", ".join(seat_labels))

        lines.extend(["", "Hope to see you there!"])
        message = "\n".join(lines)
        
        transaction.on_commit(
            lambda: send_mail(subject, message, None, [recipient]),
            robust=True
        )
        
        return Response(BookingSerializer(booking).data, status=status.HTTP_200_OK)

    @action(detail=True, methods=["POST"])
    @transaction.atomic
    def cancel(self, request, pk):
        _, booking = self.get_locked_booking(request, pk)

        if booking.status != Booking.Status.Cancelled:
            booking.status = Booking.Status.Cancelled
            booking.expires_at = None
            booking.seats.update(current_booking=None)
            booking.save(update_fields=["status", "expires_at"])

        return Response(BookingSerializer(booking).data, status=status.HTTP_200_OK)
