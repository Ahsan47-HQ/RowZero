# Contains the functions that are specifically only meant to be executed
# by the admin in the admin portal
from .models import OrganizerAccount, OrganizerApplication, User, OrganizerAccountMembership
from django.core.exceptions import PermissionDenied
from django.utils import timezone
from django.db import transaction

VerifiedOrganizations = [
    "Manipal Institute of Technology","Google", "Google Developer Group", "Microsoft", "Microsoft Reactor", "Amazon", "AWS Cloud Club",
    "Major League Hacking", "Devpost", "HackerRank", "TED", "TEDx", "TechCrunch", "WebSummit", "Y Combinator", 
    "Linux Foundation", "IEEE", "Live Nation Entertainment", "AEG Presents", "Red Bull Events", "FIFA", "UEFA",
    "AIESEC", "IAESTE", "Rotary", "Rotaract", "Toastmasters International", "Enactus",
    "Harvard University", "Massachusetts Institute of Technology", "Stanford University", "University of Oxford"
]

# Domains in the same order (and index) as the organizations
# Index mapping can be used to verify if the user actually belongs to the organization specified
VerifiedDomains = [
    "@manipal.edu","@google.com", "@gdg.community.dev", "@microsoft.com", "@microsoft.com", "@amazon.com", "@amazon.com", 
    "@mlh.io", "@devpost.com", "@hackerrank.com", "@ted.com", "@ted.com", "@techcrunch.com", "@websummit.com", "@ycombinator.com",
    "@linuxfoundation.org", "@ieee.org", "@livenation.com", "@aegpresents.com", "@redbull.com", "@fifa.org", "@uefa.ch",
    "@aiesec.net", "@iaeste.org", "@rotary.org", "@rotaract.org", "@toastmasters.org", "@enactus.org",
    "@harvard.edu", "@mit.edu", "@stanford.edu", "@ox.ac.uk"
]

# Precomputed Map for easy lookup in the review process
VERIFIED_MAP = {
    org.upper(): domain
    for org, domain in zip(VerifiedOrganizations, VerifiedDomains)
}

def verify_ID(application: OrganizerApplication):
    return True # Simulating Verification - APIs can be incorporated later to actually verify the ID submitted

def review_organizer_application(
        reviewer: User, application: OrganizerApplication, decision: str, rejection_reason: str = ""
):
    if not reviewer.is_active or not reviewer.is_staff: # is_active - enabled User account
        raise PermissionDenied("Staff access is required.")

    if not reviewer.has_perm("accounts.change_organizerapplication"):
        raise PermissionDenied("You cannot review organizer applications.")

    if decision not in ("approve","reject"):
        raise ValueError("Decision must be 'approve' or 'reject'.")

    with transaction.atomic():
        application = (
            OrganizerApplication.objects
            .select_for_update() # select_for_update() is a QuerySet method that locks selected database rows until the end of the current transaction
            .get(pk=application.pk)
        )
        organizer = (
            OrganizerAccount.objects
            .select_for_update()
            .get(pk=application.organizer_id)
        )

        if application.status != application.Status.Pending:
            raise ValueError("This application has already been reviewed")

        if decision == "approve":
            domain = VERIFIED_MAP.get(organizer.name.strip().upper())
            if (
                organizer.type == OrganizerAccount.AccountType.Organization
                and domain is not None
                and (
                    application.submitted_by is None
                    or 
                    not application.submitted_by.email.lower().endswith(
                        domain.lower()
                    )
                )
            ):
                decision = "reject"
                rejection_reason = "Applicant email does not match the claimed domain."

            elif not verify_ID(application):
                decision = "reject"
                rejection_reason = "ID verification failed"

        if decision == "approve":
            application.status = OrganizerApplication.Status.Accepted
            application.rejection_reason = "" # results in simpler queries and helps in easily meeting serializer constraints like str etc
            organizer.approval_status = OrganizerAccount.ApprovalStatus.Approved

        else:
            rejection_reason = rejection_reason.strip()
            if not rejection_reason:
                raise ValueError("Enter a rejection reason before rejecting an application")
            application.rejection_reason = rejection_reason
            application.status = OrganizerApplication.Status.Rejected
            if organizer.approval_status == OrganizerAccount.ApprovalStatus.Approved:
                organizer.approval_status = OrganizerAccount.ApprovalStatus.Revoked # else: it stays unverified

        application.reviewer = reviewer
        application.reviewed_at = timezone.now()

        application.save(
            update_fields = ["status", "rejection_reason", "reviewer", "reviewed_at"]
        )

        organizer.save(
            update_fields = ["approval_status"]
        )

    return application