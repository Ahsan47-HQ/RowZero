from django.contrib import admin
from config.admin_helpers import ReadOnlyAdmin
from .models import Event, EventSeat

# Register your models here.
@admin.register(Event)
class EventAdmin(ReadOnlyAdmin):
    list_display = ("id", "title", "organizer", "status", "event_mode", "capacity")
    list_filter = ("status", "event_mode", "seating_mode")
    search_fields = ("title", "organizer__name")

class EventSeatAdmin(ReadOnlyAdmin):
    list_display = ("id", "event", "section", "row", "label", "current_booking")
    search_fields = ("event__title", "section", "row", "label")
    