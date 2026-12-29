from django.contrib import admin, messages
from .models import User, CustomerAccount, OrganizerAccount, OrganizerApplication, OrganizerAccountMembership
from django.contrib.auth.admin import UserAdmin
from .admin_services import review_organizer_application
from django.core.exceptions import PermissionDenied, ValidationError
from config.admin_helpers import ReadOnlyAdmin
from django.db import transaction

from django.http import Http404, HttpResponseNotAllowed
from django.shortcuts import redirect
from django.urls import path, reverse

# Register your models here.
# Either admin.site.register (simple registration)
# Or using the decorator and class 

@admin.register(CustomerAccount)
class CustomerAccountAdmin(ReadOnlyAdmin):
    list_display = ("user", "country")
    search_fields = ("user__email",)

@admin.register(OrganizerAccountMembership)
class OrganizerAccountMembershipAdmin(ReadOnlyAdmin):
    list_display = ("organizer", "user", "role", "status")
    list_filter = ("role", "status")
    search_fields = ("organizer__name", "user__email")
    actions = ("promote_to_owner",)

    def has_promote_owner_permission(self, request):
        return request.user.is_superuser

    @admin.action(
        permissions=["promote_owner"], # permissions=["promote_owner"] tells Django to call has_promote_owner_permission()
        description="Promote selected member to owner"
    )
    @transaction.atomic
    def promote_to_owner(self, request, queryset): # queryset contains the memberships you selected. 
        membership_ids = list(queryset.values_list("pk", flat=True))[:2] # first 2 records are enough for the check (zero selected, one selected, or atleast 2 selected)
        if len(membership_ids)!=1:
            self.message_user(request, "Select exactly one membership", level=messages.ERROR)
            return 

        membership = OrganizerAccountMembership.objects.select_for_update().filter(pk=membership_ids[0]).first() # .first() returns None if the row has already been deleted.

        if (
            membership is None or membership.status != OrganizerAccountMembership.Status.Accepted
            or membership.role != OrganizerAccountMembership.Role.Member
        ):
            self.message_user(
                request, "Select an accepted member to promote", level=messages.ERROR
            )
            return

        # membership.save(update_fields=["role"]) saves the new role. 
        # self.log_change(...) records the promotion in the membership’s admin history. 
        # self.message_user(...) shows the green success message on the page.
        
        membership.role = OrganizerAccountMembership.Role.Owner
        membership.save(update_fields=["role"])
        self.log_change(request, membership, "Promoted accepted member to owner")
        self.message_user(request, "Member promoted to owner", level=messages.SUCCESS)
        

@admin.register(User)
class CustomUserAdmin(UserAdmin):
    fieldsets = (
        (None, {"fields" : ("email","password")}),
        ("Personal Information", {"fields" : ("name","phone_num")}),
        (
            "Permissions",
            {
                "fields": (
                    "is_active", "is_staff", "is_superuser", "groups", "user_permissions"
                )
            }
        ),
        ("Important Dates", {"fields" : ("last_login", "date_joined")})
    )
    add_fieldsets = (
        (
            None,
            {
                "fields" : (
                    "email", "name", "phone_num", "usable_password", "password1", "password2"
                )
            }
        ),
    )
    list_display = ("email", "name", "is_staff", "is_active")
    search_fields = ("email", "name")
    ordering = ("email",)

@admin.register(OrganizerAccount)
class OrganizerAccountAdmin(admin.ModelAdmin):
    list_display = ("name", "type", "approval_status")
    readonly_fields = ("approval_status",)

@admin.register(OrganizerApplication)
class OrganizerApplicationAdmin(admin.ModelAdmin):
    list_display = ("organizer", "status", "submitted_by", "submission_time")
    actions = ("approve_applications", "reject_applications")
    change_form_template = "admin/accounts/organizerapplication/change_form.html"

    def get_readonly_fields(self, request, obj = None): # obj = None: When a new application is created, obj is None by default

        review_fields = (
            "status", "submission_time", "reviewer", "reviewed_at"
        )

        if obj is None:
            return review_fields

        saved_fields = (
            "submitted_by", "organizer", "mode_of_verification", "verification_reference"
        )

        if obj.status != OrganizerApplication.Status.Pending:
            return review_fields + saved_fields + ("rejection_reason",)

        return review_fields + saved_fields

    def run_review(self, request, application, decision, reason=""):
        try:
            result = review_organizer_application(request.user, application, decision, reason)
        except (ValueError, PermissionDenied, ValidationError) as exc:
            self.message_user(
                request, f"Application {application.pk}: {exc}", messages.ERROR
            )
        else:
            self.message_user(
                request,
                f"Application {result.pk}: {result.get_status_display()}",
                messages.SUCCESS,
            )
    
    @admin.action(description="Approve Selected Applications")
    def approve_applications(self, request, queryset):
        for application in queryset:
            self.run_review(request, application, "approve")

    @admin.action(description="Reject Selected Applications")
    def reject_applications(self, request, queryset):
        for application in queryset:
            self.run_review(
                request, application, "reject", application.rejection_reason
            )

    def get_urls(self):
        review_url = path(
            "<int:object_id>/review/",
            self.admin_site.admin_view(self.review_application),
            name="accounts_organizerapplication_review",
        )
        return [review_url] + super().get_urls()

    def render_change_form(
        self, request, context, add=False, change=False, form_url="", obj=None
    ):
        if (
            obj is not None
            and obj.status == OrganizerApplication.Status.Pending
            and self.has_change_permission(request, obj)
        ):
            context["review_url"] = reverse(
                "admin:accounts_organizerapplication_review",
                args=[obj.pk],
            )

        return super().render_change_form(
            request, context, add=add, change=change, form_url=form_url, obj=obj
        )

    def review_application(self, request, object_id):
        if request.method != "POST":
            return HttpResponseNotAllowed(["POST"])

        application = self.get_object(request, object_id)
        if application is None:
            raise Http404
        if not self.has_change_permission(request, application):
            raise PermissionDenied

        decision = request.POST.get("decision")
        reason = request.POST.get("rejection_reason", "").strip()

        if decision not in ("approve", "reject"):
            self.message_user(request, "Choose Approve or Reject.", messages.ERROR)
        elif decision == "reject" and not reason:
            self.message_user(request, "Enter a rejection reason first.", messages.ERROR)
        else:
            self.run_review(
                request, application, decision, reason if decision == "reject" else ""
            )

        return redirect("admin:accounts_organizerapplication_change", application.pk)