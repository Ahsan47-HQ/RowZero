from django.contrib import admin
from config.admin_helpers import ReadOnlyAdmin
from .models import Booking

# Register your models here.

@admin.register(Booking)
class BookingAdmin(ReadOnlyAdmin):
    list_display = ("id", "event", "customer", "status", "tickets", "expires_at")
    list_filter = ("status",)
    search_fields = ("event__title", "customer__user__email") # Following relationships with __ (double underscores)