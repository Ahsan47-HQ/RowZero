from django.conf import settings
from django.db import models
from django.contrib.auth.models import AbstractUser
from django.contrib.auth.hashers import make_password, identify_hasher
from .managers import UserManager

# Create your models here.
class User(AbstractUser):
    username = None
    first_name = None
    last_name = None

    email = models.EmailField(unique=True)
    phone_num = models.CharField(max_length=20,blank=True)
    name = models.CharField(max_length=300)

    USERNAME_FIELD = "email"
    REQUIRED_FIELDS = ["name"] # USERNAME_FIELD is required by default

    objects = UserManager()

class CustomerAccount(models.Model):
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    dob = models.DateField()
    country = models.CharField(max_length=100)

class OrganizerAccount(models.Model):
    class ApprovalStatus(models.TextChoices):
        UnVerified = "UVF", "UnVerified"
        Approved = "APR", "Approved"
        Revoked = "REV", "Revoked"
    class AccountType(models.TextChoices):
        Individual = "IND", "Individual"
        Organization = "ORG", "Organization"

    name = models.CharField(max_length=200)
    type = models.CharField(
        choices=AccountType.choices,
        max_length=3
    )
    approval_status = models.CharField(
        choices=ApprovalStatus.choices,
        max_length=3,
        default=ApprovalStatus.UnVerified
    )
    def __str__(self):
        return self.name

class OrganizerAccountMembership(models.Model):
    class Role(models.TextChoices):
        Member = "MEM", "Member"
        Owner = "OWN", "Owner"

    class Status(models.TextChoices):
        Pending = "P", "Pending"
        Accepted = "A", "Accepted"

    user = models.ForeignKey(settings.AUTH_USER_MODEL,on_delete=models.CASCADE)
    organizer = models.ForeignKey(OrganizerAccount,on_delete=models.CASCADE)
    role = models.CharField(
        choices=Role.choices,
        default=Role.Member,
        max_length=3
    )
    status = models.CharField(
        choices=Status.choices,
        default=Status.Pending,
        max_length=1
    )

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["user","organizer"],
                name = "unique_organizer_membership"
            )
        ]

class OrganizerApplication(models.Model): # For verification of the organizer
    class Mode(models.TextChoices):
        Passport = 'PP', 'Passport'
        Aadhar = 'AC', 'Aadhar Card'
        Driving_license = 'DL', 'Driving License'
        Business_license = 'BL', 'Business License'

    class Status(models.TextChoices):
        Pending = 'P', 'Pending'
        Accepted = 'A', 'Accepted'
        Rejected = 'R', 'Rejected'

    submitted_by = models.ForeignKey( # the account which submitted the application
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        related_name="submitted_organizer_applications"
    ) 
    organizer = models.ForeignKey(OrganizerAccount,on_delete=models.CASCADE) # the organizer account being verified
    mode_of_verification = models.CharField(
        choices=Mode.choices,
        max_length=2
    )
    verification_reference = models.CharField(max_length=128)
    submission_time = models.DateTimeField(auto_now_add=True)
    status = models.CharField(
        max_length=1,
        choices=Status.choices,
        default=Status.Pending
    )
    reviewer = models.ForeignKey( # only admins are allowed 
        settings.AUTH_USER_MODEL, 
        blank=True, 
        null=True,
        on_delete=models.SET_NULL,
        limit_choices_to=models.Q(is_staff = True),
        related_name="reviewed_organizer_applications"
    ) 
    reviewed_at = models.DateTimeField(blank=True,null=True)
    rejection_reason = models.CharField(max_length=300,blank=True)

    # Overriding the built-in save method to include hashing of the verification reference
    def save(self,*args,**kwargs):
        try:
            identify_hasher(self.verification_reference)
        except ValueError:
            self.verification_reference = make_password(self.verification_reference)
        super().save(*args,**kwargs)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["organizer"],
                condition=models.Q(status="P"),
                name="one_pending_application_per_organizer"
            )
        ]

    def __str__(self):
        return f"{self.organizer.name} — Application #{self.pk}"