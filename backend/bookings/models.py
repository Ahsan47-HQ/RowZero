from django.db import models
from accounts.models import CustomerAccount
from events.models import Event
from django.core.validators import MinValueValidator

# Create your models here.
class Booking(models.Model):
    class Status(models.TextChoices):
        Pending = "PEN", "Pending"
        Confirmed = "CNF", "Confirmed"
        Cancelled = "CAN", "Cancelled"
        Expired = "EXP", "Expired"

    customer = models.ForeignKey(CustomerAccount, on_delete=models.SET_NULL, null=True, related_name="bookings") # the customer should first cancel their bookings and only then can they delete their account
    event = models.ForeignKey(Event, on_delete=models.PROTECT, related_name="bookings")
    tickets = models.PositiveIntegerField(validators=[MinValueValidator(1)]) # positive integer field, alone, allows 0 to exist as well - model constraint
    status = models.CharField(
        max_length=3,
        choices=Status.choices,
        default=Status.Pending
    )
    created_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField(null=True, blank=True)
    class Meta: 
        constraints = [
            models.CheckConstraint(
                condition=models.Q(tickets__gte=1), # Database constraint - the db itself will not accept it
                name="booking_tickets_at_least_one"
            )
        ]