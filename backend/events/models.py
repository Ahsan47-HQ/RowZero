from django.db import models
from accounts.models import OrganizerAccount
from django.contrib.postgres.fields import ArrayField

from zoneinfo import ZoneInfo, ZoneInfoNotFoundError
from django.core.exceptions import ValidationError

# Create your models here.

# Time zone validator
def validate_event_time_zone(value):
    try:
        ZoneInfo(value)
    except (ZoneInfoNotFoundError, ValueError) as exc:
        raise ValidationError(
            "Enter a valid time zone, such as Asia/Kolkata."
        ) from exc 

def alphabetical_choices(choices):
    return sorted(choices, key=lambda choice: choice[1].casefold())

class Event(models.Model):
    class SuperCategory(models.TextChoices):
        PROF_ACAD = "PNA", "Professional & Academic"
        SOC_CELEB = "SNC", "Social & Celebrations"
        ENT_CULT = "ENC", "Entertainment & Culture"
        SPO_ACT = "SNA", "Sports & Activites"
        COMM_CAUSE = "CNC", "Community & Cause"

    class SubCategory(models.TextChoices):
        # Professional & Academic
        CONFERENCE = "CNF", "Conference"
        SUMMIT = "SMT", "Summit"
        SEMINAR = "SMR", "Seminar"
        WORKSHOP = "WKS", "Workshop"
        WEBINAR = "WBN", "Webinar"
        HACKATHON = "HCK", "Hackathon"
        MEETUP = "MTP", "Meetup"
        SYMPOSIUM = "SMP", "Symposium"
        GALA = "GLA", "Gala"
        EXPO = "EXP", "Expo"

        # Social & Celebrations
        WEDDING = "WED", "Wedding"
        BIRTHDAY = "BTH", "Birthday"
        REUNION = "RUN", "Reunion"
        ANNIVERSARY = "ANV", "Anniversary"
        PARTY = "PRT", "Party"
        BANQUET = "BNQ", "Banquet"
        MIXER = "MXR", "Mixer"
        CEREMONY = "CRM", "Ceremony"

        # Entertainment & Culture
        CONCERT = "CNC", "Concert"
        FESTIVAL = "FST", "Festival"
        CARNIVAL = "CRN", "Carnival"
        FAIR = "FAR", "Fair"
        SHOWCASE = "SHW", "Showcase"
        SCREENING = "SCR", "Screening"
        PERFORMANCE = "PRF", "Performance"
        PARADE = "PRD", "Parade"
        EXHIBITION = "EXH", "Exhibition"

        # Sports & Active
        TOURNAMENT = "TRN", "Tournament"
        MARATHON = "MRT", "Marathon"
        LEAGUE = "LGE", "League"
        RACE = "RCE", "Race"
        CAMP = "CMP", "Camp"
        CLINIC = "CLN", "Clinic"

        # Community & Cause
        FUNDRAISER = "FND", "Fundraiser"
        DRIVE = "DRV", "Drive"
        VOLUNTEER = "VLT", "Volunteer"
        RALLY = "RLY", "Rally"
        FORUM = "FRM", "Forum"

    class Status(models.TextChoices):
        Draft = "DFT", "Draft"
        Published = "PUB", "Published"
        Cancelled = "CXL", "Cancelled"

    class SeatMode(models.TextChoices):
        General = "GEN", "General"
        Assigned = "ASG", "Assigned"

    class EventMode(models.TextChoices):
        Offline = "OFL", "Offline"
        Online = "ONL", "Online"
        Hybrid = "HYB", "Hybrid"

    organizer = models.ForeignKey(OrganizerAccount, on_delete=models.RESTRICT, related_name="events") # if related_name is not set, then django calls the related name as <model>_set, for eg: event_set
    title = models.CharField(max_length=200, blank=True)
    starts_at = models.DateTimeField(blank=True, null=True)
    ends_at = models.DateTimeField(blank=True, null=True)
    city = models.CharField(max_length=200, blank=True)
    country = models.CharField(max_length=200, blank=True)
    capacity = models.PositiveIntegerField(blank=True, null=True)
    description = models.CharField(max_length=500, blank=True)
    supercategory = models.CharField(
        choices=alphabetical_choices(SuperCategory.choices),
        max_length=3,
        blank=True
    )
    subcategory = models.CharField(
        choices=alphabetical_choices(SubCategory.choices),
        max_length=3,
        blank=True
    )
    tags = ArrayField(
        base_field=models.CharField(choices=alphabetical_choices(SubCategory.choices), max_length=3),blank=True,
        default=list # if default is set to [], then there is a chance that all Event objects (all events) use the same merged list, which is undesirable
    )
    status = models.CharField(
        choices=Status.choices,
        max_length=3,
        default=Status.Draft
    )
    seating_mode = models.CharField(
        max_length=3,
        choices=SeatMode.choices,
        default=SeatMode.General
    )
    event_mode = models.CharField(
        max_length=3,
        choices=EventMode.choices,
        default=EventMode.Offline
    )
    venue = models.CharField(
        max_length=300,
        blank=True
    )
    meeting_link = models.URLField(max_length=500, blank=True)
    directions_link = models.URLField(max_length=500, blank=True)
    timezone = models.CharField(
        max_length=63,
        default="Asia/Kolkata",
        validators=[validate_event_time_zone]
    )

class EventSeat(models.Model): # if models.Model is inherited then django creates the table for you
    event = models.ForeignKey(Event, on_delete=models.CASCADE, related_name="seats")
    section = models.CharField(max_length=60)
    row = models.CharField(max_length=20)
    label = models.CharField(max_length=20)
    current_booking = models.ForeignKey("bookings.Booking", null=True, blank=True, on_delete=models.SET_NULL, related_name="seats")

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["event", "section", "row", "label"],
                name="unique_seat_label_per_event_location",
            ),
        ]